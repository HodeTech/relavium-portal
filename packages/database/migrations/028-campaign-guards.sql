-- Expand while checkout, account and staff writers are drained. Preserve
-- applied migrations and validate existing evidence before reopening.
DO $migration$
BEGIN
SET LOCAL lock_timeout='2s';
SET LOCAL search_path=pg_catalog,pg_temp;
SET LOCAL row_security=off;
PERFORM FROM checkout.settings LIMIT 0;
LOCK TABLE campaigns.revision, campaigns.redemption IN ACCESS EXCLUSIVE MODE;
IF to_regprocedure('campaigns.report(text,uuid[])') IS NULL THEN RAISE undefined_function; END IF;

-- Invalid durable terms must never reach casts in the shared customer projection.
CREATE FUNCTION campaigns.positive(value jsonb, ceiling bigint) RETURNS boolean
 LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$
 SELECT coalesce(jsonb_typeof(value)='number' AND value::text ~ '^[1-9][0-9]*$'
   AND (value::text)::numeric<=ceiling,false)
$$;

CREATE FUNCTION campaigns.valid_offer(t jsonb) RETURNS boolean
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
 cut jsonb; price integer; seen text[]:='{}';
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
   price:=CASE cut->>'plan' WHEN 'One' THEN 1000 WHEN 'Plus' THEN 2000 WHEN 'Pro' THEN 5000
     WHEN 'Ultra' THEN 10000 WHEN 'Max' THEN 20000 END;
   IF price IS NULL OR NOT campaigns.positive(cut->cents_key,price-1) OR cut->>'plan'=ANY(seen)
      THEN RETURN false; END IF;
   seen:=array_append(seen,cut->>'plan');
 END LOOP;
 RETURN true;
EXCEPTION WHEN data_exception THEN RETURN false;
END
$$;
REVOKE ALL ON FUNCTION campaigns.positive(jsonb,bigint),campaigns.valid_offer(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION campaigns.positive(jsonb,bigint),campaigns.valid_offer(jsonb) TO p_staff;
ALTER TABLE campaigns.revision ADD CONSTRAINT valid_terms CHECK(campaigns.valid_offer(terms));

CREATE FUNCTION campaigns.check_revision() RETURNS trigger LANGUAGE plpgsql
 SET search_path=pg_catalog,pg_temp AS $$
DECLARE prior campaigns.revision%ROWTYPE;
BEGIN
 PERFORM campaigns.lock(NEW.id);
 SELECT * INTO prior FROM campaigns.revision WHERE id=NEW.id ORDER BY revision DESC LIMIT 1;
 IF NEW.revision::bigint<>coalesce(prior.revision,0)::bigint+1 OR prior.state='closed'
   OR (prior.id IS NOT NULL AND (NEW.terms->'code'<>prior.terms->'code'
     OR NEW.terms->'format'<>prior.terms->'format'
     OR NEW.terms#>'{benefit,kind}'<>prior.terms#>'{benefit,kind}'))
   OR (NEW.state='closed' AND NEW.terms IS DISTINCT FROM prior.terms)
   OR (session_user='p_staff' AND NEW.state='live' AND
     (prior.state IS DISTINCT FROM 'draft' OR NEW.terms IS DISTINCT FROM prior.terms))
 THEN RAISE check_violation; END IF;
 RETURN NEW;
END
$$;
CREATE TRIGGER check_revision BEFORE INSERT ON campaigns.revision
 FOR EACH ROW EXECUTE FUNCTION campaigns.check_revision();

ALTER TABLE campaigns.expense
 ADD COLUMN actor text REFERENCES workforce.principal,
 ADD COLUMN recorded timestamptz,
 ADD COLUMN anchor integer GENERATED ALWAYS AS (1) STORED,
 ADD FOREIGN KEY(campaign,anchor) REFERENCES campaigns.revision(id,revision);
ALTER TABLE campaigns.expense ALTER COLUMN recorded SET DEFAULT clock_timestamp();
CREATE INDEX code_refusals ON checkout.refusals(scope,refused)
 WHERE reason='ineligible' AND intent->>'kind' IN ('checkGrant','redeem','preview');
CREATE INDEX expense_anchor ON campaigns.expense(campaign);
ALTER TABLE campaigns.consent
 ADD CHECK(changed>0), ADD FOREIGN KEY(scope,revision) REFERENCES checkout.settings(scope,revision)
 DEFERRABLE INITIALLY DEFERRED;
ALTER TABLE campaigns.capture ADD CHECK(captured>0);
ALTER TABLE campaigns.redemption ADD CHECK(created>0 AND fee=CASE WHEN standalone THEN 0 ELSE 50 END);

CREATE FUNCTION campaigns.check_transition() RETURNS trigger LANGUAGE plpgsql
 SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 IF OLD.state<>'held' OR NEW.state NOT IN ('paid','released')
   OR (to_jsonb(OLD)-'state')<>(to_jsonb(NEW)-'state') THEN RAISE check_violation; END IF;
 RETURN NEW;
END
$$;
CREATE TRIGGER check_transition BEFORE UPDATE ON campaigns.redemption
 FOR EACH ROW EXECUTE FUNCTION campaigns.check_transition();
REVOKE ALL ON FUNCTION campaigns.check_transition(),campaigns.check_revision() FROM PUBLIC;

-- Withhold history targeting until the payment is resolved. An unclaimed
-- expired order is first cancelled by checkout under the same payer lock.
CREATE OR REPLACE FUNCTION campaigns.available(target uuid,at_ms bigint,plan_name text)
 RETURNS TABLE(id uuid,revision integer,code text,benefit jsonb,ends bigint,combine boolean,distribution text)
 LANGUAGE sql STABLE STRICT SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 WITH person AS (
   SELECT m.scope, floor(extract(epoch FROM p."createdAt")*1000)::bigint AS registered,
     EXISTS (SELECT FROM checkout.orders o WHERE o.scope=m.scope AND o.state='paid'
       AND o.quote#>>'{item,kind}'='subscription') AS subscribed,
     NOT EXISTS (SELECT FROM checkout.orders o WHERE o.scope=m.scope
       AND o.quote#>>'{item,kind}'='subscription'
       AND (o.state IN ('pending','review') OR o.deferred OR o.disputed OR checkout.contested(o.scope,o.id))) AS settled_history
   FROM identity.member m JOIN identity.principal p ON p.id=m.principal
   WHERE m.scope=target AND pilot.authorized(target,'p_account') AND m.active AND m.sharing<>'verify'
 ), latest AS (
   SELECT DISTINCT ON (r.id) r.id,r.revision,r.terms,r.state FROM campaigns.revision r ORDER BY r.id,r.revision DESC
 )
 SELECT l.id,l.revision,
   CASE WHEN terms->>'format'='shared' THEN terms->>'code'
    ELSE 'P'||upper(left(encode(sha256(convert_to(l.id::text||target::text,'UTF8')),'hex'),19)) END,
   cut,(terms->>'ends')::bigint,(terms->>'combine')::boolean,terms->>'distribution'
 FROM latest l CROSS JOIN person
 CROSS JOIN LATERAL (
   SELECT (terms->'benefit')-'alternatives' AS cut
   UNION ALL
   SELECT extra || '{"kind":"discount"}'::jsonb FROM jsonb_array_elements(terms#>'{benefit,alternatives}') extra
 ) choices
 CROSS JOIN LATERAL (SELECT terms->'audience' AS audience) a
 CROSS JOIN LATERAL (
   SELECT count(*) n,count(*) FILTER(WHERE r.scope=target) own,coalesce(sum(r.cents),0) total
    FROM campaigns.redemption r WHERE r.campaign=l.id AND r.state<>'released'
 ) used
 WHERE l.state='live' AND (terms->>'starts')::bigint<=at_ms AND at_ms<(terms->>'ends')::bigint
 AND used.n<(terms->>'count')::integer AND used.total+(cut->>'cents')::bigint<=(terms->>'budget')::integer
 AND (terms->>'perAccount' IS NULL OR used.own<(terms->>'perAccount')::integer)
 AND (terms#>>'{benefit,kind}'<>'discount' OR plan_name='Free')
 AND CASE audience->>'kind'
   WHEN 'all' THEN true
   WHEN 'named' THEN audience->'accounts' ? target::text
   WHEN 'new' THEN registered>=(audience->>'since')::bigint AND registered<=at_ms
   WHEN 'never' THEN settled_history AND NOT subscribed
   -- A refund pause or renewal retry can temporarily show Free. Checkout
   -- retires the paid term only after the contract has actually ended.
   WHEN 'former' THEN settled_history AND subscribed AND plan_name='Free' AND
     (SELECT body->>'paidTerm' FROM checkout.settings
        WHERE scope=target ORDER BY revision DESC LIMIT 1) IS NULL
   WHEN 'plans' THEN audience->'plans' ? plan_name
   ELSE false END
 ORDER BY l.id,cut->>'plan'
$$;

CREATE OR REPLACE FUNCTION campaigns.paired() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
 SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 IF NEW.standalone AND EXISTS(SELECT FROM checkout.orders WHERE scope=NEW.scope AND id=NEW.id)
 THEN RAISE check_violation; END IF;
 IF NEW.state='held' AND NOT EXISTS (
     SELECT FROM checkout.orders o WHERE o.scope=NEW.scope AND o.id=NEW.id
      AND o.quote->'benefits' @> jsonb_build_array(jsonb_build_object(
        'id',NEW.campaign,'revision',NEW.revision,'kind',NEW.kind,'cents',NEW.cents,'days',NEW.days,
        'plan',CASE WHEN NEW.kind='discount' THEN o.quote#>>'{item,plan}' END))
 ) THEN RAISE check_violation; END IF;
 IF NEW.state='paid' AND NEW.kind='grant' AND NOT EXISTS (
     SELECT FROM metering.journal j WHERE j.scope=NEW.scope AND j.body::jsonb->>'id'='promo-'||NEW.id
       AND j.xmin=pg_current_xact_id()::xid
 ) THEN RAISE check_violation; END IF;
 RETURN NULL;
END
$$;

CREATE OR REPLACE FUNCTION campaigns.capture_offer(target uuid,selected uuid,at_ms bigint,plan_name text)
 RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 IF target IS DISTINCT FROM pilot.require_scope('p_account') THEN RAISE insufficient_privilege; END IF;
 PERFORM campaigns.lock(selected);
 INSERT INTO campaigns.capture(scope,campaign,revision,consent,captured)
 SELECT target,a.id,a.revision,c.revision,at_ms FROM campaigns.available(target,at_ms,plan_name) a
 JOIN LATERAL (SELECT revision,enabled FROM campaigns.consent WHERE scope=target ORDER BY revision DESC LIMIT 1) c ON c.enabled
 WHERE a.id=selected AND a.distribution='email'
 ON CONFLICT DO NOTHING;
 RETURN FOUND;
END
$$;
END
$migration$;
