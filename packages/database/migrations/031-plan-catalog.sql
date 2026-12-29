-- Private checkout consumes the immutable approvals recorded by workforce.manage.
-- No staff notes, draft prices, affected account identifiers or audit data cross over.
DO $migration$
BEGIN
SET LOCAL lock_timeout='2s';
SET LOCAL search_path=pg_catalog,pg_temp;
SET LOCAL row_security=off;
PERFORM FROM checkout.settings LIMIT 0;
LOCK TABLE workforce.management IN SHARE MODE;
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
