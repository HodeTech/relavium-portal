-- Cluster roles belong to one disposable writer. Keep each file atomic even under autocommit.
DO $migration$
DECLARE
  public_schema CONSTANT text := 'public';
  catalog_schema CONSTANT regnamespace := 'pg_catalog'::regnamespace;
  custodian CONSTANT name := 'pilot';
  account_role CONSTANT name := 'p_account';
  receipts_role CONSTANT name := 'p_receipts';
  worker_role CONSTANT name := 'p_worker';
  gateway_role CONSTANT name := 'p_gateway';
  correction_role CONSTANT name := 'p_correct';
  audit_role CONSTANT name := 'p_audit';
  account_identity CONSTANT name[] := ARRAY['owners','devices'];
  purchase_documents CONSTANT name[] := ARRAY['purchases','invoices'];
  receipt_writes CONSTANT name[] := purchase_documents || ARRAY['receipts','outbox']::name[];
  immutable_history CONSTANT name[] := receipt_writes || ARRAY['access_history','delivered','postings']::name[];
  relation_name name;
BEGIN
SET LOCAL lock_timeout = '2s';
SET LOCAL search_path = pg_catalog,pg_temp;
-- The pinned initdb creates pilot and predefined pg_* roles. User OIDs start at 16384.
IF EXISTS (SELECT FROM pg_roles WHERE rolname <> custodian
           AND (rolname !~ '^pg_' OR oid >= 16384 OR rolcanlogin OR rolsuper OR rolbypassrls))
   OR EXISTS (SELECT FROM pg_database WHERE datname NOT IN ('template0','template1','postgres'))
   OR current_database() <> 'postgres' OR current_user <> custodian
   OR EXISTS (SELECT FROM pg_namespace WHERE nspname NOT IN (public_schema,'information_schema') AND nspname !~ '^pg_')
   OR EXISTS (SELECT FROM pg_depend WHERE refclassid='pg_namespace'::regclass
              AND refobjid=public_schema::regnamespace)
   OR EXISTS (SELECT FROM pg_extension WHERE extname <> 'plpgsql' OR extnamespace <> catalog_schema)
   OR EXISTS (SELECT FROM pg_proc WHERE pronamespace=catalog_schema AND oid >= 16384)
   OR EXISTS (SELECT FROM pg_class WHERE relnamespace=catalog_schema AND oid >= 16384)
   OR EXISTS (SELECT FROM pg_type WHERE typnamespace=catalog_schema AND oid >= 16384)
  THEN RAISE object_not_in_prerequisite_state USING MESSAGE='fresh disposable cluster required'; END IF;
CREATE ROLE p_account NOLOGIN;
CREATE ROLE p_receipts NOLOGIN;
CREATE ROLE p_worker NOLOGIN;
CREATE ROLE p_gateway NOLOGIN;
CREATE ROLE p_correct NOLOGIN;
CREATE ROLE p_effect NOLOGIN;
CREATE ROLE p_audit NOLOGIN;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
CREATE SCHEMA pilot;
REVOKE ALL ON SCHEMA pilot FROM PUBLIC;
GRANT USAGE ON SCHEMA pilot TO p_account,p_receipts,p_worker,p_gateway,p_correct,p_effect,p_audit;
SET LOCAL search_path = pilot,pg_catalog,pg_temp;
DO $$ BEGIN EXECUTE format('REVOKE TEMPORARY ON DATABASE %I FROM PUBLIC',current_database()); END $$;

CREATE DOMAIN opaque AS text CHECK (VALUE ~ '^[a-z][a-z0-9-]{0,63}$');
CREATE TABLE owners (
  scope uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant uuid NOT NULL,
  account uuid NOT NULL,
  billing_owner uuid NOT NULL,
  owner_ref opaque NOT NULL UNIQUE,
  UNIQUE (tenant,billing_owner), UNIQUE (tenant,account)
);
CREATE TABLE devices (
  scope uuid REFERENCES owners NOT NULL,
  device uuid DEFAULT gen_random_uuid(),
  active boolean NOT NULL DEFAULT true,
  PRIMARY KEY (scope,device)
);
-- Use the same allowlist for the binding constraint and the extra-membership check.
EXECUTE format('CREATE FUNCTION pilot.service_roles() RETURNS name[] LANGUAGE sql IMMUTABLE RETURN %L::name[]',
               ARRAY[account_role,receipts_role,worker_role,gateway_role,correction_role,audit_role]);
CREATE TABLE authority (
  grant_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  principal name UNIQUE NOT NULL,
  scope uuid NOT NULL REFERENCES owners,
  purpose name NOT NULL CHECK (purpose = ANY(pilot.service_roles())),
  active boolean NOT NULL DEFAULT true
);
-- The login binding is provisioned only by the fixture owner.
REVOKE ALL ON authority FROM PUBLIC;
GRANT SELECT ON authority TO p_effect;
GRANT UPDATE(active) ON authority TO p_effect;
ALTER TABLE authority ENABLE ROW LEVEL SECURITY;
ALTER TABLE authority FORCE ROW LEVEL SECURITY;
-- A definer can lock its caller's binding but cannot change it. Never grant p_effect to logins.
CREATE POLICY binding ON authority TO p_effect USING
  (principal=session_user AND NOT pg_has_role(session_user,'p_effect','member')) WITH CHECK (false);

-- Custodian-only history. The fixture permits exactly one change to a binding: its active flag.
CREATE TABLE access_history (
  revision bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  scope uuid NOT NULL REFERENCES owners,
  binding text NOT NULL CHECK (binding IN ('authority','devices')),
  target uuid NOT NULL,
  prior_active boolean,
  active boolean NOT NULL,
  reason text NOT NULL CHECK (reason IN ('provisioning','revocation-check','restore-after-check')),
  actor name NOT NULL DEFAULT session_user,
  changed_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE FUNCTION record_access() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog,pilot,pg_temp AS $$
DECLARE target_id uuid;
BEGIN
  IF TG_OP='UPDATE' THEN
    IF (to_jsonb(NEW)-'active') <> (to_jsonb(OLD)-'active') THEN
      RAISE EXCEPTION 'immutable binding' USING ERRCODE='55000';
    END IF;
    IF NEW.active=OLD.active THEN RETURN NEW; END IF;
  END IF;
  IF TG_TABLE_NAME='authority' THEN target_id:=NEW.grant_id; ELSE target_id:=NEW.device; END IF;
  INSERT INTO pilot.access_history(scope,binding,target,prior_active,active,reason)
    VALUES(NEW.scope,TG_TABLE_NAME,target_id,OLD.active,NEW.active,
      CASE WHEN TG_OP='INSERT' THEN 'provisioning' WHEN NEW.active THEN 'restore-after-check' ELSE 'revocation-check' END);
  RETURN NEW;
END
$$;
CREATE TRIGGER audit_binding AFTER INSERT OR UPDATE ON authority FOR EACH ROW EXECUTE FUNCTION record_access();
CREATE TRIGGER audit_binding AFTER INSERT OR UPDATE ON devices FOR EACH ROW EXECUTE FUNCTION record_access();

CREATE FUNCTION authorized(target uuid, expected name) RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog,pilot,pg_temp AS $$
BEGIN
  IF current_setting('transaction_isolation') <> 'read committed' THEN RAISE insufficient_privilege; END IF;
  RETURN EXISTS (SELECT FROM pilot.authority a
    WHERE principal=session_user AND active AND scope=target AND a.purpose=expected
      AND pg_has_role(session_user,expected,'usage')
      AND NOT EXISTS (
        SELECT FROM unnest(pilot.service_roles() || ARRAY['p_effect'::name]) AS role_name
        WHERE role_name<>expected AND pg_has_role(session_user,role_name,'member')));
END
$$;
CREATE FUNCTION require_scope(service name) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog,pilot,pg_temp AS $$
DECLARE target uuid;
BEGIN
  IF current_setting('transaction_isolation') <> 'read committed' THEN RAISE insufficient_privilege; END IF;
  SELECT scope INTO target FROM pilot.authority a
    WHERE principal=session_user AND active AND a.purpose=service
      AND pilot.authorized(a.scope,service) FOR SHARE;
  IF target IS NULL THEN RAISE insufficient_privilege; END IF;
  RETURN target;
END
$$;

CREATE TABLE purchases (
  scope uuid REFERENCES owners NOT NULL,
  purchase uuid DEFAULT gen_random_uuid(),
  external_id opaque NOT NULL,
  order_id opaque NOT NULL, UNIQUE(scope,order_id),
  operation opaque NOT NULL,
  micro_usd bigint NOT NULL CHECK (micro_usd BETWEEN 1 AND 999999999999999999),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY(scope,purchase), UNIQUE(scope,external_id), UNIQUE(scope,operation)
);
CREATE TABLE receipts (
  scope uuid NOT NULL,
  event_id opaque NOT NULL,
  purchase uuid NOT NULL,
  occurred_at timestamptz NOT NULL,
  received_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY(scope,event_id), FOREIGN KEY(scope,purchase) REFERENCES purchases
);
CREATE TABLE invoices (
  scope uuid NOT NULL,
  invoice uuid DEFAULT gen_random_uuid(),
  purchase uuid NOT NULL,
  PRIMARY KEY(scope,invoice), UNIQUE(scope,purchase),
  FOREIGN KEY(scope,purchase) REFERENCES purchases
);
CREATE TABLE outbox (
  scope uuid NOT NULL,
  event uuid DEFAULT gen_random_uuid(),
  purchase uuid NOT NULL,
  revision int NOT NULL DEFAULT 1 CHECK(revision=1),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY(scope,event), UNIQUE(scope,purchase),
  FOREIGN KEY(scope,purchase) REFERENCES purchases
);
CREATE TABLE delivered (
  scope uuid NOT NULL,
  event uuid NOT NULL,
  delivered_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY(scope,event), FOREIGN KEY(scope,event) REFERENCES outbox
);
CREATE TABLE postings (
  scope uuid NOT NULL,
  posting uuid DEFAULT gen_random_uuid(),
  purchase uuid NOT NULL,
  purpose text NOT NULL,
  operation opaque NOT NULL,
  device uuid,
  attempt opaque,
  rate opaque,
  original uuid,
  original_micro_usd bigint,
  micro_usd bigint NOT NULL CHECK (micro_usd<>0),
  actor name NOT NULL DEFAULT session_user,
  reason text NOT NULL, -- the purpose-specific constraint below fixes the allowed reasons
  posted_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY(scope,posting), UNIQUE(scope,purchase,posting,micro_usd),
  FOREIGN KEY(scope,purchase) REFERENCES purchases,
  -- Only usage is negative. Bind the signed evidence to the exact debit in the same lot.
  FOREIGN KEY(scope,purchase,original,original_micro_usd) REFERENCES postings(scope,purchase,posting,micro_usd),
  UNIQUE NULLS NOT DISTINCT(scope,purpose,operation,attempt),
  UNIQUE(scope,original),
  FOREIGN KEY(scope,device) REFERENCES devices,
  CHECK (CASE purpose
    WHEN 'fund' THEN reason='confirmed' AND micro_usd>0 AND device IS NULL AND attempt IS NULL
      AND original IS NULL AND original_micro_usd IS NULL AND rate IS NULL
    WHEN 'usage' THEN reason='measured' AND micro_usd<0 AND device IS NOT NULL AND attempt IS NOT NULL
      AND original IS NULL AND original_micro_usd IS NULL AND rate IS NOT NULL
    WHEN 'correction' THEN reason IN ('duplicate-meter','wrong-rate') AND micro_usd>0
      AND device IS NULL AND attempt IS NULL AND original IS NOT NULL AND rate IS NULL
      AND original_micro_usd IS NOT NULL AND original_micro_usd <= -micro_usd
    ELSE false END)
);
CREATE UNIQUE INDEX single_funding ON postings(scope,purchase) WHERE purpose='fund';
CREATE UNIQUE INDEX single_attempt ON postings(scope,attempt) WHERE purpose='usage';
CREATE INDEX by_purchase ON postings(scope,purchase);
FOREACH relation_name IN ARRAY account_identity || immutable_history LOOP
  EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',relation_name);
  EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY',relation_name);
END LOOP;
-- Direct readers and effect functions have separate policies. Check the login's
-- purpose even inside a definer. Grant writing only to the effects that need it.
FOREACH relation_name IN ARRAY account_identity || purchase_documents || 'postings'::name LOOP
  EXECUTE format('CREATE POLICY account ON %I FOR SELECT TO %I USING (authorized(scope,%L))',
                 relation_name,account_role,account_role);
END LOOP;
FOREACH relation_name IN ARRAY ARRAY['outbox','delivered'] LOOP
  EXECUTE format('CREATE POLICY worker ON %I FOR SELECT TO %I USING (authorized(scope,%L))',
                 relation_name,worker_role,worker_role);
END LOOP;

EXECUTE format('CREATE POLICY receipt ON owners FOR SELECT TO p_effect USING (authorized(scope,%L))',receipts_role);
FOREACH relation_name IN ARRAY receipt_writes LOOP
  EXECUTE format('CREATE POLICY receipt ON %I TO p_effect USING (authorized(scope,%L))',relation_name,receipts_role);
END LOOP;
EXECUTE format('CREATE POLICY worker_effect ON purchases FOR SELECT TO p_effect USING (authorized(scope,%L))',worker_role);
EXECUTE format('CREATE POLICY worker_effect ON outbox FOR SELECT TO p_effect USING (authorized(scope,%L))',worker_role);
EXECUTE format('CREATE POLICY worker_effect ON delivered TO p_effect USING (authorized(scope,%L))',worker_role);
EXECUTE format('CREATE POLICY device_lock ON devices TO p_effect USING (authorized(scope,%L)) WITH CHECK (false)',gateway_role);
EXECUTE format('CREATE POLICY usage ON postings TO p_effect USING (authorized(scope,%1$L)) ' ||
               'WITH CHECK (purpose=''usage'' AND authorized(scope,%1$L))',gateway_role);
EXECUTE format('CREATE POLICY correction ON postings TO p_effect USING (authorized(scope,%1$L)) ' ||
               'WITH CHECK (purpose=''correction'' AND authorized(scope,%1$L))',correction_role);
EXECUTE format('CREATE POLICY funding ON postings FOR INSERT TO p_effect ' ||
               'WITH CHECK (purpose=''fund'' AND authorized(scope,%L))',worker_role);

CREATE FUNCTION protect_history() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog,pilot,pg_temp AS $$
BEGIN
  RAISE EXCEPTION 'append-only history' USING ERRCODE='55000';
END
$$;
FOREACH relation_name IN ARRAY immutable_history LOOP
  EXECUTE format('CREATE TRIGGER append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON %I '
                 'FOR EACH STATEMENT EXECUTE FUNCTION protect_history()',relation_name);
END LOOP;
CREATE TRIGGER keep_binding BEFORE DELETE OR TRUNCATE ON authority FOR EACH STATEMENT EXECUTE FUNCTION protect_history();
CREATE TRIGGER keep_binding BEFORE DELETE OR TRUNCATE ON devices FOR EACH STATEMENT EXECUTE FUNCTION protect_history();
GRANT SELECT ON devices,owners,purchases,receipts,invoices,outbox,delivered,postings TO p_effect;
GRANT INSERT ON purchases,receipts,invoices,outbox,delivered,postings TO p_effect;
GRANT UPDATE(active) ON devices TO p_effect;
GRANT SELECT ON owners,devices,invoices,purchases TO p_account;
GRANT SELECT (scope,posting,purchase,purpose,operation,attempt,original,micro_usd,posted_at) ON postings TO p_account;
GRANT SELECT ON outbox,delivered TO p_worker;

-- Every effect gives the same bounded response for a changed retry.
CREATE FUNCTION reject_conflict() RETURNS void LANGUAGE plpgsql SET search_path = pg_catalog,pilot,pg_temp AS $$
BEGIN
  RAISE EXCEPTION 'conflict';
END
$$;

-- One intent per payment. Repeated provider event IDs and repeated economic outcomes are separate checks.
CREATE FUNCTION receive(expected_owner opaque,order_ref opaque,ev opaque,external_ref opaque,op opaque,amount bigint,occurred timestamptz) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog,pilot,pg_temp AS $$
DECLARE s uuid:=pilot.require_scope('p_receipts'); p uuid;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pilot.owners WHERE scope=s AND owner_ref=expected_owner)
    THEN RAISE insufficient_privilege; END IF;
  INSERT INTO pilot.purchases(scope,external_id,order_id,operation,micro_usd) VALUES(s,external_ref,order_ref,op,amount)
    ON CONFLICT DO NOTHING RETURNING purchase INTO p;
  IF p IS NULL THEN
    SELECT purchase INTO p FROM pilot.purchases
      WHERE scope=s AND external_id=external_ref AND order_id=order_ref AND operation=op AND micro_usd=amount;
    IF NOT FOUND THEN PERFORM pilot.reject_conflict(); END IF;
  ELSE
    INSERT INTO pilot.invoices(scope,purchase) VALUES(s,p);
    INSERT INTO pilot.outbox(scope,purchase) VALUES(s,p);
  END IF;
  INSERT INTO pilot.receipts(scope,event_id,purchase,occurred_at) VALUES(s,ev,p,occurred) ON CONFLICT DO NOTHING;
  IF NOT EXISTS (SELECT 1 FROM pilot.receipts WHERE scope=s AND event_id=ev AND purchase=p AND occurred_at=occurred)
    THEN PERFORM pilot.reject_conflict(); END IF;
  RETURN p;
END
$$;

CREATE FUNCTION deliver(id uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog,pilot,pg_temp AS $$
DECLARE s uuid:=pilot.require_scope('p_worker'); p pilot.purchases%ROWTYPE;
BEGIN
  SELECT a.* INTO STRICT p FROM pilot.outbox o JOIN pilot.purchases a USING(scope,purchase)
    WHERE o.scope=s AND o.event=id AND o.revision=1;
  INSERT INTO pilot.delivered(scope,event) VALUES(s,id) ON CONFLICT DO NOTHING;
  IF NOT FOUND THEN RETURN false; END IF;
  INSERT INTO pilot.postings(scope,purchase,purpose,operation,micro_usd,reason)
    VALUES(s,p.purchase,'fund',p.operation,p.micro_usd,'confirmed');
  RETURN true;
END
$$;

-- A finalized synthetic measurement, never an admission mechanism.
CREATE FUNCTION consume(device_id uuid, lot uuid, op opaque, physical opaque, price opaque, amount bigint) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog,pilot,pg_temp AS $$
DECLARE s uuid:=pilot.require_scope('p_gateway'); prior pilot.postings%ROWTYPE; result uuid;
BEGIN
  PERFORM 1 FROM pilot.devices WHERE scope=s AND device=device_id AND active FOR SHARE;
  IF NOT FOUND THEN RAISE insufficient_privilege; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(s::text,0));
  SELECT * INTO prior FROM pilot.postings WHERE scope=s AND purpose='usage' AND attempt=physical;
  IF FOUND THEN
    IF ROW(prior.operation,prior.device,prior.purchase,prior.rate,prior.micro_usd) IS DISTINCT FROM ROW(op,device_id,lot,price,-amount)
      THEN PERFORM pilot.reject_conflict(); END IF;
    RETURN prior.posting;
  END IF;
  IF amount IS NULL OR amount<=0 OR
    (SELECT coalesce(sum(micro_usd),0) FROM pilot.postings WHERE scope=s AND purchase=lot)<amount
    THEN RAISE EXCEPTION 'unavailable'; END IF;
  INSERT INTO pilot.postings(scope,purchase,purpose,operation,device,attempt,rate,micro_usd,reason)
    VALUES(s,lot,'usage',op,device_id,physical,price,-amount,'measured') RETURNING posting INTO result;
  RETURN result;
END
$$;

CREATE FUNCTION correct(target uuid,op opaque,amount bigint,why text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog,pilot,pg_temp AS $$
DECLARE s uuid:=pilot.require_scope('p_correct'); result uuid; lot uuid; debit bigint;
BEGIN
  SELECT purchase,micro_usd INTO STRICT lot,debit FROM pilot.postings
    WHERE scope=s AND posting=target AND purpose='usage'
    AND amount>0 AND micro_usd <= -amount AND why IN ('duplicate-meter','wrong-rate');
  INSERT INTO pilot.postings(scope,purchase,purpose,operation,original,original_micro_usd,micro_usd,reason)
    VALUES(s,lot,'correction',op,target,debit,amount,why)
    ON CONFLICT DO NOTHING RETURNING posting INTO result;
  IF NOT FOUND THEN
    SELECT posting INTO result FROM pilot.postings WHERE scope=s AND original=target AND operation=op
      AND micro_usd=amount AND reason=why;
    IF NOT FOUND THEN PERFORM pilot.reject_conflict(); END IF;
  END IF;
  RETURN result;
END
$$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA pilot FROM PUBLIC;
GRANT CREATE ON SCHEMA pilot TO p_effect;
DO $$
DECLARE fn regprocedure;
BEGIN
  FOR fn IN SELECT oid::regprocedure FROM pg_proc WHERE pronamespace='pilot'::regnamespace LOOP
    EXECUTE format('ALTER FUNCTION %s OWNER TO p_effect',fn);
  END LOOP;
END
$$;
REVOKE CREATE ON SCHEMA pilot FROM p_effect;
GRANT EXECUTE ON FUNCTION authorized TO p_account,p_worker;
GRANT EXECUTE ON FUNCTION receive TO p_receipts;
GRANT EXECUTE ON FUNCTION deliver TO p_worker;
GRANT EXECUTE ON FUNCTION consume TO p_gateway;
GRANT EXECUTE ON FUNCTION correct TO p_correct;
END
$migration$;
