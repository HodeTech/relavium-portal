DO $migration$
BEGIN
SET LOCAL lock_timeout='2s';
SET LOCAL search_path=pg_catalog,pg_temp;
ALTER TABLE checkout.orders ADD CONSTRAINT renewal_source CHECK (
  quote#>>'{cycle,kind}' IS DISTINCT FROM 'renewal' OR
  NULLIF(quote#>>'{cycle,source}','') IS NOT NULL);
CREATE UNIQUE INDEX renewal_once ON checkout.orders(scope,(quote#>>'{cycle,source}'))
 WHERE state='paid' AND quote#>>'{cycle,kind}'='renewal';
-- The private host provides the scope list. A restart only reclaims expired work.
CREATE TABLE checkout.ticks (
 scope uuid PRIMARY KEY REFERENCES identity.member(scope),
 lease uuid, due bigint NOT NULL CHECK(due>0), failures integer NOT NULL DEFAULT 0 CHECK(failures BETWEEN 0 AND 5)
);
ALTER TABLE checkout.ticks ENABLE ROW LEVEL SECURITY;
ALTER TABLE checkout.ticks FORCE ROW LEVEL SECURITY;
CREATE POLICY scoped ON checkout.ticks USING(checkout.bound(scope));
GRANT SELECT, INSERT, UPDATE ON checkout.ticks TO p_account;
CREATE INDEX lifecycle_attempts ON checkout.orders(scope,(quote#>>'{cycle,source}'),sequence DESC)
 WHERE quote ? 'cycle';

-- Both writers already hold the personal member lock. Retain the quoted
-- included allowance from confirmation until a definitive outcome.
CREATE FUNCTION checkout.protect_transfer() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
 SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 IF EXISTS(SELECT FROM checkout.orders WHERE scope=NEW.scope AND state IN ('pending','review')
     AND (claimed OR state='review' OR (quote->>'expires')::bigint > (NEW.body::jsonb->>'at')::bigint)
     AND quote#>>'{cycle,kind}'='change' AND quote->>'term'=NEW.result::jsonb->>'term'
     AND NEW.result::jsonb->'parts'='[]'::jsonb) THEN
   RAISE object_not_in_prerequisite_state USING MESSAGE='Plan change pending';
 END IF;
 RETURN NEW;
END
$$;
REVOKE ALL ON FUNCTION checkout.protect_transfer() FROM PUBLIC;
CREATE TRIGGER protect_transfer BEFORE INSERT ON metering.journal FOR EACH ROW
 WHEN (NEW.body::jsonb#>>'{input,type}'='reserve') EXECUTE FUNCTION checkout.protect_transfer();
END
$migration$;
