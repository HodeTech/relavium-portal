-- Writers are drained. Reject ambiguous history rather than fabricating an
-- operator, timestamp or funding limit for a previous reservation.
DO $migration$
DECLARE
 draft_state CONSTANT text := 'draft';
 benefit_kind CONSTANT text[] := ARRAY['benefit','kind'];
BEGIN
SET LOCAL lock_timeout='2s';
SET LOCAL search_path=pg_catalog,pg_temp;
SET LOCAL row_security=off;
PERFORM FROM checkout.settings LIMIT 0;
LOCK TABLE campaigns.revision,campaigns.redemption,campaigns.expense IN ACCESS EXCLUSIVE MODE;
IF (SELECT count(*)<>1 OR NOT bool_and(pg_catalog.oidvectortypes(p.proargtypes)='text, text, uuid[]'
         AND p.prorettype='jsonb'::regtype
         AND obj_description(p.oid,'pg_proc') IS NOT DISTINCT FROM 'Campaign report with statement time and successor claims')
       FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
       WHERE n.nspname='campaigns' AND p.proname='report') THEN RAISE undefined_function; END IF;

ALTER TABLE campaigns.expense ALTER COLUMN actor SET NOT NULL, ALTER COLUMN recorded SET NOT NULL;
CREATE FUNCTION campaigns.within_limits(t jsonb, used jsonb) RETURNS boolean
 LANGUAGE sql IMMUTABLE STRICT SET search_path=pg_catalog,pg_temp AS $$
 SELECT (t->'count') >= (used->'count') AND (t->'budget') >= (used->'budget')
    AND (cap IS NULL OR cap >= (used->>'perAccount')::bigint)
 FROM (SELECT (t->>'perAccount')::bigint AS cap) limits
$$;

IF EXISTS (
 SELECT FROM campaigns.revision r LEFT JOIN campaigns.revision p
   ON p.id=r.id AND p.revision=r.revision-1
 WHERE (r.revision=1 AND r.state<>draft_state) OR (r.revision>1 AND (p.id IS NULL
   OR p.state='closed' OR p.terms->'code'<>r.terms->'code' OR p.terms->'format'<>r.terms->'format'
   OR p.terms#>benefit_kind<>r.terms#>benefit_kind
   OR (r.state='live' AND p.state<>draft_state)
   OR (r.state<>draft_state AND r.terms<>p.terms)))
) OR EXISTS (
 SELECT FROM (SELECT DISTINCT ON (id) id,terms FROM campaigns.revision ORDER BY id,revision DESC) r
 WHERE campaigns.within_limits(r.terms,campaigns.exposure(r.id)) IS NOT TRUE
) OR EXISTS (
 SELECT FROM campaigns.redemption r JOIN campaigns.revision v ON v.id=r.campaign AND v.revision=r.revision
 WHERE v.state<>'live' OR v.terms#>>benefit_kind<>r.kind
    OR (v.terms#>>'{benefit,days}')::integer IS DISTINCT FROM r.days
    OR (r.cents<>(v.terms#>>'{benefit,cents}')::integer AND NOT EXISTS (
      SELECT FROM jsonb_array_elements(v.terms#>'{benefit,alternatives}') x WHERE (x->>'cents')::integer=r.cents))
) THEN RAISE EXCEPTION 'Inconsistent campaign history'; END IF;

-- check_revision obtains the campaign lock first. Use a fresh snapshot for
-- capacity after waiting for a buyer, including for a direct staff insert.
CREATE FUNCTION campaigns.check_limits() RETURNS trigger LANGUAGE plpgsql
 SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 IF current_setting('transaction_isolation')<>'read committed'
    OR campaigns.within_limits(NEW.terms,campaigns.exposure(NEW.id)) IS NOT TRUE
 THEN RAISE check_violation; END IF;
 RETURN NEW;
END
$$;
REVOKE ALL ON FUNCTION campaigns.within_limits(jsonb,jsonb), campaigns.check_limits() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION campaigns.within_limits(jsonb,jsonb) TO p_staff;
CREATE TRIGGER limit_revision BEFORE INSERT ON campaigns.revision
 FOR EACH ROW EXECUTE FUNCTION campaigns.check_limits();

-- The isolated host can enumerate outstanding payers without joining customer data.
-- 029 selects redemptions by campaign and no longer joins all paid sales.
DROP INDEX campaigns.paid_sales;
CREATE INDEX held_payers ON campaigns.redemption(scope) WHERE state='held';
DROP INDEX checkout.code_refusals;
CREATE INDEX campaign_refusals ON checkout.refusals(scope,refused)
 WHERE intent->>'kind' IN ('creditStatus','redeem') OR
 (reason='ineligible' AND intent->>'kind' IN ('checkGrant','preview'));
END
$migration$;
