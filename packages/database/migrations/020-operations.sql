-- One statement snapshot for the matched private staff reader. Never grant the
-- staff role direct SELECT on the personal journal, order or settings tables.
DO $migration$
BEGIN
 SET LOCAL lock_timeout='2s';
 LOCK TABLE workforce.resource IN SHARE MODE;
 CREATE TABLE workforce.inspection (
   id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
   actor text NOT NULL REFERENCES workforce.principal,
   resource uuid NOT NULL, revision integer NOT NULL,
   reason text NOT NULL CHECK(reason IN ('access-review','case-review','training')),
   payments boolean NOT NULL, reporting boolean NOT NULL,
   observed timestamptz NOT NULL DEFAULT clock_timestamp()
 );
 CREATE TRIGGER immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON workforce.inspection
 FOR EACH STATEMENT EXECUTE FUNCTION pilot.protect_history();

 CREATE FUNCTION workforce.timeline(sid text,person text,target uuid,expected integer,why text)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 DECLARE
   payer uuid; payments boolean; reporting boolean; account_active boolean;
   entries jsonb; orders jsonb; revenue jsonb;
 BEGIN
   PERFORM FROM workforce.policy WHERE revision=expected FOR SHARE;
   IF NOT FOUND THEN RETURN NULL; END IF;
   SELECT r.scope,m.active,p.owner OR coalesce(g.pay,false),p.owner OR coalesce(g.report,false)
    INTO payer,account_active,payments,reporting
    FROM workforce.session s JOIN workforce.principal p ON p.id=s."userId"
    JOIN workforce.resource r ON r.id=target JOIN identity.member m ON m.scope=r.scope
    LEFT JOIN LATERAL (
     SELECT bool_or(w.permissions ? 'payment.read') AS pay, bool_or(w.permissions ? 'report') AS report
     FROM workforce.assignment a JOIN workforce.role w ON w.id=a.role
     WHERE a.staff=p.id AND a.resource=r.id
    ) g ON true
    WHERE s.id=sid AND p.id=person AND p.active AND s."expiresAt">clock_timestamp() FOR SHARE OF s;
   IF NOT FOUND THEN RETURN NULL; END IF;
   INSERT INTO workforce.inspection(actor,resource,revision,reason,payments,reporting)
   VALUES(person,target,expected,why,payments,reporting);
   IF NOT (payments OR reporting) THEN RETURN NULL; END IF;
   IF reporting THEN
     SELECT coalesce(jsonb_agg(jsonb_build_object('sequence',sequence,'body',body,'result',result) ORDER BY sequence),'[]')
     INTO entries FROM metering.journal WHERE scope=payer;
   END IF;
   -- A report grant permits plan aggregates only. Never project a profile,
   -- payment method, processor reference or an individual receipt into it.
   WITH latest AS (
     SELECT body->'claims' AS claims FROM checkout.settings WHERE scope=payer ORDER BY revision DESC LIMIT 1
   ), history AS (
     SELECT o.id,o.sequence,o.state,o.authorized,o.captured,o.quote#>>'{item,plan}' AS plan,
      o.quote#>>'{item,kind}' AS kind,(o.quote->>'total')::bigint AS total,
      (o.quote->>'principal')::bigint AS principal,latest.claims->o.id::text AS claim,
      (o.disputed OR checkout.contested(o.scope,o.id)) AS disputed
     FROM checkout.orders o LEFT JOIN latest ON true WHERE o.scope=payer
   ), totals AS (
     SELECT plan, sum(principal - CASE WHEN claim->>'state'='posted' THEN (claim->>'amount')::bigint ELSE 0 END) AS sales,
      bool_or(disputed OR coalesce(claim->>'state' IN ('filed','pending','approved','submitted','failed'),false)
       OR (total<>principal AND coalesce(claim->>'state'='posted',false))) AS uncertain
     FROM history WHERE state='paid' AND plan IS NOT NULL GROUP BY plan
   )
   SELECT CASE WHEN reporting THEN coalesce((SELECT jsonb_object_agg(plan,CASE WHEN uncertain THEN NULL ELSE sales END) FROM totals),'{}') END,
    CASE WHEN payments THEN coalesce((SELECT jsonb_agg(jsonb_build_object(
      'order',id,'plan',plan,'kind',kind,'state',state,'disputed',disputed,'at',coalesce(captured,authorized),
      'total',total,'claim',claim->>'state','amount',claim->'amount') ORDER BY sequence DESC)
     FROM history),'[]') END
    INTO revenue,orders;
   RETURN jsonb_build_object('scope',payer,'active',account_active,'entries',entries,'sales',revenue,'orders',orders);
 END
 $$;
 REVOKE ALL ON FUNCTION workforce.timeline(text,text,uuid,integer,text) FROM PUBLIC;
 GRANT EXECUTE ON FUNCTION workforce.timeline(text,text,uuid,integer,text) TO p_staff;
END
$migration$;
