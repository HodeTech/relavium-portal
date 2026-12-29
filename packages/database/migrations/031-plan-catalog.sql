-- Private checkout consumes the immutable approvals recorded by workforce.manage.
-- No staff notes, draft prices, affected account identifiers or audit data cross over.
DO $migration$
BEGIN
SET LOCAL lock_timeout='2s';
SET LOCAL search_path=pg_catalog,pg_temp;
SET LOCAL row_security=off;
PERFORM FROM checkout.settings LIMIT 0;
LOCK TABLE workforce.management IN SHARE MODE;
-- At half cost a cent funds 5000 micros. Both percentage windows must
-- leave at least one whole micro when the allowance is rounded down.
CREATE OR REPLACE FUNCTION workforce.valid_terms(data jsonb) RETURNS boolean LANGUAGE sql IMMUTABLE STRICT
 SET search_path=pg_catalog,pg_temp AS $$
 SELECT data=to_jsonb(t)
   AND monthly BETWEEN 1 AND 1000000 AND annual BETWEEN monthly AND 12*monthly
   AND (week IS NULL OR week BETWEEN 1 AND 100)
   AND (short IS NULL OR (week IS NOT NULL AND short BETWEEN 1 AND 100))
   AND (short IS NULL OR monthly::bigint*week*short>=2)
   AND normal BETWEEN 1 AND 1000 AND peak BETWEEN normal AND 1000
 FROM jsonb_to_record(data) AS t(monthly integer,annual integer,week integer,short integer,normal integer,peak integer)
$$;
IF EXISTS (
  SELECT FROM (VALUES ('One'),('Plus'),('Pro'),('Ultra'),('Max')) AS tiers(sku)
  CROSS JOIN LATERAL jsonb_each(workforce.plan_review(sku,workforce.plan_time())) AS e
  WHERE e.key IN ('current','scheduled','draft') AND NOT workforce.valid_terms(e.value->'terms')
) THEN RAISE EXCEPTION 'Correct the zero-sized plan window before upgrading'; END IF;

-- The existing order guard verifies the paid term id, plan and duration.
-- The release must agree as well, including its absence on legacy purchases.
CREATE FUNCTION checkout.check_term_release() RETURNS trigger LANGUAGE plpgsql
 SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 IF NOT EXISTS (
   SELECT FROM metering.journal WHERE scope=NEW.scope AND body::jsonb->>'id'='paid-'||NEW.id
     AND (body::jsonb#>'{input,release}') IS NOT DISTINCT FROM (NEW.quote->'release')
 ) THEN RAISE insufficient_privilege; END IF;
 RETURN NEW;
END
$$;
REVOKE ALL ON FUNCTION checkout.check_term_release() FROM PUBLIC;
CREATE TRIGGER term_release BEFORE UPDATE ON checkout.orders FOR EACH ROW
 WHEN (NEW.state='paid' AND OLD.state<>'paid' AND NEW.quote#>>'{item,kind}'='subscription')
 EXECUTE FUNCTION checkout.check_term_release();


CREATE INDEX plan_approvals ON workforce.management
 ((release->>'plan'), ((release->>'effective')::bigint) DESC, number DESC)
 WHERE release IS NOT NULL AND outcome='allowed' AND intent#>>'{task,kind}'='approve';

-- Publication takes SHARE on checkout.orders before finalizing the subscriber set.
-- Take the matching writer lock before any member locks, then sample the clock
-- and read with a new snapshot. Concurrent checkouts remain compatible.
CREATE FUNCTION checkout.lock_plan_catalog() RETURNS void
 LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 IF current_setting('transaction_isolation')<>'read committed' THEN RAISE check_violation; END IF;
 LOCK TABLE checkout.orders IN ROW EXCLUSIVE MODE;
END
$$;
CREATE FUNCTION checkout.plan_catalog(instant_ms bigint) RETURNS jsonb
 LANGUAGE sql STABLE STRICT SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 WITH approved AS NOT MATERIALIZED (
   SELECT release->>'plan' AS sku, (release->>'effective')::bigint AS due,
      release||jsonb_build_object('number',number) AS version, number
   FROM workforce.management
   WHERE release IS NOT NULL AND outcome='allowed' AND intent#>>'{task,kind}'='approve'
 ), tiers(sku) AS (VALUES ('One'),('Plus'),('Pro'),('Ultra'),('Max'))
 SELECT jsonb_build_object(
   'active',coalesce(jsonb_agg(current_plan.version ORDER BY tiers.sku)
                    FILTER (WHERE current_plan.version IS NOT NULL),'[]'::jsonb),
   'next',min(future.due)
 )
 FROM tiers
 LEFT JOIN LATERAL (
   SELECT version FROM approved a WHERE a.sku=tiers.sku AND due<=instant_ms
   ORDER BY due DESC,number DESC LIMIT 1
 ) current_plan ON true
 LEFT JOIN LATERAL (
   SELECT due FROM approved a WHERE a.sku=tiers.sku AND due>instant_ms
   ORDER BY due LIMIT 1
 ) future ON true
$$;
REVOKE ALL ON FUNCTION checkout.lock_plan_catalog(),checkout.plan_catalog(bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION checkout.lock_plan_catalog(),checkout.plan_catalog(bigint) TO p_account,p_receipts;
END
$migration$;
