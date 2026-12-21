-- The isolated custodian runs this before exposing a restored writer.
-- Keep membership, entitlement and binding history. Require fresh proofs.
DO $fence$
BEGIN
  SET LOCAL lock_timeout='2s';
  -- These stores contain only transient proofs. Never cascade into the retained history.
  TRUNCATE TABLE identity.verification RESTRICT;
  IF to_regclass('identity."deviceCode"') IS NOT NULL THEN
    TRUNCATE TABLE identity."deviceCode" RESTRICT;
  END IF;
  IF to_regclass('workforce.session') IS NOT NULL THEN
    TRUNCATE TABLE workforce.session RESTRICT;
  END IF;

  -- Delete each principal's sessions so ON DELETE SET NULL retires the device
  -- and queues its disconnect notice. A broken binding must block reopening.
  DELETE FROM identity.session WHERE "userId" IN (SELECT id FROM identity.principal);
  IF EXISTS (SELECT FROM identity.session) THEN
    RAISE EXCEPTION 'Unresolved session after restore';
  END IF;
END
$fence$;
