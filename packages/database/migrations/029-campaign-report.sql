-- Stop writers during the upgrade. The new desk must supply both actor and session.
DO $migration$
BEGIN
SET LOCAL lock_timeout='2s';
SET LOCAL search_path=pg_catalog,pg_temp;
SET LOCAL row_security=off;
PERFORM FROM checkout.settings LIMIT 0;
PERFORM FROM metering.costs LIMIT 0;
IF to_regprocedure('campaigns.valid_offer(jsonb)') IS NULL THEN RAISE undefined_function; END IF;
LOCK TABLE campaigns.redemption IN SHARE MODE;
CREATE INDEX redemption_campaign ON campaigns.redemption(campaign);

DROP FUNCTION campaigns.report(text,uuid[]);
CREATE FUNCTION campaigns.report(sid text,staff_id text,selected uuid[]) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp SET row_security=off AS $$
DECLARE
 paid_state CONSTANT text:='paid';
 held_state CONSTANT text:='held';
 cycle_key CONSTANT text:='cycle';
 cycle_source CONSTANT text[]:=ARRAY[cycle_key,'source'];
 cycle_kind CONSTANT text[]:=ARRAY[cycle_key,'kind'];
 output jsonb;
 deadline timestamptz;
BEGIN
 IF session_user<>'p_staff' OR current_setting('transaction_isolation')<>'read committed' THEN
   RAISE EXCEPTION 'report authority' USING ERRCODE='42501';
 END IF;
 IF selected IS NULL OR cardinality(selected) NOT BETWEEN 1 AND 20 THEN RETURN NULL; END IF;
 PERFORM FROM workforce.policy FOR SHARE;
 SELECT s."expiresAt" INTO deadline FROM workforce.session s JOIN workforce.principal p ON p.id=s."userId"
 CROSS JOIN workforce.catalog_scope c
 WHERE s.id=sid AND p.id=staff_id AND p.active
   AND (p.owner OR EXISTS(
     SELECT FROM workforce.assignment a JOIN workforce.role r ON r.id=a.role
     WHERE a.resource=c.resource AND a.staff=p.id AND r.permissions ? 'report'))
 FOR SHARE OF s;
 IF NOT FOUND OR deadline<=clock_timestamp() THEN RETURN NULL; END IF;

 WITH RECURSIVE limits AS (
   SELECT DISTINCT ON(id) id,terms FROM campaigns.revision WHERE id=ANY(selected)
   ORDER BY id,revision DESC
 ), chosen AS (
   SELECT scope,id,kind,standalone,cents,state,fee FROM campaigns.redemption WHERE campaign=ANY(selected)
 ), paid AS (
   -- Charge each shared order once. Only a selected grant contributes its lot.
   SELECT scope,id,standalone,min(fee) AS fee,bool_or(kind='grant') AS credit
   FROM chosen WHERE state=paid_state GROUP BY scope,id,standalone
 ), sales AS (
   SELECT p.scope,p.id,o.sequence,o.quote,p.fee,
     o.disputed OR checkout.contested(p.scope,p.id) AS disputed,
     claim.body->'claims' AS claims,claim.body->'claims'->p.id::text AS refund
   FROM paid p JOIN checkout.orders o USING(scope,id)
   LEFT JOIN LATERAL (SELECT body FROM checkout.settings WHERE scope=p.scope
                        ORDER BY revision DESC LIMIT 1) claim ON true
   WHERE NOT p.standalone AND o.state=paid_state AND o.quote#>>cycle_kind='start'
 ), chain AS (
   -- Follow changes for renewal status only. A change is a separate sale.
   SELECT scope,id,id AS current_id,sequence FROM sales
   UNION ALL
   SELECT c.scope,c.id,o.id,o.sequence FROM chain c
   JOIN checkout.orders o ON o.scope=c.scope AND o.quote ? cycle_key
     AND o.quote#>>cycle_source=c.current_id::text AND o.quote#>>cycle_kind='change'
     AND o.sequence>c.sequence AND o.state=paid_state
 ), successors AS (
   -- Include every attempted change and first renewal, even a contested
   -- attempt superseded by another order. Never follow a renewal's children.
   SELECT c.scope,c.id,
     bool_or(o.state=paid_state AND o.quote#>>cycle_kind='renewal') AS renewed,
     bool_or(workforce.open_order(o.state)) AS unresolved,
     bool_or(o.disputed OR checkout.contested(o.scope,o.id)) AS disputed,
     jsonb_agg(s.claims->o.id::text->'state' ORDER BY o.sequence)
       FILTER (WHERE o.state=paid_state AND s.claims ? o.id::text) AS claims
   FROM chain c JOIN sales s USING(scope,id)
   JOIN checkout.orders o ON o.scope=c.scope AND o.quote ? cycle_key
     AND o.quote#>>cycle_source=c.current_id::text AND o.sequence>c.sequence
   GROUP BY c.scope,c.id
 ), intervals AS (
   SELECT c.*, (s.body#>>'{paidTerm,end}')::bigint AS due,
     s.body->>'cancelled'=s.body#>>'{contract,term}' AS stopped
   FROM chain c LEFT JOIN LATERAL (
     SELECT body FROM checkout.settings WHERE scope=c.scope AND body#>>'{contract,order}'=c.current_id::text
     ORDER BY revision DESC LIMIT 1
   ) s ON true
 ), last_interval AS (
   SELECT DISTINCT ON(scope,id) * FROM intervals ORDER BY scope,id,sequence DESC
 ), acquisition AS (
   -- An on-time renewal can reuse this term. Retain the first invoice's cutoff.
   SELECT scope,id,'paid-'||id AS term,due FROM intervals WHERE id=current_id
 ), grants AS (
   SELECT scope,'promo-'||id AS lot FROM paid WHERE credit
 ), unsettled AS (
   SELECT FROM metering.journal d
   WHERE d.scope IN (SELECT scope FROM paid) AND d.body::jsonb#>>'{input,type}'='dispatch'
    AND (EXISTS (SELECT FROM acquisition a WHERE a.scope=d.scope
         AND d.result::jsonb->>'term'=a.term AND d.result::jsonb->'parts'='[]'::jsonb
         AND (d.body::jsonb->>'at')::bigint<a.due)
     OR EXISTS (SELECT FROM jsonb_array_elements(d.result::jsonb->'parts') p
          JOIN grants g ON g.scope=d.scope AND g.lot=p->>'lot'))
    AND NOT EXISTS (SELECT FROM metering.journal f WHERE f.scope=d.scope AND f.sequence>d.sequence
          AND f.body::jsonb#>>'{input,attempt}'=d.body::jsonb#>>'{input,attempt}'
          AND f.result::jsonb->>'status' IN ('settled','void'))
 ), costs AS (
   SELECT m.subscription AS parts FROM acquisition a
   JOIN metering.costs m ON m.scope=a.scope AND m.sent_ms<a.due AND m.subscription>0
   JOIN metering.journal j ON j.scope=m.scope AND j.sequence=m.sequence
   WHERE j.result::jsonb->>'term'=a.term
   UNION ALL
   SELECT (part->>'amount')::bigint FROM metering.costs m
   JOIN metering.journal j USING(scope,sequence)
   CROSS JOIN LATERAL jsonb_array_elements(j.result::jsonb#>'{actual,parts}') part
   JOIN grants g ON g.scope=m.scope AND g.lot=part->>'lot'
   WHERE m.promotion>0
 ), receipts AS (
   SELECT s.scope,s.id,jsonb_build_object(
     'fee',s.fee,'principal',s.quote->'principal','tax',s.quote->'taxBps','due',i.due,
     'cancelled',coalesce(i.stopped,false),'disputed',s.disputed OR coalesce(n.disputed,false),
     'claim',s.refund->'state','basis',s.refund->'basis','amount',s.refund->'amount',
     'successorClaims',coalesce(n.claims,'[]'),
     'renewed',coalesce(n.renewed,false),'unresolved',a.due IS NULL OR coalesce(n.unresolved,false)) AS receipt
   FROM sales s JOIN last_interval i USING(scope,id) JOIN acquisition a USING(scope,id)
   LEFT JOIN successors n USING(scope,id)
 )
 SELECT jsonb_build_object(
   'asOf',floor(extract(epoch FROM clock_timestamp())*1000)::bigint,
   'campaigns',(SELECT count(*) FROM limits),
   'count',(SELECT sum((terms->>'count')::int) FROM limits),
   'budget',(SELECT sum((terms->>'budget')::int) FROM limits),
   'expenses',coalesce((SELECT sum(cents) FROM campaigns.expense WHERE campaign=ANY(selected)),0),
   'redemptions',count(*) FILTER(WHERE state=paid_state),
   'held',count(*) FILTER(WHERE state=held_state),
   'used',coalesce(sum(cents) FILTER(WHERE state=paid_state),0),
   'reserved',coalesce(sum(cents) FILTER(WHERE state=held_state),0),
   'accounts',(SELECT count(DISTINCT scope) FROM paid),
   'subscriptions',(SELECT count(*) FROM paid WHERE NOT standalone),
   'dispatch',EXISTS(SELECT FROM unsettled),
   'conflict',EXISTS(SELECT FROM chosen r JOIN checkout.orders o USING(scope,id)
                    WHERE NOT r.standalone AND (o.disputed OR checkout.contested(o.scope,o.id))),
   'costParts',coalesce((SELECT sum(parts) FROM costs),0),
   'receipts',coalesce((SELECT jsonb_agg(receipt ORDER BY scope,id) FROM receipts),'[]')
 ) INTO output FROM chosen;
 IF deadline<=clock_timestamp() THEN RETURN NULL; END IF;
 RETURN output;
END
$$;
COMMENT ON FUNCTION campaigns.report(text,text,uuid[]) IS 'Campaign report with statement time and successor claims';
REVOKE ALL ON FUNCTION campaigns.report(text,text,uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION campaigns.report(text,text,uuid[]) TO p_staff;
END
$migration$;
