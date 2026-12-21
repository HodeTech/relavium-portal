-- The isolated custodian runs this before exposing a restored writer.
-- Keep membership, entitlement and binding history. Require fresh proofs.
DO $fence$
BEGIN
  SET LOCAL lock_timeout='2s';
  DELETE FROM identity.verification;
  -- Keep the delivery cooldown. Only verification rows can validate a code.
  IF to_regclass('identity."deviceCode"') IS NOT NULL THEN DELETE FROM identity."deviceCode"; END IF;
  DELETE FROM identity.session;
  IF to_regclass('workforce.session') IS NOT NULL THEN DELETE FROM workforce.session; END IF;
END
$fence$;
