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

-- Keep the 028 wire checks independent of time. Discounts are bounded by
-- the absolute catalog ceiling here, and by the saved monthly price below.
CREATE OR REPLACE FUNCTION campaigns.valid_offer(t jsonb) RETURNS boolean
 LANGUAGE plpgsql IMMUTABLE STRICT SET search_path=pg_catalog,pg_temp AS $$
DECLARE
 a jsonb:=t->'audience'; b jsonb:=t->'benefit'; items jsonb;
 format_key CONSTANT text:='format';
 distribution_key CONSTANT text:='distribution';
 start_key CONSTANT text:='starts';
 limit_key CONSTANT text:='perAccount';
 since_key CONSTANT text:='since';
 alternatives_key CONSTANT text:='alternatives';
 cents_key CONSTANT text:='cents';
 kind_key CONSTANT text:='kind';
 cut jsonb; seen text[]:='{}';
 plans CONSTANT text[]:=ARRAY['Free','One','Plus','Pro','Ultra','Max'];
 max_time CONSTANT bigint:=253402300799999;
 max_int CONSTANT integer:=2147483647;
BEGIN
 IF (t - ARRAY['code',format_key,distribution_key,'audience',start_key,'ends','combine','count','budget',limit_key,'benefit'] = '{}'::jsonb
   AND t->>'code' ~ '^[A-Z0-9]{4,20}$' AND t->>'code' !~ '^P[A-F0-9]{19}$'
   AND jsonb_typeof(t->'code')='string' AND t->>format_key IN ('shared','personal')
   AND t->>distribution_key IN ('portal','email','unlisted')
   AND (t->>format_key='shared' OR t->>distribution_key<>'unlisted')
   AND jsonb_typeof(t->'combine')='boolean'
   AND campaigns.positive(t->start_key,max_time) AND campaigns.positive(t->'ends',max_time)
   AND t->start_key<t->'ends' AND campaigns.positive(t->'budget',max_int)
   AND campaigns.positive(t->'count',max_int)
   AND (t->limit_key='null'::jsonb OR campaigns.positive(t->limit_key,max_int))
 ) IS NOT TRUE THEN RETURN false; END IF;
 CASE a->>kind_key
 WHEN 'all','never','former' THEN IF (a-kind_key)<>'{}'::jsonb THEN RETURN false; END IF;
 WHEN 'new' THEN
   IF (a-ARRAY[kind_key,since_key])<>'{}'::jsonb OR NOT campaigns.positive(a->since_key,max_time) OR a->since_key>=t->'ends' THEN RETURN false; END IF;
 WHEN 'named','plans' THEN
   IF a->>kind_key='named' THEN
     IF (a-ARRAY[kind_key,'accounts'])<>'{}'::jsonb THEN RETURN false; END IF;
     items:=a->'accounts';
     IF EXISTS(SELECT FROM jsonb_array_elements_text(items) x WHERE x IS NULL OR x::uuid::text<>x)
       THEN RETURN false; END IF;
   ELSE
     IF (a-ARRAY[kind_key,'plans'])<>'{}'::jsonb THEN RETURN false; END IF;
     items:=a->'plans';
     IF NOT items <@ to_jsonb(plans) OR (b->>kind_key='discount' AND NOT items ? 'Free')
       THEN RETURN false; END IF;
   END IF;
   IF (jsonb_array_length(items) BETWEEN 1 AND 100 AND
       jsonb_array_length(items)=(SELECT count(DISTINCT x) FROM jsonb_array_elements(items) x))
       IS NOT TRUE THEN RETURN false; END IF;
 ELSE RETURN false;
 END CASE;
 IF b->>kind_key='grant' THEN
   RETURN campaigns.positive(b->'days',3650) AND campaigns.positive(b->cents_key,999999999)
     AND (b-ARRAY[kind_key,'days',cents_key])='{}'::jsonb;
 END IF;
 IF b->>kind_key IS DISTINCT FROM 'discount'
   OR (b-ARRAY[kind_key,'plan',cents_key,alternatives_key])<>'{}'::jsonb
   OR EXISTS (SELECT FROM jsonb_array_elements(b->alternatives_key) x
              WHERE (x-ARRAY['plan',cents_key])<>'{}'::jsonb)
 THEN RETURN false; END IF;
 FOR cut IN SELECT b UNION ALL SELECT value FROM jsonb_array_elements(b->alternatives_key) LOOP
   IF (cut->>'plan' = ANY(plans) AND cut->>'plan'<>'Free') IS NOT TRUE
      OR NOT campaigns.positive(cut->cents_key,999999) OR cut->>'plan'=ANY(seen)
      THEN RETURN false; END IF;
   seen:=array_append(seen,cut->>'plan');
 END LOOP;
 RETURN true;
EXCEPTION WHEN data_exception THEN RETURN false;
END
$$;

CREATE FUNCTION campaigns.positive_charge(t jsonb, prices jsonb) RETURNS boolean
 LANGUAGE sql IMMUTABLE STRICT SET search_path=pg_catalog,pg_temp AS $$
 SELECT NOT EXISTS (
   SELECT FROM (
     SELECT t->'benefit' AS cut
     UNION ALL SELECT value FROM jsonb_array_elements(t#>'{benefit,alternatives}')
   ) cuts
   WHERE NOT campaigns.positive(prices->(cut->>'plan'),1000000)
      OR prices->(cut->>'plan')<=cut->'cents'
 )
$$;
REVOKE ALL ON FUNCTION campaigns.positive_charge(jsonb,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION campaigns.positive_charge(jsonb,jsonb) TO p_staff;
ALTER TABLE campaigns.revision ADD CONSTRAINT positive_charge CHECK (
 state='closed' OR terms#>>'{benefit,kind}'='grant'
 OR campaigns.positive_charge(terms,discount_prices)
);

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
