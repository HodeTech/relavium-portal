-- The isolated custodian runs this before exposing a restored writer.
-- Keep membership, entitlement and binding history. Require fresh proofs.
DO $fence$
BEGIN
  SET LOCAL lock_timeout='2s';
  LOCK TABLE identity.member, identity.session, identity.verification,
    identity."deviceCode", identity.connection, identity.notice, workforce.session IN ACCESS EXCLUSIVE MODE;
  -- These stores contain only transient proofs. Never cascade into the retained history.
  TRUNCATE TABLE identity.verification RESTRICT;
  TRUNCATE TABLE identity."deviceCode" RESTRICT;
  TRUNCATE TABLE workforce.session RESTRICT;

  -- Delete each principal's sessions so ON DELETE SET NULL retires the device
  -- and queues its disconnect notice. A broken binding must block reopening.
  DELETE FROM identity.session WHERE "userId" IN (SELECT id FROM identity.principal);
  IF EXISTS (SELECT FROM identity.session) OR EXISTS (SELECT FROM identity.verification)
     OR EXISTS (SELECT FROM workforce.session) OR EXISTS (SELECT FROM identity."deviceCode")
     OR EXISTS (SELECT FROM identity.connection WHERE session_id IS NOT NULL) THEN
    RAISE EXCEPTION 'Unresolved session after restore';
  END IF;
END
$fence$;
