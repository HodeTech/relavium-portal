-- The isolated custodian runs this before exposing a restored writer.
-- Keep membership, entitlement and binding history. Require fresh proofs.
DO $fence$
DECLARE
  restored_family text;
  campaign_schema CONSTANT text := 'campaigns';
  mailbox_name CONSTANT text := 'helpdesk.mailbox';
  proof_family CONSTANT text := 'identity';
BEGIN
  SET LOCAL lock_timeout='2s';
  -- The custodian must see every row, including all FORCE RLS families.
  SET LOCAL row_security=off;
  IF to_regnamespace(campaign_schema) IS NOT NULL THEN
    IF (SELECT count(*)<>1 OR NOT bool_and(pg_catalog.oidvectortypes(p.proargtypes)='text, text, uuid[]'
         AND p.prorettype='jsonb'::regtype
         AND obj_description(p.oid,'pg_proc') IS NOT DISTINCT FROM 'Campaign report with statement time and successor claims')
       FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
       WHERE n.nspname=campaign_schema AND p.proname='report') OR
       NOT EXISTS (SELECT FROM pg_trigger WHERE tgrelid='campaigns.revision'::regclass
         AND tgname='limit_revision' AND tgenabled IN ('O','A')) OR
       NOT EXISTS (SELECT FROM pg_constraint WHERE conrelid='campaigns.revision'::regclass
         AND conname='valid_terms' AND convalidated) THEN
      RAISE EXCEPTION 'Incomplete campaign schema';
    END IF;
  END IF;
  IF (to_regclass(mailbox_name) IS NULL) <> (to_regrole('p_support') IS NULL) THEN
    RAISE EXCEPTION 'Missing support authority after restore';
  END IF;
  LOCK TABLE identity.challenge, identity.member, identity.session, identity.verification,
    identity."deviceCode", identity.connection, identity.notice, workforce.session IN ACCESS EXCLUSIVE MODE;
  IF to_regnamespace(campaign_schema) IS NOT NULL THEN
    -- Checkout locks membership before writing a hold. Fail fast if a desk
    -- reader still owns a conflicting campaign lock after the writer drain.
    LOCK TABLE campaigns.revision,campaigns.decision,campaigns.expense,campaigns.redemption,
      campaigns.consent,campaigns.capture IN ACCESS EXCLUSIVE MODE NOWAIT;
  END IF;
  IF to_regclass(mailbox_name) IS NOT NULL THEN
    -- A concurrent inbound reader may already hold the mailbox and need
    -- membership next. Abort the fence instead of waiting in reverse order.
    LOCK TABLE helpdesk.mailbox IN ACCESS EXCLUSIVE MODE NOWAIT;
  END IF;
  IF to_regnamespace('mail') IS NOT NULL THEN
    LOCK TABLE mail.stream, mail.job, mail.event, mail.review IN ACCESS EXCLUSIVE MODE;
    IF to_regclass('mail.review_completion') IS NOT NULL THEN
      LOCK TABLE mail.review_completion IN ACCESS EXCLUSIVE MODE;
      -- Retain pending reviews, durable acknowledgements and original evidence.
      -- No pre-restore HTTP request may commit under the replacement reader.
      UPDATE mail.stream SET reader=NULL,reader_until=0,recent_cursors='{}',evidence_reader=NULL,evidence_until=0,feed_lag_ms=NULL
        WHERE reader IS NOT NULL OR reader_until<>0 OR cardinality(recent_cursors)>0
           OR evidence_reader IS NOT NULL OR evidence_until<>0 OR feed_lag_ms IS NOT NULL;
      -- A new generation invalidates leases, not the producer's retry floors.
      UPDATE mail.job SET evidence_due=NULL,evidence_checks=0,evidence_failures=0,evidence_fault=NULL
        WHERE evidence_fault IS DISTINCT FROM 'retry';
    ELSIF EXISTS (SELECT FROM pg_attribute WHERE attrelid='mail.stream'::regclass
                  AND attname='reader' AND NOT attisdropped) THEN
      RAISE EXCEPTION 'Incomplete mail evidence history';
    END IF;
    IF (SELECT array_agg(family ORDER BY family) FROM mail.stream)
       IS DISTINCT FROM ARRAY['billing','device',proof_family] THEN
      RAISE EXCEPTION 'Incomplete mail streams';
    END IF;
  ELSIF EXISTS (SELECT FROM pg_attribute WHERE attrelid='identity.challenge'::regclass
                AND attname='ticket' AND NOT attisdropped) THEN
    RAISE EXCEPTION 'Incomplete mail schema';
  END IF;
  UPDATE identity.challenge SET invalidated=true WHERE NOT invalidated;
  -- These stores contain only transient proofs. Never cascade into the retained history.
  TRUNCATE TABLE identity.verification RESTRICT;
  TRUNCATE TABLE identity."deviceCode" RESTRICT;
  TRUNCATE TABLE workforce.session RESTRICT;

  -- Delete each principal's sessions so ON DELETE SET NULL retires the device
  -- and queues its disconnect notice. A broken binding must block reopening.
  DELETE FROM identity.session WHERE "userId" IN (SELECT id FROM identity.principal);
  -- Include disconnect jobs created by session retirement. Earlier backups have no outbox.
  IF to_regnamespace('mail') IS NOT NULL THEN
    -- Reconcile a new feed generation before resuming. Never resurrect an old proof.
    FOR restored_family IN SELECT family FROM mail.stream FOR UPDATE LOOP
      UPDATE mail.stream SET enabled=false,failures=0,phase='scan',generation=generation+1,version=version+1,
        cursor_token=NULL,retry=CASE WHEN fault IN ('retry','restore') THEN retry ELSE 0 END,last_page=NULL,fault='restore'
        WHERE family=restored_family;
      UPDATE mail.job SET lease=NULL,problem=NULL,due=0,checks=0,until_ms=0,scan=(message IS NOT NULL OR attempts>0),current_view=NULL,
        stop=(stop OR family=proof_family),sealed=CASE WHEN family=proof_family THEN NULL ELSE sealed END
        WHERE family=restored_family;
    END LOOP;
  END IF;
  -- Rotate both local proofs for every active recipient. Earlier aliases and
  -- queued captures remain bound to the old proof and cannot be released.
  IF to_regclass(mailbox_name) IS NOT NULL THEN
    TRUNCATE TABLE helpdesk.mailbox RESTRICT;
    INSERT INTO helpdesk.mailbox(scope,principal) SELECT scope,principal FROM identity.member WHERE active;
  END IF;
  IF EXISTS (SELECT FROM identity.session) OR EXISTS (SELECT FROM identity.verification)
     OR EXISTS (SELECT FROM workforce.session) OR EXISTS (SELECT FROM identity."deviceCode")
     OR EXISTS (SELECT FROM identity.connection WHERE session_id IS NOT NULL) THEN
    RAISE EXCEPTION 'Unresolved session after restore';
  END IF;
END
$fence$;
