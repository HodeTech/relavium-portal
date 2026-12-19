-- Run in an empty, disposable pilot database as the migration owner.
SET LOCAL lock_timeout = '2s';
CREATE ROLE p_account NOLOGIN;
CREATE ROLE p_receipts NOLOGIN;
CREATE ROLE p_worker NOLOGIN;
CREATE ROLE p_gateway NOLOGIN;
CREATE ROLE p_correct NOLOGIN;
CREATE ROLE p_effect NOLOGIN;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
CREATE SCHEMA pilot;
REVOKE ALL ON SCHEMA pilot FROM PUBLIC;
GRANT USAGE ON SCHEMA pilot TO p_account,p_receipts,p_worker,p_gateway,p_correct,p_effect;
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
CREATE TABLE authority (
  grant_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  principal name UNIQUE NOT NULL,
  scope uuid NOT NULL REFERENCES owners,
  purpose name NOT NULL,
  active boolean NOT NULL DEFAULT true
);
-- The login binding is provisioned only by the fixture owner.
REVOKE ALL ON authority FROM PUBLIC;
GRANT SELECT ON authority TO p_effect;
GRANT UPDATE(active) ON authority TO p_effect;
CREATE FUNCTION authorized(target uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog,pilot,pg_temp AS $$
  SELECT current_setting('transaction_isolation')='read committed'
    AND EXISTS (SELECT 1 FROM pilot.authority a
    WHERE principal=session_user AND active AND scope=target
      AND pg_has_role(session_user,a.purpose,'member'))
$$;
CREATE FUNCTION require_scope(service name) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog,pilot,pg_temp AS $$
DECLARE target uuid;
BEGIN
  IF current_setting('transaction_isolation') <> 'read committed' THEN RAISE insufficient_privilege; END IF;
  SELECT scope INTO target FROM pilot.authority a
    WHERE principal=session_user AND active AND a.purpose=service
      AND pg_has_role(session_user,service,'member') FOR SHARE;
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
  purpose text NOT NULL CHECK(purpose IN ('fund','usage','correction')),
  operation opaque NOT NULL,
  device uuid,
  attempt opaque,
  rate opaque,
  original uuid,
  micro_usd bigint NOT NULL CHECK (micro_usd<>0),
  actor name NOT NULL DEFAULT session_user,
  reason text NOT NULL CHECK(reason IN ('confirmed','measured','duplicate-meter','wrong-rate')),
  posted_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY(scope,posting), UNIQUE(scope,purchase,posting),
  FOREIGN KEY(scope,purchase) REFERENCES purchases,
  FOREIGN KEY(scope,purchase,original) REFERENCES postings(scope,purchase,posting),
  UNIQUE NULLS NOT DISTINCT(scope,purpose,operation,attempt),
  UNIQUE(scope,original),
  FOREIGN KEY(scope,device) REFERENCES devices,
  CHECK ((purpose='usage')=(device IS NOT NULL)),
  CHECK ((purpose='fund' AND micro_usd>0 AND attempt IS NULL AND original IS NULL AND rate IS NULL)
      OR (purpose='usage' AND micro_usd<0 AND attempt IS NOT NULL AND original IS NULL AND rate IS NOT NULL)
      OR (purpose='correction' AND micro_usd>0 AND attempt IS NULL AND original IS NOT NULL AND rate IS NULL))
);
CREATE UNIQUE INDEX single_funding ON postings(scope,purchase) WHERE purpose='fund';
CREATE INDEX by_purchase ON postings(scope,purchase);
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['owners','devices','purchases','receipts','invoices','outbox','delivered','postings'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY',t);
    EXECUTE format('CREATE POLICY owned ON %I USING (authorized(scope)) WITH CHECK (authorized(scope))',t);
  END LOOP;
END
$$;
GRANT SELECT ON devices,owners,purchases,receipts,invoices,outbox,delivered,postings TO p_effect;
GRANT INSERT ON purchases,receipts,invoices,outbox,delivered,postings TO p_effect;
GRANT UPDATE(active) ON devices TO p_effect;
GRANT SELECT ON owners,devices,invoices,purchases TO p_account;
GRANT SELECT (scope,posting,purchase,purpose,operation,attempt,original,micro_usd,posted_at) ON postings TO p_account;
GRANT SELECT ON outbox,delivered TO p_worker;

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
    SELECT purchase INTO STRICT p FROM pilot.purchases
      WHERE scope=s AND external_id=external_ref AND order_id=order_ref AND operation=op AND micro_usd=amount;
  ELSE
    INSERT INTO pilot.invoices(scope,purchase) VALUES(s,p);
    INSERT INTO pilot.outbox(scope,purchase) VALUES(s,p);
  END IF;
  INSERT INTO pilot.receipts(scope,event_id,purchase,occurred_at) VALUES(s,ev,p,occurred) ON CONFLICT DO NOTHING;
  IF NOT EXISTS (SELECT 1 FROM pilot.receipts WHERE scope=s AND event_id=ev AND purchase=p AND occurred_at=occurred)
    THEN RAISE EXCEPTION 'conflict'; END IF;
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
  SELECT * INTO prior FROM pilot.postings WHERE scope=s AND purpose='usage' AND operation=op AND attempt=physical;
  IF FOUND THEN
    IF ROW(prior.device,prior.purchase,prior.rate,prior.micro_usd) IS DISTINCT FROM ROW(device_id,lot,price,-amount)
      THEN RAISE EXCEPTION 'conflict'; END IF;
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
DECLARE s uuid:=pilot.require_scope('p_correct'); result uuid; lot uuid;
BEGIN
  SELECT purchase INTO STRICT lot FROM pilot.postings WHERE scope=s AND posting=target AND purpose='usage'
    AND amount BETWEEN 1 AND -micro_usd AND why IN ('duplicate-meter','wrong-rate');
  INSERT INTO pilot.postings(scope,purchase,purpose,operation,original,micro_usd,reason)
    VALUES(s,lot,'correction',op,target,amount,why)
    ON CONFLICT(scope,original) DO NOTHING RETURNING posting INTO result;
  IF NOT FOUND THEN
    SELECT posting INTO STRICT result FROM pilot.postings WHERE scope=s AND original=target AND operation=op
      AND micro_usd=amount AND reason=why;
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
