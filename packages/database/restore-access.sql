-- The isolated custodian runs this before exposing a restored writer.
-- Keep membership, entitlement and binding history. Require fresh proofs.
DO $fence$
BEGIN
  SET LOCAL lock_timeout='2s';
  DELETE FROM identity.verification;
  -- Keep the delivery cooldown. Only verification rows can validate a code.
  DELETE FROM identity.session;
END
$fence$;
