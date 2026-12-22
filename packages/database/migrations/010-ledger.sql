DO $migration$
BEGIN
SET LOCAL lock_timeout='2s';
SET LOCAL search_path=pg_catalog,pg_temp;
CREATE ROLE p_meter LOGIN;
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
CREATE FUNCTION metering.authorize(target uuid, source_device uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE person text;
BEGIN
 SELECT principal INTO person FROM identity.member WHERE scope=target AND active
   AND (source_device IS NULL OR sharing<>'verify') FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 RETURN source_device IS NULL OR EXISTS (
 SELECT FROM identity.connection c JOIN identity.session s ON c.session_id=s.id
 JOIN pilot.devices d ON d.device=c.device AND d.scope=target
 WHERE c.principal=person AND c.device=source_device AND d.active AND s."userId"=person AND s."expiresAt">clock_timestamp()
 FOR SHARE OF c,s,d);
END
$$;
REVOKE ALL ON FUNCTION metering.authorize(uuid,uuid) FROM PUBLIC;
GRANT USAGE ON SCHEMA metering TO p_meter;
GRANT EXECUTE ON FUNCTION metering.authorize(uuid,uuid) TO p_meter;
GRANT SELECT,INSERT ON metering.journal TO p_meter;
END
$migration$;
