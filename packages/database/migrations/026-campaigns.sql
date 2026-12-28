-- Private personal checkout. The account and staff writers serialize on
-- the same campaign key, then read the latest committed revision and holds.
DO $migration$
DECLARE t text;
BEGIN
SET LOCAL lock_timeout='2s';
SET LOCAL search_path=pg_catalog,pg_temp;
SET LOCAL row_security=off;
PERFORM FROM checkout.settings LIMIT 0;
LOCK TABLE checkout.orders IN SHARE MODE;
CREATE SCHEMA campaigns;
REVOKE ALL ON SCHEMA campaigns FROM PUBLIC;
GRANT USAGE ON SCHEMA campaigns TO p_staff,p_account;
CREATE OR REPLACE FUNCTION workforce.valid_permissions(items jsonb) RETURNS boolean LANGUAGE sql IMMUTABLE STRICT
 SET search_path=pg_catalog,pg_temp AS $$
 SELECT CASE WHEN jsonb_typeof(items)='array' THEN
   items <@ '["catalog.review","catalog.publish","support","payment.read","refund","correction","goodwill","subscription.edit","plan.edit","suspension","campaign.expense","campaign.edit","campaign.publish","report"]'::jsonb
   AND jsonb_array_length(items)=(SELECT count(DISTINCT value) FROM jsonb_array_elements(items))
 ELSE false END
$$;
CREATE TABLE campaigns.revision(
 id uuid, revision integer CHECK(revision>0), terms jsonb NOT NULL,
 state text NOT NULL CHECK(state IN ('draft','live','closed')),
 recorded timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(id,revision)
);
CREATE UNIQUE INDEX original_code ON campaigns.revision((terms->>'code')) WHERE revision=1;
CREATE TABLE campaigns.expense(
 id uuid PRIMARY KEY,campaign uuid NOT NULL,kind text NOT NULL CHECK(kind IN ('advertising','sponsorship','partner')),
 cents integer NOT NULL CHECK(cents>0)
);
CREATE TABLE campaigns.decision(
 actor text REFERENCES workforce.principal, decision uuid, intent jsonb NOT NULL,result jsonb NOT NULL,
 recorded timestamptz NOT NULL DEFAULT clock_timestamp(), PRIMARY KEY(actor,decision)
);
GRANT SELECT,INSERT ON campaigns.revision,campaigns.expense,campaigns.decision TO p_staff;
CREATE TABLE campaigns.redemption(
 scope uuid REFERENCES identity.member(scope), id uuid, campaign uuid, revision integer NOT NULL,
 kind text NOT NULL CHECK(kind IN ('discount','grant')), cents integer NOT NULL CHECK(cents>0),
 days integer, state text NOT NULL CHECK(state IN ('held','paid','released')),
 standalone boolean NOT NULL, created bigint NOT NULL, fee integer NOT NULL CHECK(fee>=0),
 PRIMARY KEY(scope,id,campaign), UNIQUE(scope,id,kind),
 FOREIGN KEY(campaign,revision) REFERENCES campaigns.revision,
 CHECK((days IS NOT NULL)=(kind='grant') AND days BETWEEN 1 AND 3650),
 CHECK(NOT standalone OR (kind='grant' AND state='paid'))
);
CREATE INDEX exposure_by_account ON campaigns.redemption(campaign,scope) INCLUDE(cents) WHERE state<>'released';
CREATE TABLE campaigns.consent(
 scope uuid REFERENCES identity.member(scope), revision integer, enabled boolean NOT NULL,
 changed bigint NOT NULL, PRIMARY KEY(scope,revision)
);
-- Local capture only. No address, recipient list, message or external queue.
CREATE TABLE campaigns.capture(
 scope uuid, campaign uuid, revision integer NOT NULL, consent integer NOT NULL, captured bigint NOT NULL,
 PRIMARY KEY(scope,campaign), FOREIGN KEY(scope,consent) REFERENCES campaigns.consent,
 FOREIGN KEY(campaign,revision) REFERENCES campaigns.revision
);
FOREACH t IN ARRAY ARRAY['revision','expense','decision','consent','capture'] LOOP
 EXECUTE format('CREATE TRIGGER preserve BEFORE UPDATE OR DELETE OR TRUNCATE ON campaigns.%I FOR EACH STATEMENT EXECUTE FUNCTION pilot.protect_history()',t);
END LOOP;
CREATE TRIGGER preserve BEFORE DELETE OR TRUNCATE ON campaigns.redemption
 FOR EACH STATEMENT EXECUTE FUNCTION pilot.protect_history();
ALTER TABLE campaigns.consent ENABLE ROW LEVEL SECURITY;
ALTER TABLE campaigns.consent FORCE ROW LEVEL SECURITY;
CREATE POLICY scoped ON campaigns.consent USING(checkout.bound(scope));
GRANT SELECT,INSERT ON campaigns.consent TO p_account;

CREATE FUNCTION campaigns.lock(target uuid) RETURNS void LANGUAGE sql VOLATILE STRICT
 SET search_path=pg_catalog,pg_temp AS $$
 SELECT pg_advisory_xact_lock(hashtextextended(target::text,9001))
$$;
CREATE FUNCTION campaigns.exposure(target uuid) RETURNS jsonb LANGUAGE sql STABLE STRICT SECURITY DEFINER
 SET search_path=pg_catalog,pg_temp AS $$
 SELECT jsonb_build_object('count',coalesce(sum(n),0),'budget',coalesce(sum(total),0),'perAccount',coalesce(max(n),0))
 FROM (SELECT scope,count(*) n,sum(cents) total FROM campaigns.redemption
 WHERE campaign=target AND state<>'released' GROUP BY scope) AS used
$$;

-- Never project cohorts or other accounts' usage to the scoped checkout.
CREATE FUNCTION campaigns.available(target uuid,at_ms bigint,plan_name text)
 RETURNS TABLE(id uuid,revision integer,code text,benefit jsonb,ends bigint,combine boolean,distribution text)
 LANGUAGE sql STABLE STRICT SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 WITH person AS (
   SELECT m.scope, floor(extract(epoch FROM p."createdAt")*1000)::bigint AS registered,
     EXISTS (SELECT FROM checkout.orders o WHERE o.scope=m.scope AND o.state='paid'
       AND o.quote#>>'{item,kind}'='subscription') AS subscribed,
     NOT EXISTS (SELECT FROM checkout.orders o WHERE o.scope=m.scope
       AND o.quote#>>'{item,kind}'='subscription'
       AND (o.deferred OR o.disputed OR checkout.contested(o.scope,o.id))) AS settled_history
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
 AND used.n<(terms->>'count')::integer AND used.total+(cut->>'cents')::integer<=(terms->>'budget')::integer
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

-- Lock in a separate statement before calling. Retain the exact revision,
-- including the original amount and lifetime, until a final order outcome.
CREATE FUNCTION campaigns.reserve(target uuid,ref uuid,at_ms bigint,plan_name text,selected jsonb,direct boolean,fee_cents integer)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE n integer; promised integer:=jsonb_array_length(selected); key_id uuid;
BEGIN
 IF target IS DISTINCT FROM pilot.require_scope('p_account') OR promised NOT BETWEEN 1 AND 2
   OR (direct AND promised<>1) THEN RAISE insufficient_privilege; END IF;
 FOR key_id IN SELECT (x->>'id')::uuid FROM jsonb_array_elements(selected) x ORDER BY 1 LOOP
   PERFORM campaigns.lock(key_id);
 END LOOP;
 INSERT INTO campaigns.redemption(scope,id,campaign,revision,kind,cents,days,state,standalone,created,fee)
 SELECT target,ref,a.id,a.revision,a.benefit->>'kind',(a.benefit->>'cents')::integer,
   (a.benefit->>'days')::integer,CASE WHEN direct THEN 'paid' ELSE 'held' END,direct,at_ms,fee_cents
 FROM campaigns.available(target,at_ms,plan_name) a JOIN jsonb_array_elements(selected) x
 ON a.id=(x->>'id')::uuid AND a.revision=(x->>'revision')::integer
 WHERE (promised=1 OR a.combine)
   AND a.benefit->>'plan' IS NOT DISTINCT FROM x->>'plan'
   AND a.benefit->'cents'=x->'cents' AND a.benefit->'kind'=x->'kind';
 GET DIAGNOSTICS n=ROW_COUNT;
 IF n IS DISTINCT FROM promised THEN RAISE check_violation; END IF;
END
$$;
-- Both sides must commit together. A rollback during either append leaves
-- the original order pending and its entire reservation available for lookup.
CREATE FUNCTION campaigns.paired() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
 SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 IF NEW.state='held' AND NOT EXISTS (
     SELECT FROM checkout.orders o WHERE o.scope=NEW.scope AND o.id=NEW.id
      AND o.quote->'benefits' @> jsonb_build_array(jsonb_build_object(
        'id',NEW.campaign,'revision',NEW.revision,'kind',NEW.kind,'cents',NEW.cents,'days',NEW.days))
 ) THEN RAISE check_violation; END IF;
 IF NEW.state='paid' AND NEW.kind='grant' AND NOT EXISTS (
     SELECT FROM metering.journal j WHERE j.scope=NEW.scope AND j.body::jsonb->>'id'='promo-'||NEW.id
       AND j.xmin=pg_current_xact_id()::xid
 ) THEN RAISE check_violation; END IF;
 RETURN NULL;
END
$$;
CREATE CONSTRAINT TRIGGER pair_redemption AFTER INSERT OR UPDATE ON campaigns.redemption
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION campaigns.paired();
CREATE FUNCTION campaigns.finish() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
 SET search_path=pg_catalog,pg_temp AS $$
DECLARE n integer;
BEGIN
 UPDATE campaigns.redemption SET state=CASE WHEN NEW.state='paid' THEN NEW.state ELSE 'released' END
 WHERE scope=NEW.scope AND id=NEW.id AND NOT standalone AND state='held';
 GET DIAGNOSTICS n=ROW_COUNT;
 IF n<>jsonb_array_length(NEW.quote->'benefits') THEN RAISE check_violation; END IF;
 RETURN NEW;
END
$$;
CREATE TRIGGER finish_campaign AFTER UPDATE OF state ON checkout.orders
 FOR EACH ROW WHEN (NEW.quote ? 'benefits' AND OLD.state IN ('pending','review') AND NEW.state IN ('paid','declined','cancelled'))
 EXECUTE FUNCTION campaigns.finish();

-- The private account service (p_account) rechecks current authority, campaign
-- eligibility and the latest consent at the instant of local capture.
CREATE FUNCTION campaigns.capture_offer(target uuid,selected uuid,at_ms bigint,plan_name text)
 RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 IF target IS DISTINCT FROM pilot.require_scope('p_account') THEN RAISE insufficient_privilege; END IF;
 INSERT INTO campaigns.capture(scope,campaign,revision,consent,captured)
 SELECT target,a.id,a.revision,c.revision,at_ms FROM campaigns.available(target,at_ms,plan_name) a
 JOIN LATERAL (SELECT revision,enabled FROM campaigns.consent WHERE scope=target ORDER BY revision DESC LIMIT 1) c ON c.enabled
 WHERE a.id=selected AND a.distribution='email'
 ON CONFLICT DO NOTHING;
 RETURN FOUND;
END
$$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA campaigns FROM PUBLIC;
GRANT EXECUTE ON FUNCTION campaigns.lock(uuid) TO p_staff,p_account;
GRANT EXECUTE ON FUNCTION campaigns.exposure(uuid) TO p_staff;
GRANT EXECUTE ON FUNCTION campaigns.available(uuid,bigint,text),campaigns.reserve(uuid,uuid,bigint,text,jsonb,boolean,integer),
 campaigns.capture_offer(uuid,uuid,bigint,text) TO p_account;
CREATE OR REPLACE FUNCTION metering.check_writer() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,pg_temp AS $$
DECLARE item jsonb:=NEW.body::jsonb; op text:=item#>>'{input,type}';
 actor_id text:=item->>'actor';
 restore_op CONSTANT text:='restore';
BEGIN
 IF (session_user='p_identity' AND op IN ('choice','term','adopt'))
    OR (session_user='p_staff' AND op='release') THEN RETURN NEW; END IF;
 IF actor_id IS DISTINCT FROM coalesce(item#>>'{input,device}',session_user::text)
    OR op IS NULL OR op IN ('inspect','repair') THEN RAISE insufficient_privilege; END IF;
 -- An account writer can post only the exact promotional lot backing a
 -- direct redemption or paid checkout finalized in this transaction.
 IF op='grant' AND pilot.authorized(NEW.scope,'p_account') AND actor_id=session_user AND EXISTS (
   SELECT FROM campaigns.redemption r
   WHERE r.scope=NEW.scope AND r.kind='grant' AND item->>'id'='promo-'||r.id
     AND item->'input'=jsonb_build_object('type',op,'currency','USD','source','promotion',
       'lot',item->>'id','origin',item->>'id','validDays',r.days,
       'amountUSD',to_char(r.cents::numeric/100,'FM99999990.000000'))
     AND r.xmin=pg_current_xact_id()::xid AND r.state='paid'
     AND (NOT r.standalone OR r.created=(item->>'at')::bigint)
 ) THEN RETURN NEW; END IF;
 IF op IN (restore_op,'refund') AND pilot.authorized(NEW.scope,'p_account')
    AND actor_id=session_user AND EXISTS (
      SELECT FROM metering.decisions d JOIN identity.member m USING(scope)
      CROSS JOIN LATERAL (SELECT body->'claims' AS claims FROM checkout.settings WHERE scope=m.scope ORDER BY revision DESC LIMIT 1) s
      CROSS JOIN LATERAL (SELECT d.intent#>>'{task,order}' AS id,
       d.intent#>>'{task,reason}'='eligible' AS approved) c
      WHERE m.scope=NEW.scope AND NOT m.active AND d.xmin=pg_current_xact_id()::xid
       AND d.intent#>>'{task,kind}'='refund' AND item->>'id'='close-'||c.id
       AND s.claims->c.id @> '{"state":"pending"}'
       AND d.intent#>'{task,amount}'=s.claims->c.id->'amount'
       AND CASE WHEN op=restore_op THEN item#>>'{input,term}'=s.claims->c.id->>'term'
         AND coalesce((item#>>'{input,retire}')::boolean,false)=c.approved
        ELSE item#>>'{input,lot}'='paid-'||c.id AND item#>>'{input,claim}'='case-'||c.id
         AND coalesce((item#>>'{input,release}')::boolean,false)<>c.approved END
    ) THEN RETURN NEW; END IF;
 IF NOT metering.authorize(NEW.scope,(item#>>'{input,device}')::uuid,op)
 THEN RAISE insufficient_privilege; END IF;
 RETURN NEW;
END
$$;

END
$migration$;
