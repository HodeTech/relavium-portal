-- Expand the existing private outboxes in place. A family has one historical
-- scope. Rebinding a stream would move every pending intent and its cursor.
DO $migration$
BEGIN
SET LOCAL lock_timeout='2s';
SET LOCAL search_path=pg_catalog,pg_temp;
-- Fail rather than silently backfilling only the custodian's visible rows.
SET LOCAL row_security=off;
PERFORM FROM mail.job LIMIT 0;
ALTER TABLE mail.stream
 ADD COLUMN scope text GENERATED ALWAYS AS ('hodetech/relavium/portal-'||family||'/development') STORED UNIQUE,
 ADD COLUMN reader uuid, ADD COLUMN reader_until bigint NOT NULL DEFAULT 0,
 ADD COLUMN recent_cursors text[] NOT NULL DEFAULT '{}',
 ADD COLUMN evidence_reader uuid, ADD COLUMN evidence_until bigint NOT NULL DEFAULT 0,
 ADD COLUMN throttles bigint NOT NULL DEFAULT 0,
 ADD COLUMN feed_lag_ms bigint;
GRANT UPDATE(reader,reader_until,recent_cursors,evidence_reader,evidence_until,throttles,feed_lag_ms)
 ON mail.stream TO p_mail_identity,p_mail_device,p_mail_billing;

ALTER TABLE mail.job
 ADD COLUMN classification jsonb,
 ADD COLUMN policy bigint CHECK(policy>0),
 ADD COLUMN cancel_lane uuid,
 ADD COLUMN cancel_started boolean NOT NULL DEFAULT false,
 ADD COLUMN cancel_after bigint NOT NULL DEFAULT 0,
 ADD COLUMN evidence_pending boolean NOT NULL DEFAULT false,
 ADD COLUMN observations integer NOT NULL DEFAULT 0,
 ADD COLUMN retention_days integer NOT NULL DEFAULT 32 CHECK (retention_days>=32),
 ADD COLUMN cancellation_requested boolean NOT NULL DEFAULT false,
 ADD COLUMN stopped_at timestamptz,
 ADD COLUMN provider_accepted_at timestamptz, ADD COLUMN delivered_at timestamptz,
 ADD COLUMN evidence_due bigint CHECK(evidence_due>=0),
 ADD COLUMN evidence_checks integer NOT NULL DEFAULT 0 CHECK(evidence_checks>=0),
 ADD COLUMN evidence_failures integer NOT NULL DEFAULT 0 CHECK(evidence_failures>=0),
 ADD COLUMN evidence_fault text;
-- Every pre-M4f submission used the single original policy.
UPDATE mail.job SET policy=1 WHERE attempts>0;
GRANT SELECT(policy,cancel_started,cancel_after,evidence_pending,observations,classification,retention_days,cancellation_requested,stopped_at,provider_accepted_at,
 delivered_at,evidence_due,evidence_checks,evidence_failures,evidence_fault),
 UPDATE(policy,cancel_started,cancel_after,evidence_pending,observations,classification,retention_days,cancellation_requested,provider_accepted_at,
 delivered_at,evidence_due,evidence_checks,evidence_failures,evidence_fault)
 ON mail.job TO p_mail_identity,p_mail_device,p_mail_billing;
-- The old reader recorded only status. Ask separately for eligible historical evidence.
UPDATE mail.job SET evidence_due=0 WHERE message IS NOT NULL AND EXISTS (
 SELECT FROM jsonb_to_record(current_view) AS view(state text,revision int)
 WHERE state IN ('submitted','delayed','unknown','delivered','bounced','complained')
 OR (state IN ('failed','suppressed') AND revision>1)
 OR (state='dispatching' AND stop)
 OR (state='cancelled' AND revision>2));
CREATE INDEX mail_evidence ON mail.job(family,evidence_due) WHERE evidence_due IS NOT NULL;
CREATE INDEX mail_cancel ON mail.job(family,due,created) WHERE stop AND NOT done AND NOT late;
CREATE INDEX mail_expiry ON mail.job(family,deadline) WHERE NOT stop AND NOT done;
CREATE INDEX mail_unmatched ON mail.event(family,message) WHERE pending;

-- Internal review requests and their completion are distinct immutable facts.
-- Neither a status update nor a new feed generation can acknowledge an effect.
CREATE TABLE mail.review_completion (
 family text, event text, reason text, completed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(family,event,reason), FOREIGN KEY(family,event,reason) REFERENCES mail.review
);
ALTER TABLE mail.review_completion ENABLE ROW LEVEL SECURITY;
ALTER TABLE mail.review_completion FORCE ROW LEVEL SECURITY;
CREATE POLICY family ON mail.review_completion USING (session_user::text='p_mail_'||family);
GRANT SELECT ON mail.review_completion TO p_mail_identity,p_mail_device,p_mail_billing;
CREATE TRIGGER keep_completion BEFORE DELETE OR UPDATE OR TRUNCATE ON mail.review_completion
 FOR EACH STATEMENT EXECUTE FUNCTION pilot.protect_history();

-- A contradictory later proof may reopen observation of a stopped message.
-- It can never reopen the writer, replace its first receipt or erase evidence.
CREATE OR REPLACE FUNCTION mail.protect_job() RETURNS trigger LANGUAGE plpgsql
 SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 IF NEW.lease IS NULL THEN NEW.proof=NULL; NEW.valid_through=NULL; END IF;
 IF NEW.stop THEN NEW.due=greatest(NEW.due,NEW.cancel_after); END IF;
 IF NEW.stop AND NOT OLD.stop THEN NEW.stopped_at=clock_timestamp(); END IF;
 IF current_user IN ('p_mail_identity','p_mail_device','p_mail_billing') AND (
      (OLD.stop AND NOT NEW.stop) OR NEW.attempts<OLD.attempts OR
      (NEW.lease IS NOT NULL AND (NEW.lease IS DISTINCT FROM OLD.lease OR NEW.until_ms<>OLD.until_ms)) OR
      (OLD.receipt IS NOT NULL AND (NEW.receipt,NEW.message,NEW.submission,NEW.accepted)
        IS DISTINCT FROM (OLD.receipt,OLD.message,OLD.submission,OLD.accepted)) OR
      (OLD.attempts>0 AND (NEW.classification,NEW.retention_days,NEW.policy) IS DISTINCT FROM (OLD.classification,OLD.retention_days,OLD.policy)) OR
      (OLD.cancel_started AND NOT NEW.cancel_started) OR
      (OLD.cancellation_requested AND NOT NEW.cancellation_requested) OR
      (OLD.provider_accepted_at IS NOT NULL AND (NEW.provider_accepted_at IS NULL OR NEW.provider_accepted_at>OLD.provider_accepted_at)) OR
      (OLD.delivered_at IS NOT NULL AND (NEW.delivered_at IS NULL OR NEW.delivered_at>OLD.delivered_at)) OR
      (OLD.done AND NOT NEW.done AND OLD.current_view IS NOT NULL AND
       (NEW.stop AND NEW.receipt IS NOT NULL AND NEW.current_view->>'state'='unknown'
        AND (NEW.current_view->>'revision')::int>(OLD.current_view->>'revision')::int) IS NOT TRUE) OR
      ((NEW.stop OR NEW.done) AND NEW.sealed IS NOT NULL)
 ) THEN RAISE insufficient_privilege; END IF;
 RETURN NEW;
END
$$;

-- Independent from a blocked status/acceptance lookup. Stopped jobs cannot
-- resolve destinations via mail.destination and need no additional grants.
-- Only a current lease holder can synchronize the billing check with the
-- attempt record. Portal holds the membership lock only until that commit.
CREATE FUNCTION mail.billing_ready(token uuid,recipient_email text,locale text)
 RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp SET row_security=off AS $$
BEGIN
 IF session_user<>'p_mail_billing' THEN RETURN false; END IF;
 PERFORM FROM mail.job j JOIN identity.member m ON j.recipient=m.scope
 JOIN identity.principal p ON p.id=m.principal
 WHERE j.proof=token AND j.family='billing' AND NOT j.stop AND NOT j.done
 AND j.valid_through>clock_timestamp() AND m.active AND m.sharing<>'verify'
 AND m.language=locale AND p.email=recipient_email FOR SHARE OF m,p;
 RETURN FOUND;
END
$$;
REVOKE ALL ON FUNCTION mail.billing_ready FROM PUBLIC;
GRANT EXECUTE ON FUNCTION mail.billing_ready TO p_mail_billing;

-- Both reservation lanes lock only the calling family's stream.
CREATE FUNCTION mail.lock_stream() RETURNS SETOF mail.stream LANGUAGE sql ROWS 1
 SET search_path=pg_catalog,pg_temp AS $$
 SELECT * FROM mail.stream WHERE session_user::text='p_mail_'||family FOR UPDATE SKIP LOCKED
$$;
REVOKE ALL ON FUNCTION mail.lock_stream FROM PUBLIC;

-- An actionable stop takes priority. Passive status checks compete by due
-- time with new work instead of always jumping ahead of new codes.
CREATE OR REPLACE FUNCTION mail.reserve(at_ms bigint) RETURNS TABLE(token uuid, proof uuid) LANGUAGE sql SECURITY DEFINER
 SET search_path=pg_catalog,pg_temp AS $$
 WITH candidate AS (
   SELECT j.family,j.event FROM mail.job j JOIN mail.lock_stream() s USING(family)
   WHERE NOT j.done AND j.due<=at_ms AND j.until_ms<=at_ms
     AND ((s.enabled AND s.phase='open' AND s.dispatch_after<=at_ms) OR j.stop OR
          (s.phase='open' AND j.deadline<=at_ms) OR (j.attempts>0 AND (s.phase='open' OR NOT j.scan)))
     AND CASE WHEN j.purpose='device-disconnected' THEN mail.in_order(j.event) ELSE true END
     AND NOT EXISTS(SELECT FROM mail.job b WHERE b.family=j.family AND b.lease IS NOT NULL AND b.cancel_lane IS DISTINCT FROM b.lease AND b.until_ms>at_ms)
   ORDER BY (j.stop AND NOT j.late) DESC,greatest(j.due,j.created),j.created LIMIT 1 FOR UPDATE OF j SKIP LOCKED
 )
 UPDATE mail.job j SET lease=gen_random_uuid(),proof=gen_random_uuid(),until_ms=at_ms+45000,
   valid_through=clock_timestamp()+interval '45 seconds'
 FROM candidate c WHERE j.family=c.family AND j.event=c.event RETURNING j.lease,j.proof
$$;

CREATE FUNCTION mail.reserve_cancel(at_ms bigint) RETURNS TABLE(token uuid, proof uuid) LANGUAGE sql SECURITY DEFINER
 SET search_path=pg_catalog,pg_temp AS $$
 WITH candidate AS (
   SELECT j.family,j.event,gen_random_uuid() AS token FROM mail.job j JOIN mail.lock_stream() s USING(family)
   WHERE j.stop AND NOT j.done AND NOT j.late AND j.due<=at_ms AND j.until_ms<=at_ms
     AND NOT EXISTS(SELECT FROM mail.job b WHERE b.family=j.family AND b.lease IS NOT NULL
                    AND b.cancel_lane=b.lease AND b.until_ms>at_ms)
   ORDER BY j.due,j.created LIMIT 1 FOR UPDATE OF j SKIP LOCKED
 )
 UPDATE mail.job j SET lease=c.token,cancel_lane=c.token,proof=gen_random_uuid(),until_ms=at_ms+45000,
   valid_through=clock_timestamp()+interval '45 seconds'
 FROM candidate c WHERE j.family=c.family AND j.event=c.event RETURNING j.lease,j.proof
$$;
REVOKE ALL ON FUNCTION mail.reserve_cancel FROM PUBLIC;
GRANT EXECUTE ON FUNCTION mail.reserve_cancel TO p_mail_identity,p_mail_device,p_mail_billing;
END
$migration$;
