DO $migration$
DECLARE
 t text;
 digest_pattern CONSTANT text := '^[0-9a-f]{64}$';
BEGIN
SET LOCAL lock_timeout='2s';
SET LOCAL search_path=pg_catalog,pg_temp;

-- Historical reservations may already have crossed the boundary.
ALTER TABLE checkout.orders ADD COLUMN member_revision integer,
  ADD COLUMN claimed boolean NOT NULL DEFAULT true,
  ADD CONSTRAINT order_shape CHECK (sequence>0 AND authorized>0 AND serial>=0
    AND quote @> jsonb_build_object('scope',scope,'id',id)
    AND (member_revision IS NULL OR member_revision>0)
    AND (observed IS NULL OR observed>=authorized)
    AND (captured IS NULL OR captured IS NOT DISTINCT FROM observed));
ALTER TABLE checkout.orders ALTER COLUMN claimed SET DEFAULT false;
ALTER TABLE checkout.orders ADD COLUMN capture_serial integer;
-- An older reader stored the conflict but could leave either side collectible.
UPDATE checkout.orders o SET disputed=true
 WHERE EXISTS(SELECT FROM checkout.conflicts c LEFT JOIN checkout.evidence e USING(scope,event)
   WHERE c.scope=o.scope AND o.id IN (c.id,e.id));
UPDATE checkout.orders o SET capture_serial=coalesce((
 SELECT min((body->>'serial')::integer) FROM checkout.evidence e
 WHERE e.scope=o.scope AND e.id=o.id AND e.body->>'state'='paid'
 AND (e.body->>'captured')::bigint=o.observed),o.serial)
 WHERE observed IS NOT NULL;
ALTER TABLE checkout.orders ADD CONSTRAINT capture_sequence CHECK (
  (observed IS NULL)=(capture_serial IS NULL) AND capture_serial BETWEEN 1 AND serial);
GRANT UPDATE(capture_serial) ON checkout.orders TO p_account,p_receipts;
GRANT UPDATE(claimed) ON checkout.orders TO p_account;
ALTER TABLE checkout.settings ADD CONSTRAINT revision_match CHECK
 (revision>0 AND body @> jsonb_build_object('revision',revision));
ALTER TABLE checkout.refusals ADD COLUMN actor text, ADD COLUMN prior_revision integer;
ALTER TABLE checkout.deliveries ADD UNIQUE(position);
EXECUTE format('ALTER TABLE checkout.deliveries ADD CONSTRAINT delivery_shape '
 'CHECK(fingerprint ~ %L AND delivery ~ ''^[A-Za-z0-9_-]{1,128}$'') NOT VALID', digest_pattern);
-- Preserve the alternate issuer's historical opaque fixture fingerprints.
-- New rows always have to pass the digest check.
IF NOT EXISTS (SELECT FROM checkout.deliveries WHERE fingerprint !~ digest_pattern) THEN
 ALTER TABLE checkout.deliveries VALIDATE CONSTRAINT delivery_shape;
END IF;
CREATE TABLE checkout.delivery_conflicts (
 scope uuid NOT NULL, id uuid, issuer text NOT NULL, delivery text NOT NULL,
 fingerprint text NOT NULL, signal jsonb NOT NULL,
 observed bigint NOT NULL CHECK(observed>0),
 PRIMARY KEY(scope,issuer,delivery,fingerprint),
 FOREIGN KEY(scope,issuer) REFERENCES checkout.merchants(scope,issuer),
 FOREIGN KEY(scope,id,issuer) REFERENCES checkout.routes(scope,id,issuer)
);
EXECUTE format('ALTER TABLE checkout.delivery_conflicts ADD CHECK(fingerprint ~ %L)', digest_pattern);
CREATE INDEX unmatched_conflict ON checkout.delivery_conflicts(scope,(signal->>'payment'));
CREATE TABLE checkout.document_access (
 position bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 scope uuid NOT NULL REFERENCES identity.member(scope), actor text NOT NULL,
 target uuid, format text NOT NULL CHECK(format IN ('pdf','record')),
 allowed boolean NOT NULL, recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 FOREIGN KEY(scope,target) REFERENCES checkout.orders(scope,id),
 CHECK (allowed = (target IS NOT NULL))
);
FOREACH t IN ARRAY ARRAY['delivery_conflicts','document_access'] LOOP
 EXECUTE format('ALTER TABLE checkout.%I ENABLE ROW LEVEL SECURITY',t);
 EXECUTE format('ALTER TABLE checkout.%I FORCE ROW LEVEL SECURITY',t);
 EXECUTE format('CREATE POLICY scoped ON checkout.%I USING (checkout.bound(scope))',t);
 EXECUTE format('GRANT INSERT ON checkout.%I TO p_account',t);
END LOOP;
GRANT SELECT ON checkout.delivery_conflicts TO p_account,p_receipts;
FOREACH t IN ARRAY ARRAY['settings','refusals','evidence','conflicts','merchants','methods',
 'routes','links','deliveries','delivery_conflicts','document_access'] LOOP
 EXECUTE format('CREATE TRIGGER keep_history BEFORE UPDATE OR DELETE OR TRUNCATE ON checkout.%I '
   'FOR EACH STATEMENT EXECUTE FUNCTION pilot.protect_history()',t);
END LOOP;
CREATE TRIGGER keep_orders BEFORE DELETE OR TRUNCATE ON checkout.orders
 FOR EACH STATEMENT EXECUTE FUNCTION pilot.protect_history();
CREATE TRIGGER keep_notices BEFORE DELETE OR TRUNCATE ON checkout.notices
 FOR EACH STATEMENT EXECUTE FUNCTION pilot.protect_history();

CREATE FUNCTION checkout.guard_order() RETURNS trigger LANGUAGE plpgsql
 SET search_path=pg_catalog,pg_temp AS $$
DECLARE
 state_key CONSTANT text := 'state';
 capture_key CONSTANT text := 'captured';
 dispute_flag CONSTANT text := 'disputed';
 transition_fields CONSTANT text[] := ARRAY[
   'claimed','observed','capture_serial','serial',state_key,dispute_flag,'deferred',capture_key
 ];
 payment_key CONSTANT text := 'payment';
 method_key CONSTANT text := 'method';
BEGIN
 IF TG_OP='INSERT' THEN
   IF NEW.member_revision IS NULL OR NEW.state<>'pending' OR NEW.claimed OR NEW.serial<>0
      OR NEW.disputed OR NEW.deferred OR NEW.observed IS NOT NULL THEN RAISE insufficient_privilege; END IF;
   RETURN NEW;
 END IF;
 IF NEW.serial < OLD.serial OR (OLD.claimed AND NOT NEW.claimed)
    OR (OLD.observed IS NOT NULL AND (NEW.observed IS DISTINCT FROM OLD.observed
      OR NEW.capture_serial IS DISTINCT FROM OLD.capture_serial))
    OR (OLD.disputed AND NEW IS DISTINCT FROM OLD)
    OR (OLD.state IN ('paid','declined','cancelled') AND
       (to_jsonb(OLD)-dispute_flag) <> (to_jsonb(NEW)-dispute_flag))
    OR (to_jsonb(OLD)-transition_fields)
       <> (to_jsonb(NEW)-transition_fields)
 THEN RAISE insufficient_privilege; END IF;
 IF NEW.state='paid' AND OLD.state<>'paid' THEN
   IF NOT OLD.claimed OR NEW.disputed OR NOT EXISTS (
     SELECT FROM checkout.evidence WHERE scope=NEW.scope AND id=NEW.id AND
       body @> jsonb_build_object(state_key,'paid',capture_key,NEW.captured,'intent',
          jsonb_build_object(payment_key,NEW.payment,'order',NEW.id,'total',NEW.quote->'total','scope',NEW.scope,
          'purpose',NEW.quote->'item',method_key,NEW.quote->method_key,'currency','USD'))
   ) OR (EXISTS(SELECT FROM checkout.merchants WHERE scope=NEW.scope) AND NOT EXISTS(
     SELECT FROM checkout.evidence e
     JOIN checkout.deliveries d USING(scope,event)
     JOIN checkout.links l ON l.scope=e.scope AND l.id=e.id AND l.issuer=d.issuer
       AND l.kind=payment_key AND l.reference=d.signal->>payment_key
     WHERE e.scope=NEW.scope AND e.id=NEW.id AND (d.id IS NULL OR d.id=NEW.id)
       AND d.signal->>'kind'='paid' AND e.body->>state_key='paid'
       AND (e.body->>capture_key)::bigint=NEW.captured
   )
   ) OR NOT EXISTS (
     SELECT FROM metering.journal WHERE scope=NEW.scope AND body::jsonb->>'id'='paid-'||NEW.id
       AND CASE WHEN NEW.quote#>>'{item,kind}'='subscription' THEN
        body::jsonb#>>'{input,type}'='term' AND body::jsonb#>'{input,plan}'=NEW.quote#>'{item,plan}'
        AND body::jsonb#>'{input,months}'=NEW.quote#>'{item,months}'
       ELSE body::jsonb#>>'{input,type}'='purchase' AND body::jsonb#>>'{input,origin}'='payment-'||NEW.payment
        AND (body::jsonb#>>'{input,amountUSD}')::numeric * 100=(NEW.quote->>'principal')::numeric END
   ) THEN RAISE insufficient_privilege; END IF;
 END IF;
 RETURN NEW;
END
$$;
CREATE TRIGGER order_transition BEFORE INSERT OR UPDATE ON checkout.orders
 FOR EACH ROW EXECUTE FUNCTION checkout.guard_order();
CREATE TRIGGER notice_transition BEFORE UPDATE ON checkout.notices FOR EACH ROW
 WHEN (OLD.delivered OR NOT NEW.delivered OR OLD.id<>NEW.id OR OLD.scope<>NEW.scope)
 EXECUTE FUNCTION pilot.protect_history();

CREATE FUNCTION checkout.require_route() RETURNS trigger LANGUAGE plpgsql
 SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 IF EXISTS (SELECT FROM checkout.merchants WHERE scope=NEW.scope) AND NOT EXISTS
    (SELECT FROM checkout.routes WHERE scope=NEW.scope AND id=NEW.id AND method=(NEW.quote->>'method')::uuid)
 THEN RAISE insufficient_privilege; END IF;
 RETURN NULL;
END
$$;
CREATE CONSTRAINT TRIGGER require_route AFTER INSERT ON checkout.orders
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION checkout.require_route();

-- Inactive membership permits only the internal evidence inbox, never a browser.
CREATE FUNCTION checkout.member_context(target uuid, sid text, inbox boolean) RETURNS jsonb
 LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE m identity.member%ROWTYPE; result jsonb;
BEGIN
 IF NOT checkout.bound(target) THEN RAISE insufficient_privilege; END IF;
 SELECT * INTO STRICT m FROM identity.member WHERE scope=target FOR UPDATE;
 IF m.active THEN result:=checkout.owner(target,sid);
 ELSIF inbox AND sid IS NULL AND pilot.authorized(target,'p_account') THEN
   result:=jsonb_build_object('language',m.language,'currency',m.currency,'chosen',m.chosen_currency,
     'revision',m.revision,'verify',true);
 ELSE RETURN NULL;
 END IF;
 RETURN result || jsonb_build_object('principal',m.principal,'active',m.active,'epoch',
   (SELECT coalesce(max(revision),0) FROM identity.history WHERE m.scope::text=identity.history.target
    AND (reason='recover' OR (reason='membership' AND NOT active))));
END
$$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA checkout FROM PUBLIC;
GRANT EXECUTE ON FUNCTION checkout.member_context(uuid,text,boolean) TO p_account,p_receipts;
END
$migration$;
