-- Only new claims follow the current catalog. Existing holds and paid
-- redemptions retain the quote that was accepted before the price change.
DO $migration$
BEGIN
SET LOCAL lock_timeout='2s';
SET LOCAL search_path=pg_catalog,pg_temp;
SET LOCAL row_security=off;
PERFORM FROM checkout.settings LIMIT 0;
LOCK TABLE campaigns.revision IN ACCESS EXCLUSIVE MODE;

-- Legacy discounts were reviewed at the original monthly prices. A grant
-- has no price dependency. Newly published discounts store only their SKUs.
ALTER TABLE campaigns.revision ADD COLUMN discount_prices jsonb NOT NULL
 DEFAULT '{"One":1000,"Plus":2000,"Pro":5000,"Ultra":10000,"Max":20000}'::jsonb
 CHECK (jsonb_typeof(discount_prices)='object');

CREATE FUNCTION campaigns.monthly_prices(instant_ms bigint) RETURNS jsonb
 LANGUAGE sql STABLE STRICT SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT '{"One":1000,"Plus":2000,"Pro":5000,"Ultra":10000,"Max":20000}'::jsonb
   || coalesce(jsonb_object_agg(v->>'plan',v#>'{terms,monthly}'),'{}'::jsonb)
 FROM jsonb_array_elements(checkout.plan_catalog(instant_ms)->'active') AS active(v)
$$;

-- The staff role needs neither checkout access nor future releases. No order
-- lock is taken after a campaign lock. Read again at publication and at claim.
CREATE FUNCTION campaigns.review_prices() RETURNS jsonb
 LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT campaigns.monthly_prices(workforce.plan_time())
$$;
REVOKE ALL ON FUNCTION campaigns.monthly_prices(bigint),campaigns.review_prices() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION campaigns.review_prices() TO p_staff;

-- Keep one eligibility predicate for listing, code lookup, capture and reserve.
-- Unchanged alternatives remain eligible, even in a multi-plan campaign.
ALTER FUNCTION campaigns.available(uuid,bigint,text) RENAME TO eligible;
REVOKE ALL ON FUNCTION campaigns.eligible(uuid,bigint,text) FROM PUBLIC,p_account;
CREATE FUNCTION campaigns.available(target uuid,at_ms bigint,plan_name text)
 RETURNS TABLE(id uuid,revision integer,code text,benefit jsonb,ends bigint,combine boolean,distribution text)
 LANGUAGE sql STABLE STRICT SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 WITH prices AS MATERIALIZED (SELECT campaigns.monthly_prices(at_ms) AS current_prices)
 SELECT a.* FROM campaigns.eligible(target,at_ms,plan_name) a
 JOIN campaigns.revision r ON r.id=a.id AND r.revision=a.revision
 CROSS JOIN prices
 WHERE a.benefit->>'kind'='grant' OR (
   current_prices->(a.benefit->>'plan')=r.discount_prices->(a.benefit->>'plan')
   AND (current_prices->>(a.benefit->>'plan'))::integer>(a.benefit->>'cents')::integer
 )
$$;
REVOKE ALL ON FUNCTION campaigns.available(uuid,bigint,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION campaigns.available(uuid,bigint,text) TO p_account;
END
$migration$;
