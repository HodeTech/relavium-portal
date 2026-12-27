-- The isolated custodian runs this before exposing a restored writer.
-- Keep membership, entitlement and binding history. Require fresh proofs.
DO $fence$
DECLARE restored_family text;
BEGIN
  SET LOCAL lock_timeout='2s';
  LOCK TABLE identity.member, identity.session, identity.verification,
    identity."deviceCode", identity.connection, identity.notice, workforce.session IN ACCESS EXCLUSIVE MODE;
  -- Reconcile a new feed generation before resuming. Never resurrect an old proof.
  FOR restored_family IN SELECT family FROM mail.stream FOR UPDATE LOOP
    UPDATE mail.stream SET phase='scan',generation=generation+1,version=version+1,
      cursor_token=NULL,retry=0,last_page=NULL,fault='restore'
      WHERE family=restored_family;
    UPDATE mail.job SET lease=NULL,until_ms=0,scan=(message IS NOT NULL OR attempts>0),current_view=NULL,
      stop=(stop OR family='identity'),sealed=CASE WHEN family='identity' THEN NULL ELSE sealed END
      WHERE family=restored_family;
  END LOOP;
  UPDATE identity.challenge SET invalidated=true WHERE NOT invalidated;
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
