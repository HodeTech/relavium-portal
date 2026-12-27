-- One statement snapshot for the matched private staff reader. Never grant the
-- staff role direct SELECT on the personal journal, order or settings tables.
DO $migration$
BEGIN
 SET LOCAL lock_timeout='2s';
 SET LOCAL search_path=pg_catalog,pg_temp;
 SET LOCAL row_security=off;
 -- These private readers must see the complete scoped history or fail closed.
 PERFORM FROM metering.journal LIMIT 0;
 LOCK TABLE workforce.resource IN SHARE MODE;
 CREATE TABLE workforce.inspection (
   id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
   actor text NOT NULL REFERENCES workforce.principal,
   resource uuid NOT NULL, revision integer NOT NULL,
   reason text NOT NULL CHECK(reason IN ('access-review','case-review','training')),
   payments boolean NOT NULL, reporting boolean NOT NULL,
   action text NOT NULL DEFAULT 'timeline', permitted boolean NOT NULL,
   observed timestamptz NOT NULL DEFAULT clock_timestamp()
 );
 CREATE TRIGGER immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON workforce.inspection
 FOR EACH STATEMENT EXECUTE FUNCTION pilot.protect_history();

 CREATE FUNCTION workforce.accounts(sid text) RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER
 SET search_path=pg_catalog,pg_temp SET row_security=off AS $$
  SELECT r.id FROM workforce.session s JOIN workforce.principal p ON p.id=s."userId"
  CROSS JOIN workforce.resource r JOIN identity.member m ON m.scope=r.scope
  WHERE s.id=sid AND p.active AND s."expiresAt">clock_timestamp() AND (p.owner OR EXISTS(
   SELECT FROM workforce.assignment a JOIN workforce.role w ON w.id=a.role
   WHERE a.staff=p.id AND a.resource=r.id AND w.permissions ?| ARRAY['support','payment.read','report','suspension','subscription.edit']))
 $$;
 REVOKE ALL ON FUNCTION workforce.accounts(text) FROM PUBLIC;
 GRANT EXECUTE ON FUNCTION workforce.accounts(text) TO p_staff;
 CREATE FUNCTION workforce.timeline(sid text,person text,target uuid,expected integer,why text)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp SET row_security=off AS $$
 DECLARE
   amount_key CONSTANT text:='amount'; state_key CONSTANT text:='state';
   deadline timestamptz; payer uuid; payments boolean; reporting boolean; account_active boolean;
   entries jsonb; orders jsonb; revenue jsonb;
 BEGIN
   PERFORM FROM workforce.policy WHERE revision=expected FOR SHARE;
   IF NOT FOUND THEN RETURN NULL; END IF;
   SELECT s."expiresAt",r.scope,m.active,p.owner OR coalesce(g.pay,false),p.owner OR coalesce(g.report,false)
    INTO deadline,payer,account_active,payments,reporting
    FROM workforce.session s JOIN workforce.principal p ON p.id=s."userId"
    JOIN workforce.resource r ON r.id=target JOIN identity.member m ON m.scope=r.scope
    LEFT JOIN LATERAL (
     SELECT bool_or(w.permissions ? 'payment.read') AS pay, bool_or(w.permissions ? 'report') AS report
     FROM workforce.assignment a JOIN workforce.role w ON w.id=a.role
     WHERE a.staff=p.id AND a.resource=r.id
    ) g ON true
    WHERE s.id=sid AND p.id=person AND p.active AND s."expiresAt">clock_timestamp() FOR SHARE OF s,m;
   IF NOT FOUND OR deadline<=clock_timestamp() THEN RETURN NULL; END IF;
   INSERT INTO workforce.inspection(actor,resource,revision,reason,payments,reporting,permitted)
   VALUES(person,target,expected,why,payments,reporting,payments OR reporting);
   IF NOT (payments OR reporting) THEN RETURN NULL; END IF;
   -- A report grant permits plan aggregates only. Never project a profile,
   -- payment method, processor reference or an individual receipt into it.
   WITH latest AS (
     SELECT body->'claims' AS claims FROM checkout.settings WHERE scope=payer ORDER BY revision DESC LIMIT 1
   ), returns AS (
     SELECT DISTINCT body::jsonb#>>'{input,lot}' AS lot FROM metering.journal
     WHERE scope=payer AND payments AND body::jsonb#>>'{input,type}'='refund'
       AND body::jsonb#>>'{input,release}' IS DISTINCT FROM 'true'
   ), history AS (
     SELECT o.id,o.sequence,o.state,o.authorized,o.captured,o.quote#>>'{item,plan}' AS plan,
      o.quote#>>'{item,kind}' AS kind,(o.quote->>'total')::bigint AS total,
      (o.quote->>'principal')::bigint AS principal,latest.claims->o.id::text AS claim,
      (o.quote->>'taxBps')::integer AS tax, r.lot IS NOT NULL AS reversed,
      (o.disputed OR checkout.contested(o.scope,o.id)) AS disputed
     FROM checkout.orders o LEFT JOIN latest ON true LEFT JOIN returns r ON r.lot='paid-'||o.id WHERE o.scope=payer
   ), totals AS (
     SELECT plan, sum(principal) AS gross,
       coalesce(jsonb_agg(jsonb_build_object('basis',claim->'basis',amount_key,claim->amount_key,'tax',tax))
         FILTER (WHERE claim->>state_key='posted'),'[]') AS posted,
       bool_or(disputed OR coalesce(claim->>state_key IN ('filed','pending','approved','submitted','failed'),false)) AS uncertain
     FROM history WHERE state='paid' AND plan IS NOT NULL GROUP BY plan
   )
   SELECT CASE WHEN reporting THEN (SELECT coalesce(jsonb_agg(jsonb_build_object(
       'sequence',sequence,'body',body,'result',result) ORDER BY sequence),'[]')
       FROM metering.journal WHERE scope=payer) END,
    CASE WHEN reporting THEN coalesce((SELECT jsonb_object_agg(plan,CASE WHEN uncertain THEN NULL ELSE jsonb_build_object('gross',gross,'posted',posted) END) FROM totals),'{}') END,
    CASE WHEN payments THEN coalesce((SELECT jsonb_agg(jsonb_build_object(
      'order',id,'plan',plan,'kind',kind,state_key,state,'disputed',disputed,'at',coalesce(captured,authorized),
      'total',total,'unmatched',reversed AND claim IS NULL,'claim',claim->>state_key,amount_key,claim->amount_key) ORDER BY sequence DESC)
     FROM history),'[]') END
    INTO entries,revenue,orders;
   RETURN jsonb_build_object('scope',payer,'active',account_active,'entries',entries,'sales',revenue,'orders',orders);
 END
 $$;
 REVOKE ALL ON FUNCTION workforce.timeline(text,text,uuid,integer,text) FROM PUBLIC;
 GRANT EXECUTE ON FUNCTION workforce.timeline(text,text,uuid,integer,text) TO p_staff;
END
$migration$;
