DO $migration$
BEGIN
SET LOCAL lock_timeout='2s';
SET LOCAL search_path=pg_catalog,pg_temp;
CREATE INDEX ledger_month ON metering.journal (((result::jsonb#>>'{cost,at}')::bigint))
 WHERE result::jsonb ? 'cost';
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
 (session_user='p_identity' AND op<>'policy' AND NOT
 (op='term' AND ordinal=1 AND (item::jsonb#>>'{input,plan}') IS NOT DISTINCT FROM 'Free')) OR
 (session_user='p_staff' AND op<>'release') THEN RAISE insufficient_privilege; END IF;
 INSERT INTO metering.journal(scope,sequence,body,result) VALUES(target,ordinal,item,effect);
END
$$;

CREATE FUNCTION metering.report(sid text,first_ms bigint,last_ms bigint) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE totals jsonb; incidents jsonb;
BEGIN
 PERFORM metering.desk(NULL,sid);
 WITH costs AS (SELECT result::jsonb->'cost' AS c FROM metering.journal
 WHERE result::jsonb ? 'cost' AND (result::jsonb#>>'{cost,at}')::bigint>=first_ms
 AND (result::jsonb#>>'{cost,at}')::bigint<last_ms)
 SELECT jsonb_build_object('free',coalesce(sum((c->>'free')::bigint),0),
 'subscription',coalesce(sum((c->>'subscription')::bigint),0),
 'purchased',coalesce(sum((c->>'purchased')::bigint),0),
 'promotion',coalesce(sum((c->>'promotion')::bigint),0),
 'goodwill',coalesce(sum((c->>'goodwill')::bigint),0)) INTO totals FROM costs;
 WITH latest AS (SELECT DISTINCT ON(scope) scope,result::jsonb AS r FROM metering.journal
 WHERE result::jsonb ? 'escalate' OR result::jsonb ? 'closed' ORDER BY scope,sequence DESC)
 SELECT jsonb_agg(jsonb_build_object('scope',scope,'incident',r->>'escalate','atRisk',r#>'{amount,total}'))
 INTO incidents FROM latest WHERE r ? 'escalate';
 RETURN jsonb_build_object('sums',totals,'incidents',coalesce(incidents,'[]'::jsonb));
END
$$;

REVOKE ALL ON FUNCTION metering.entries(uuid,text),metering.write_entry(uuid,text,integer,text,text),
 metering.desk(uuid,text),metering.report(text,bigint,bigint) FROM PUBLIC;
GRANT USAGE ON SCHEMA metering TO p_identity,p_staff;
GRANT EXECUTE ON FUNCTION metering.entries(uuid,text),metering.write_entry(uuid,text,integer,text,text) TO p_identity,p_staff;
GRANT EXECUTE ON FUNCTION metering.report(text,bigint,bigint) TO p_staff;
END
$migration$;
