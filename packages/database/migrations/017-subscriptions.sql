DO $migration$
BEGIN
SET LOCAL lock_timeout='2s';
SET LOCAL search_path=pg_catalog,pg_temp;
CREATE UNIQUE INDEX renewal_once ON checkout.orders(scope,(quote#>>'{cycle,source}'))
 WHERE state='paid' AND quote#>>'{cycle,kind}'='renewal';
CREATE INDEX lifecycle_attempts ON checkout.orders(scope,(quote#>>'{cycle,source}'),sequence DESC)
 WHERE quote ? 'cycle';

-- Both writers already hold the personal member lock. Retain the quoted
-- included allowance from confirmation until a definitive outcome.
CREATE FUNCTION checkout.protect_transfer() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
 SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 IF EXISTS(SELECT FROM checkout.orders WHERE scope=NEW.scope AND state IN ('pending','review')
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
