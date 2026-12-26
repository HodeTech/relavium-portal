DO $migration$
BEGIN
SET LOCAL lock_timeout='2s';
SET LOCAL search_path=pg_catalog,pg_temp;
CREATE OR REPLACE FUNCTION metering.authorize(target uuid, source_device uuid, action text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE person text; purpose name;
 continuation CONSTANT boolean := action IN ('inspect','repair','settle','void','sent','cancel');
 needs_device CONSTANT boolean := action IN ('reserve','dispatch');
BEGIN
 purpose:=CASE
 WHEN action IN ('term','renew','pause','restore','policy') THEN 'p_account'
 WHEN action IN ('grant','isolate') THEN 'p_worker'
 WHEN action IN ('purchase','file','refund') THEN 'p_receipts'
 WHEN action='correct' THEN 'p_correct'
 WHEN continuation OR needs_device THEN 'p_gateway'
 END;
 IF purpose IS NULL OR pilot.require_scope(purpose)<>target THEN RETURN false; END IF;
 SELECT principal INTO person FROM identity.member WHERE scope=target
   AND (active OR continuation)
   AND (source_device IS NULL OR sharing<>'verify') FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 IF source_device IS NULL THEN RETURN NOT needs_device; END IF;
 RETURN EXISTS (
 SELECT FROM identity.connection c JOIN identity.session s ON c.session_id=s.id
 JOIN pilot.devices d ON d.device=c.device AND d.scope=target
 WHERE c.principal=person AND c.device=source_device AND d.active AND s."userId"=person AND s."expiresAt">clock_timestamp()
 FOR SHARE OF c,s,d);
END
$$;
CREATE OR REPLACE FUNCTION metering.check_writer() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,pg_temp AS $$
DECLARE item jsonb:=NEW.body::jsonb; op text:=item#>>'{input,type}';
BEGIN
 -- Only the authenticated routines in 011 can write from the private desks.
 IF (session_user='p_identity' AND op IN ('choice','term'))
    OR (session_user='p_staff' AND op='release') THEN RETURN NEW; END IF;
 IF op IS NULL OR op IN ('inspect','repair') OR NOT metering.authorize(NEW.scope,(item#>>'{input,device}')::uuid,op)
 OR item->>'actor' IS DISTINCT FROM coalesce(item#>>'{input,device}',session_user::text)
 THEN RAISE insufficient_privilege; END IF;
 RETURN NEW;
END
$$;

-- Derive costs from existing ledger-1 entries. Keep every receipt byte unchanged.
CREATE UNIQUE INDEX ledger_dispatch ON metering.journal(scope,(body::jsonb#>>'{input,attempt}'))
 WHERE body::jsonb#>>'{input,type}'='dispatch';
CREATE INDEX ledger_lot ON metering.journal(scope,(result::jsonb->>'id'))
 WHERE body::jsonb#>>'{input,type}' IN ('grant','purchase') AND result::jsonb ? 'id';
CREATE INDEX ledger_review ON metering.journal(scope,sequence)
 WHERE result::jsonb ? 'escalate' OR result::jsonb ? 'closed';

-- Reporting only. Never use this projection to authorize work or derive availability.
CREATE TABLE metering.costs (
 scope uuid NOT NULL, sequence integer NOT NULL, sent_ms bigint NOT NULL,
 free bigint NOT NULL, subscription bigint NOT NULL, purchased bigint NOT NULL,
 promotion bigint NOT NULL, goodwill bigint NOT NULL,
 PRIMARY KEY(scope,sequence), FOREIGN KEY(scope,sequence) REFERENCES metering.journal
);
CREATE INDEX ledger_month ON metering.costs(sent_ms);
CREATE TRIGGER immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON metering.costs
 FOR EACH STATEMENT EXECUTE FUNCTION pilot.protect_history();

CREATE FUNCTION metering.attribute(item metering.journal) RETURNS void
LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE bill jsonb:=item.result::jsonb; sent bigint; parts bigint; cash bigint; promo bigint; gift bigint;
BEGIN
 IF bill->>'status' IS DISTINCT FROM 'settled' THEN RETURN; END IF;
 SELECT (d.body::jsonb->>'at')::bigint INTO STRICT sent FROM metering.journal d
 WHERE d.scope=item.scope AND d.body::jsonb#>>'{input,type}'='dispatch'
 AND d.body::jsonb#>>'{input,attempt}'=item.body::jsonb#>>'{input,attempt}';
 parts:=24*(bill#>>'{actual,provider}')::bigint;
 IF bill->'parts'='[]'::jsonb THEN
   cash:=0; promo:=0; gift:=0;
 ELSE
   SELECT coalesce(sum(amount) FILTER(WHERE category='purchased'),0),
     coalesce(sum(amount) FILTER(WHERE category='promotion'),0),
     coalesce(sum(amount) FILTER(WHERE category='goodwill'),0)
   INTO cash,promo,gift FROM (
     SELECT l.result::jsonb->>'source' AS category,(p->>'amount')::bigint AS amount
     FROM jsonb_array_elements(bill#>'{actual,parts}') p
     JOIN metering.journal l ON l.scope=item.scope AND l.result::jsonb->>'id'=p->>'lot'
       AND l.body::jsonb#>>'{input,type}' IN ('grant','purchase') AND l.result::jsonb ? 'id'
   ) sources;
   IF cash+promo+gift IS DISTINCT FROM parts THEN RAISE EXCEPTION 'unbalanced cost'; END IF;
   parts:=0;
 END IF;
 INSERT INTO metering.costs VALUES(item.scope,item.sequence,sent,
   CASE WHEN bill->>'plan'='Free' THEN parts ELSE 0 END,
   CASE WHEN bill->>'plan'='Free' THEN 0 ELSE parts END,cash,promo,gift)
 ON CONFLICT(scope,sequence) DO NOTHING;
END
$$;
CREATE FUNCTION metering.on_bill() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
 SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 PERFORM metering.attribute(NEW);
 RETURN NEW;
END
$$;
REVOKE ALL ON FUNCTION metering.attribute(metering.journal),metering.on_bill() FROM PUBLIC;
CREATE TRIGGER after_bill AFTER INSERT ON metering.journal FOR EACH ROW
 WHEN (NEW.result::jsonb->>'status'='settled') EXECUTE FUNCTION metering.on_bill();
-- This atomic expansion targets only the disposable pre-011 history.
PERFORM metering.attribute(j) FROM metering.journal j WHERE j.result::jsonb->>'status'='settled';

CREATE FUNCTION metering.desk(target uuid,sid text) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE actor text;
BEGIN
 IF current_setting('transaction_isolation')<>'read committed' THEN RAISE insufficient_privilege; END IF;
 IF session_user='p_staff' THEN
 SELECT p.id INTO actor FROM workforce.session s JOIN workforce.principal p ON p.id=s."userId"
 WHERE p.owner AND p.active AND s.id=sid AND s."expiresAt">clock_timestamp() FOR SHARE OF p,s;
 ELSIF session_user='p_identity' THEN
 SELECT m.principal INTO actor FROM identity.session s JOIN identity.member m ON m.principal=s."userId"
 WHERE m.active AND m.scope=target AND s.id=sid AND s."expiresAt">clock_timestamp() FOR SHARE OF s;
 END IF;
 IF actor IS NULL THEN RAISE insufficient_privilege; END IF;
 IF target IS NOT NULL THEN
 PERFORM FROM identity.member WHERE scope=target AND active FOR UPDATE;
 IF NOT FOUND THEN RAISE insufficient_privilege; END IF;
 END IF;
 RETURN actor;
END
$$;

CREATE FUNCTION metering.entries(target uuid,sid text) RETURNS SETOF metering.journal
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 PERFORM metering.desk(target,sid);
 RETURN QUERY SELECT scope,sequence,body,result FROM metering.journal WHERE scope=target ORDER BY sequence ASC;
END
$$;
CREATE FUNCTION metering.write_entry(target uuid,sid text,ordinal integer,item text,effect text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE actor text:=metering.desk(target,sid); op text:=item::jsonb#>>'{input,type}';
BEGIN
 IF actor IS DISTINCT FROM (item::jsonb->>'actor') OR op IS NULL OR
 (session_user='p_identity' AND op<>'choice' AND NOT
 (op='term' AND (item::jsonb#>>'{input,plan}') IS NOT DISTINCT FROM 'Free'
 AND NOT EXISTS (SELECT FROM metering.journal j WHERE j.scope=target AND j.body::jsonb#>>'{input,type}'='term'))) OR
 (session_user='p_staff' AND op<>'release') THEN RAISE insufficient_privilege; END IF;
 INSERT INTO metering.journal(scope,sequence,body,result) VALUES(target,ordinal,item,effect);
END
$$;

CREATE TABLE workforce.interventions (
 actor text NOT NULL REFERENCES workforce.principal,
 decision uuid NOT NULL, intent jsonb NOT NULL, revision integer NOT NULL,
 outcome text NOT NULL CHECK(outcome IN ('allowed','denied','conflict')),
 changed_at timestamptz NOT NULL DEFAULT clock_timestamp(), PRIMARY KEY(actor,decision)
);
GRANT SELECT,INSERT ON workforce.interventions TO p_staff;
CREATE TRIGGER keep_interventions BEFORE UPDATE OR DELETE OR TRUNCATE ON workforce.interventions
 FOR EACH STATEMENT EXECUTE FUNCTION pilot.protect_history();

CREATE FUNCTION metering.report(sid text,first_ms bigint,last_ms bigint) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE totals jsonb; incidents jsonb; previous jsonb;
BEGIN
 PERFORM metering.desk(NULL,sid);
 SELECT jsonb_build_object('free',coalesce(sum(free),0),'subscription',coalesce(sum(subscription),0),
 'purchased',coalesce(sum(purchased),0),'promotion',coalesce(sum(promotion),0),
 'goodwill',coalesce(sum(goodwill),0)) INTO totals FROM metering.costs
 WHERE sent_ms>=first_ms AND sent_ms<last_ms;
 -- Late bills update the original UTC month.
 WITH historical AS (
 SELECT to_char(to_timestamp(sent_ms/1000) AT TIME ZONE 'UTC','YYYY-MM') AS month,
 sum(free) AS parts FROM metering.costs WHERE free>0 AND sent_ms<first_ms GROUP BY 1)
 SELECT jsonb_agg(to_jsonb(h) ORDER BY month DESC) INTO previous FROM historical h WHERE parts>=9600000000;
 WITH latest AS (SELECT DISTINCT ON(scope) scope,result::jsonb AS r,body::jsonb#>'{input,evidence}' AS evidence FROM metering.journal
 WHERE result::jsonb ? 'escalate' OR result::jsonb ? 'closed' ORDER BY scope,sequence DESC)
 SELECT jsonb_agg(jsonb_build_object('scope',scope,'incident',r->>'escalate','atRisk',r#>'{amount,total}',
 'evidence',evidence,'pending',(SELECT coalesce(sum((v->>'maximum')::bigint),0) FROM (
 SELECT DISTINCT ON(j.body::jsonb#>>'{input,attempt}') j.result::jsonb v
 FROM metering.journal j WHERE j.scope=latest.scope AND j.result::jsonb ? 'status'
 ORDER BY j.body::jsonb#>>'{input,attempt}',j.sequence DESC) attempts
 WHERE v->>'status' IN ('sent','unknown','reserved'))))
 INTO incidents FROM latest WHERE r ? 'escalate';
 RETURN jsonb_build_object('sums',totals,'previous',coalesce(previous,'[]'::jsonb),'incidents',coalesce(incidents,'[]'::jsonb));
END
$$;

REVOKE ALL ON FUNCTION metering.entries(uuid,text),metering.write_entry(uuid,text,integer,text,text),
 metering.desk(uuid,text),metering.report(text,bigint,bigint) FROM PUBLIC;
GRANT USAGE ON SCHEMA metering TO p_identity,p_staff;
GRANT EXECUTE ON FUNCTION metering.entries(uuid,text),metering.write_entry(uuid,text,integer,text,text) TO p_identity,p_staff;
GRANT EXECUTE ON FUNCTION metering.report(text,bigint,bigint) TO p_staff;
END
$migration$;
