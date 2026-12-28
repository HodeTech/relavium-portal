-- Acquisition economics only. A combined sale can have two redemption rows.
-- Read all inputs in one snapshot and keep payer identifiers inside PostgreSQL.
DO $migration$
BEGIN
SET LOCAL lock_timeout='2s';
SET LOCAL search_path=pg_catalog,pg_temp;
SET LOCAL row_security=off;
PERFORM FROM checkout.settings LIMIT 0;
LOCK TABLE campaigns.redemption IN SHARE MODE;
PERFORM FROM metering.costs LIMIT 0;
CREATE INDEX paid_sales ON campaigns.redemption(scope,id) WHERE state='paid';

CREATE FUNCTION campaigns.report(sid text, selected uuid[]) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp SET row_security=off AS $$
DECLARE
 paid_state CONSTANT text:='paid';
 held_state CONSTANT text:='held';
 cycle_key CONSTANT text:='cycle';
 cycle_source CONSTANT text[]:=ARRAY[cycle_key,'source'];
 cycle_kind CONSTANT text[]:=ARRAY[cycle_key,'kind'];
 output jsonb;
BEGIN
 IF cardinality(selected) NOT BETWEEN 1 AND 20 THEN RETURN NULL; END IF;
 PERFORM FROM workforce.policy FOR SHARE;
 PERFORM FROM workforce.session s JOIN workforce.principal p ON p.id=s."userId"
 CROSS JOIN workforce.catalog_scope c
 WHERE s.id=sid AND p.active AND s."expiresAt">clock_timestamp() AND (p.owner OR EXISTS(
   SELECT FROM workforce.assignment a JOIN workforce.role r ON r.id=a.role
   WHERE a.resource=c.resource AND a.staff=p.id AND r.permissions ? 'report'))
 FOR SHARE OF s;
 IF NOT FOUND THEN RETURN NULL; END IF;

 WITH RECURSIVE limits AS (
   SELECT DISTINCT ON(id) id,terms FROM campaigns.revision WHERE id=ANY(selected)
   ORDER BY id,revision DESC
 ), chosen AS (
   SELECT scope,id,standalone,cents,state,fee FROM campaigns.redemption WHERE campaign=ANY(selected)
 ), paid AS (
   SELECT DISTINCT scope,id,standalone,fee FROM chosen WHERE state=paid_state
 ), sales AS (
   SELECT p.scope,p.id,o.sequence,o.quote,p.fee,
     o.disputed OR checkout.contested(p.scope,p.id) AS disputed,
     claim.body->'claims'->p.id::text AS refund
   FROM paid p JOIN checkout.orders o USING(scope,id)
   CROSS JOIN LATERAL (SELECT body FROM checkout.settings WHERE scope=p.scope
                        ORDER BY revision DESC LIMIT 1) claim
   WHERE NOT p.standalone AND o.state=paid_state AND o.quote#>>cycle_kind='start'
 ), chain AS (
   -- A transfer keeps the subscription alive. Follow only paid upgrades up
   -- to the first renewal. Each successor must be a later order.
   SELECT scope,id,id AS current_id,sequence,disputed FROM sales
   UNION ALL
   SELECT c.scope,c.id,o.id,o.sequence,
     c.disputed OR o.disputed OR checkout.contested(o.scope,o.id) FROM chain c
   JOIN checkout.orders o ON o.scope=c.scope AND o.quote ? cycle_key
     AND o.quote#>>cycle_source=c.current_id::text AND o.quote#>>cycle_kind='change'
     AND o.sequence>c.sequence AND o.state=paid_state
 ), intervals AS (
   SELECT c.*, (s.body#>>'{paidTerm,end}')::bigint AS due,
     s.body->>'cancelled'=s.body#>>'{contract,term}' AS stopped
   FROM chain c LEFT JOIN LATERAL (
     SELECT body FROM checkout.settings WHERE scope=c.scope AND body#>>'{contract,order}'=c.current_id::text
     ORDER BY revision DESC LIMIT 1
   ) s ON true
 ), last_interval AS (
   SELECT DISTINCT ON(scope,id) * FROM intervals ORDER BY scope,id,sequence DESC
 ), charges AS (
   SELECT DISTINCT g.scope,'promo-'||g.id AS lot FROM paid p
   JOIN campaigns.redemption g USING(scope,id,standalone)
   WHERE g.kind='grant' AND g.state=paid_state
 ), unsettled AS (
   -- Count an open dispatch as uncertainty only. Its maximum is not a cost.
   SELECT FROM metering.journal d
   WHERE d.scope IN (SELECT scope FROM paid) AND d.body::jsonb#>>'{input,type}'='dispatch'
    AND (EXISTS (SELECT FROM intervals i WHERE i.scope=d.scope AND i.id=i.current_id
         AND d.result::jsonb->>'term'='paid-'||i.id AND d.result::jsonb->'parts'='[]'::jsonb
         AND (d.body::jsonb->>'at')::bigint<i.due)
     OR EXISTS (SELECT FROM jsonb_array_elements(d.result::jsonb->'parts') p
          JOIN charges g ON g.scope=d.scope AND g.lot=p->>'lot'))
    AND NOT EXISTS (SELECT FROM metering.journal f WHERE f.scope=d.scope AND f.sequence>d.sequence
          AND f.body::jsonb#>>'{input,attempt}'=d.body::jsonb#>>'{input,attempt}'
          AND f.result::jsonb->>'status' IN ('settled','void'))
 ), costs AS (
   -- An on-time renewal can retain the same journal term. Its subsequent
   -- included usage belongs to the next period. A grant keeps its own clock.
   SELECT m.subscription AS parts FROM intervals i
   JOIN metering.costs m ON m.scope=i.scope AND m.sent_ms<i.due AND m.subscription>0
   JOIN metering.journal j ON j.scope=m.scope AND j.sequence=m.sequence
   WHERE i.id=i.current_id AND j.result::jsonb->>'term'='paid-'||i.id
   UNION ALL
   SELECT (part->>'amount')::bigint FROM metering.costs m
   JOIN metering.journal j USING(scope,sequence)
   CROSS JOIN LATERAL jsonb_array_elements(j.result::jsonb#>'{actual,parts}') part
   JOIN charges g ON g.scope=m.scope AND g.lot=part->>'lot'
   WHERE m.promotion>0
 ), receipts AS (
   SELECT jsonb_build_object(
     'fee',s.fee,'principal',s.quote->'principal','tax',s.quote->'taxBps','due',i.due,
     'cancelled',coalesce(i.stopped,false),'disputed',i.disputed,
     'claim',s.refund->'state','basis',s.refund->'basis','amount',s.refund->'amount',
     'renewed',coalesce(n.renewed,false),'unresolved',coalesce(n.unresolved,false)) AS receipt
   FROM sales s JOIN last_interval i USING(scope,id)
   CROSS JOIN LATERAL (
     SELECT bool_or(o.state=paid_state AND o.quote#>>cycle_kind='renewal') AS renewed,
       bool_or(workforce.open_order(o.state) OR o.disputed OR checkout.contested(o.scope,o.id)) AS unresolved
     FROM checkout.orders o WHERE o.scope=i.scope AND o.quote ? cycle_key
       AND o.quote#>>cycle_source=i.current_id::text
   ) n
 )
 SELECT jsonb_build_object(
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
   'conflict',EXISTS(SELECT FROM unsettled) OR EXISTS(SELECT FROM chosen r JOIN checkout.orders o USING(scope,id)
                    WHERE NOT r.standalone AND (o.disputed OR checkout.contested(o.scope,o.id))),
   'costParts',coalesce((SELECT sum(parts) FROM costs),0),
   'receipts',coalesce((SELECT jsonb_agg(receipt) FROM receipts),'[]')
 ) INTO output FROM chosen;
 RETURN output;
END
$$;
REVOKE ALL ON FUNCTION campaigns.report(text,uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION campaigns.report(text,uuid[]) TO p_staff;
END
$migration$;
