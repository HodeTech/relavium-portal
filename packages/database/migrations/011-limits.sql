DO $migration$
BEGIN
SET LOCAL lock_timeout='2s';
SET LOCAL search_path=pg_catalog,pg_temp;
CREATE OR REPLACE FUNCTION metering.authorize(target uuid, source_device uuid, action text) RETURNS boolean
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
CREATE INDEX ledger_month ON metering.journal (((body::jsonb->>'at')::bigint),scope)
 WHERE body::jsonb#>>'{input,type}'='dispatch';
CREATE INDEX ledger_bill ON metering.journal(scope,(body::jsonb#>>'{input,attempt}'))
 WHERE result::jsonb->>'status'='settled';
CREATE INDEX ledger_lot ON metering.journal(scope,(result::jsonb->>'id'))
 WHERE body::jsonb#>>'{input,type}' IN ('grant','purchase');
CREATE INDEX ledger_review ON metering.journal(scope,sequence)
 WHERE result::jsonb ? 'escalate' OR result::jsonb ? 'closed';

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
 RETURN QUERY SELECT * FROM metering.journal WHERE scope=target ORDER BY sequence;
END
$$;
CREATE FUNCTION metering.write_entry(target uuid,sid text,ordinal integer,item text,effect text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE actor text:=metering.desk(target,sid); op text:=item::jsonb#>>'{input,type}';
BEGIN
 IF actor IS DISTINCT FROM (item::jsonb->>'actor') OR op IS NULL OR
 (session_user='p_identity' AND op<>'choice' AND NOT
 (op='term' AND ordinal=1 AND (item::jsonb#>>'{input,plan}') IS NOT DISTINCT FROM 'Free')) OR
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
 WITH settled AS (
 SELECT d.scope,b.result::jsonb AS bill
 FROM metering.journal d JOIN metering.journal b ON d.scope=b.scope
 AND d.body::jsonb#>>'{input,attempt}'=b.body::jsonb#>>'{input,attempt}'
 WHERE d.body::jsonb#>>'{input,type}'='dispatch' AND b.result::jsonb->>'status'='settled'
 AND (d.body::jsonb->>'at')::bigint>=first_ms AND (d.body::jsonb->>'at')::bigint<last_ms
 ), costs AS (
 SELECT CASE WHEN bill->>'plan'='Free' THEN 'free' ELSE 'subscription' END AS category,
 24*(bill#>>'{actual,provider}')::bigint AS amount FROM settled WHERE bill->'parts'='[]'::jsonb
 UNION ALL
 SELECT l.result::jsonb->>'source',(p->>'amount')::bigint FROM settled s
 CROSS JOIN LATERAL jsonb_array_elements(s.bill#>'{actual,parts}') p
 JOIN metering.journal l ON s.scope=l.scope AND l.result::jsonb->>'id'=p->>'lot'
 AND l.body::jsonb#>>'{input,type}' IN ('grant','purchase')
 )
 SELECT jsonb_build_object('free',coalesce(sum(amount) FILTER(WHERE category='free'),0),
 'subscription',coalesce(sum(amount) FILTER(WHERE category='subscription'),0),
 'purchased',coalesce(sum(amount) FILTER(WHERE category='purchased'),0),
 'promotion',coalesce(sum(amount) FILTER(WHERE category='promotion'),0),
 'goodwill',coalesce(sum(amount) FILTER(WHERE category='goodwill'),0)) INTO totals FROM costs;
 -- Retain prior months that crossed the alert band, including delayed receipts.
 WITH historical AS (
 SELECT to_char(to_timestamp((d.body::jsonb->>'at')::bigint/1000) AT TIME ZONE 'UTC','YYYY-MM') AS month,
 24*sum((b.result::jsonb#>>'{actual,provider}')::bigint) AS parts
 FROM metering.journal d JOIN metering.journal b ON d.scope=b.scope
 AND d.body::jsonb#>>'{input,attempt}'=b.body::jsonb#>>'{input,attempt}'
 WHERE d.body::jsonb#>>'{input,type}'='dispatch' AND b.result::jsonb->>'status'='settled'
 AND b.result::jsonb->>'plan'='Free' AND b.result::jsonb->'parts'='[]'::jsonb
 AND (d.body::jsonb->>'at')::bigint<first_ms GROUP BY 1)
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
