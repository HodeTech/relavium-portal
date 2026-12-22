DO $migration$
BEGIN
SET LOCAL lock_timeout='2s';
SET LOCAL search_path=pg_catalog,pg_temp;

CREATE SCHEMA metering;
CREATE TABLE metering.journal (
 scope uuid NOT NULL REFERENCES identity.member(scope),
 sequence integer NOT NULL CHECK(sequence>0),
 body text NOT NULL CHECK((body::jsonb->>'version') IS NOT DISTINCT FROM 'ledger-1'),
 result text NOT NULL CHECK(result::jsonb IS NOT NULL),
 PRIMARY KEY(scope,sequence)
);
CREATE TRIGGER keep_journal BEFORE UPDATE OR DELETE OR TRUNCATE ON metering.journal
 FOR EACH STATEMENT EXECUTE FUNCTION pilot.protect_history();
CREATE UNIQUE INDEX ledger_intent ON metering.journal(scope,(body::jsonb->>'id'));
ALTER TABLE metering.journal ENABLE ROW LEVEL SECURITY;
ALTER TABLE metering.journal FORCE ROW LEVEL SECURITY;
CREATE FUNCTION metering.bound(target uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER
 SET search_path=pg_catalog,pg_temp AS $$
 SELECT pilot.authorized(target,'p_gateway') OR pilot.authorized(target,'p_receipts')
 OR pilot.authorized(target,'p_worker') OR pilot.authorized(target,'p_correct') OR pilot.authorized(target,'p_account')
$$;
REVOKE ALL ON FUNCTION metering.bound(uuid) FROM PUBLIC;
CREATE POLICY scoped ON metering.journal USING (metering.bound(scope));
CREATE FUNCTION metering.authorize(target uuid, source_device uuid, action text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE person text; purpose name;
BEGIN
 purpose:=CASE
 WHEN action IN ('term','renew','pause','restore','policy') THEN 'p_account'
 WHEN action IN ('grant','isolate') THEN 'p_worker'
 WHEN action IN ('purchase','file','refund') THEN 'p_receipts'
 WHEN action='correct' THEN 'p_correct'
 WHEN action IN ('inspect','repair','reserve','dispatch','sent','void','cancel','settle') THEN 'p_gateway'
 END;
 IF purpose IS NULL OR pilot.require_scope(purpose)<>target THEN RETURN false; END IF;
 SELECT principal INTO person FROM identity.member WHERE scope=target
   AND (active OR action IN ('inspect','repair','settle','void','sent','cancel'))
   AND (source_device IS NULL OR sharing<>'verify') FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 IF source_device IS NULL THEN RETURN action NOT IN ('reserve','dispatch'); END IF;
 RETURN EXISTS (
 SELECT FROM identity.connection c JOIN identity.session s ON c.session_id=s.id
 JOIN pilot.devices d ON d.device=c.device AND d.scope=target
 WHERE c.principal=person AND c.device=source_device AND d.active AND s."userId"=person AND s."expiresAt">clock_timestamp()
 FOR SHARE OF c,s,d);
END
$$;
CREATE FUNCTION metering.check_writer() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,pg_temp AS $$
DECLARE item jsonb:=NEW.body::jsonb; op text:=item#>>'{input,type}';
BEGIN
 -- Only the authenticated routines in 011 can write from the private desks.
 IF (session_user='p_identity' AND op IN ('policy','term'))
    OR (session_user='p_staff' AND op='release') THEN RETURN NEW; END IF;
 IF op IS NULL OR op IN ('inspect','repair') OR NOT metering.authorize(NEW.scope,(item#>>'{input,device}')::uuid,op)
 OR item->>'actor' IS DISTINCT FROM coalesce(item#>>'{input,device}',session_user::text)
 THEN RAISE insufficient_privilege; END IF;
 RETURN NEW;
END
$$;
CREATE TRIGGER writer BEFORE INSERT ON metering.journal FOR EACH ROW EXECUTE FUNCTION metering.check_writer();
REVOKE ALL ON FUNCTION metering.check_writer(),metering.authorize(uuid,uuid,text) FROM PUBLIC;
GRANT USAGE ON SCHEMA metering TO p_gateway,p_receipts,p_correct,p_account,p_worker;
GRANT EXECUTE ON FUNCTION metering.bound(uuid),metering.authorize(uuid,uuid,text) TO p_gateway,p_receipts,p_correct,p_account,p_worker;
GRANT SELECT,INSERT ON metering.journal TO p_gateway,p_receipts,p_correct,p_account,p_worker;
END
$migration$;
