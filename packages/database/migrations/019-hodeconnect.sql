-- Expand only. Historical captures stay with the original reader.
DO $migration$
DECLARE t text;
BEGIN
SET LOCAL lock_timeout='2s';
SET LOCAL search_path=pg_catalog,pg_temp;
ALTER TABLE identity.challenge ADD COLUMN ticket uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(), ADD COLUMN failures int NOT NULL DEFAULT 0;
GRANT UPDATE(failures) ON identity.challenge TO p_identity;
ALTER TABLE checkout.notices ADD COLUMN created_ms bigint;
ALTER TABLE identity.notice ADD COLUMN via_v2 boolean NOT NULL DEFAULT false;
ALTER TABLE checkout.notices ADD COLUMN via_v2 boolean NOT NULL DEFAULT false;
CREATE SCHEMA mail;
REVOKE ALL ON SCHEMA mail FROM PUBLIC;
CREATE ROLE p_mail_identity LOGIN;
CREATE ROLE p_mail_device LOGIN;
CREATE ROLE p_mail_billing LOGIN;
CREATE TABLE mail.stream (
 family text PRIMARY KEY, enabled boolean NOT NULL DEFAULT false,
 generation integer NOT NULL DEFAULT 1, version integer NOT NULL DEFAULT 0,
 cursor_token text, last_page bigint, retry bigint NOT NULL DEFAULT 0, dispatch_after bigint NOT NULL DEFAULT 0,
 phase text NOT NULL DEFAULT 'open' CHECK(phase IN ('open','scan','overlap','review')),
 gaps integer NOT NULL DEFAULT 0, fault text, failures integer NOT NULL DEFAULT 0,
 CHECK (generation>0 AND version>=0 AND retry>=0 AND dispatch_after>=0 AND gaps>=0 AND failures>=0)
);
INSERT INTO mail.stream(family) VALUES('identity'),('device'),('billing');
CREATE TABLE mail.job (
 family text REFERENCES mail.stream, event text, api integer NOT NULL DEFAULT 2 CHECK(api=2),
 key uuid NOT NULL DEFAULT gen_random_uuid(), recipient uuid NOT NULL, purpose text NOT NULL,
 language text NOT NULL CHECK(language IN ('en','tr')), copy_version integer NOT NULL DEFAULT 1,
 created bigint NOT NULL, deadline bigint NOT NULL, sealed bytea, binding bytea, late boolean NOT NULL DEFAULT false,
 started bigint, attempts integer NOT NULL DEFAULT 0, checks integer NOT NULL DEFAULT 0,
 due bigint NOT NULL DEFAULT 0, lease uuid, until_ms bigint NOT NULL DEFAULT 0,
 proof uuid, valid_through timestamptz,
 stop boolean NOT NULL DEFAULT false, done boolean NOT NULL DEFAULT false,
 problem text, receipt jsonb, message text, submission text, current_view jsonb,
 accepted bigint, scan boolean NOT NULL DEFAULT false,
 CHECK (deadline>created AND created>=0 AND attempts BETWEEN 0 AND 4 AND checks>=0 AND due>=0 AND until_ms>=0),
 CHECK ((lease IS NULL)=(proof IS NULL) AND (lease IS NULL)=(valid_through IS NULL)),
 CHECK ((receipt IS NULL)=(message IS NULL) AND (receipt IS NULL)=(submission IS NULL)),
 PRIMARY KEY(family,event), UNIQUE(family,key), UNIQUE(family,message), UNIQUE(family,submission)
);
CREATE INDEX mail_due ON mail.job(family,due,created) WHERE NOT done;
CREATE UNIQUE INDEX mail_token ON mail.job(lease) WHERE lease IS NOT NULL;
CREATE UNIQUE INDEX mail_proof ON mail.job(proof) WHERE proof IS NOT NULL;
CREATE INDEX mail_leased ON mail.job(family,until_ms) WHERE lease IS NOT NULL;
CREATE INDEX mail_owner ON mail.job(recipient,family) WHERE NOT done;
CREATE INDEX mail_scan ON mail.job(family,event) WHERE scan;
CREATE INDEX mail_purge ON mail.job(family,deadline) WHERE sealed IS NOT NULL;
CREATE TABLE mail.event (
 family text REFERENCES mail.stream, generation integer, id text, message text NOT NULL,
 data jsonb NOT NULL, pending boolean NOT NULL, PRIMARY KEY(family,generation,id)
);
CREATE INDEX mail_waiting ON mail.event(family,generation,message) WHERE pending;
CREATE TABLE mail.review (
 family text, event text, reason text, PRIMARY KEY(family,event,reason),
 FOREIGN KEY(family,event) REFERENCES mail.job
);
GRANT USAGE ON SCHEMA mail TO p_identity,p_account,p_mail_identity,p_mail_device,p_mail_billing;
FOREACH t IN ARRAY ARRAY['stream','job','event','review'] LOOP
 EXECUTE format('ALTER TABLE mail.%I ENABLE ROW LEVEL SECURITY',t);
 EXECUTE format('ALTER TABLE mail.%I FORCE ROW LEVEL SECURITY',t);
 EXECUTE format('CREATE POLICY family ON mail.%I USING (session_user::text=''p_mail_''||family)',t);
 IF t<>'job' THEN
   EXECUTE format('GRANT SELECT ON mail.%I TO p_mail_identity,p_mail_device,p_mail_billing',t);
 END IF;
END LOOP;
-- The worker can inspect family metadata, but only the claimant receives the destination proof.
GRANT SELECT(family,event,api,key,recipient,purpose,language,copy_version,created,deadline,sealed,binding,late,
 started,attempts,checks,due,lease,until_ms,stop,done,problem,receipt,message,submission,current_view,accepted,scan)
 ON mail.job TO p_mail_identity,p_mail_device,p_mail_billing;
GRANT UPDATE(dispatch_after,version,failures,cursor_token,last_page,retry,phase,gaps,fault) ON mail.stream TO p_mail_identity,p_mail_device,p_mail_billing;
GRANT UPDATE(binding,late,language,sealed,started,attempts,checks,due,lease,until_ms,stop,done,problem,receipt,message,submission,current_view,accepted,scan)
 ON mail.job TO p_mail_identity,p_mail_device,p_mail_billing;
GRANT INSERT ON mail.event,mail.review TO p_mail_identity,p_mail_device,p_mail_billing;
GRANT UPDATE(pending) ON mail.event TO p_mail_identity,p_mail_device,p_mail_billing;

CREATE TRIGGER keep_review BEFORE DELETE OR UPDATE OR TRUNCATE ON mail.review
 FOR EACH STATEMENT EXECUTE FUNCTION pilot.protect_history();
CREATE TRIGGER keep_events BEFORE DELETE OR TRUNCATE OR UPDATE OF family,generation,id,message,data ON mail.event
 FOR EACH STATEMENT EXECUTE FUNCTION pilot.protect_history();
CREATE FUNCTION mail.protect_job() RETURNS trigger LANGUAGE plpgsql
 SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 IF NEW.lease IS NULL THEN NEW.proof=NULL; NEW.valid_through=NULL; END IF;
 IF current_user::text='p_mail_'||OLD.family AND (
      (OLD.stop AND NOT NEW.stop) OR NEW.attempts<OLD.attempts OR
      (NEW.lease IS NOT NULL AND (NEW.lease IS DISTINCT FROM OLD.lease OR NEW.until_ms<>OLD.until_ms)) OR
      (OLD.receipt IS NOT NULL AND (NEW.receipt,NEW.message,NEW.submission,NEW.accepted)
        IS DISTINCT FROM (OLD.receipt,OLD.message,OLD.submission,OLD.accepted)) OR
      (OLD.done AND NOT NEW.done AND OLD.current_view IS NOT NULL) OR
      ((NEW.stop OR NEW.done) AND NEW.sealed IS NOT NULL)
 ) THEN RAISE insufficient_privilege; END IF;
 RETURN NEW;
END
$$;
CREATE TRIGGER protect_job BEFORE UPDATE ON mail.job FOR EACH ROW EXECUTE FUNCTION mail.protect_job();

CREATE FUNCTION mail.changed() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
 SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 IF OLD.sent<>NEW.sent THEN NEW.ticket=gen_random_uuid(); NEW.failures=0; END IF;
 IF OLD.ticket<>NEW.ticket OR NEW.invalidated THEN
   UPDATE mail.job SET stop=true,sealed=NULL,due=0 WHERE family='identity' AND event=OLD.ticket::text AND NOT done;
 END IF;
 RETURN NEW;
END
$$;
CREATE TRIGGER replace_challenge BEFORE UPDATE ON identity.challenge FOR EACH ROW EXECUTE FUNCTION mail.changed();
CREATE FUNCTION mail.codes() RETURNS boolean LANGUAGE sql SECURITY DEFINER
 SET search_path=pg_catalog,pg_temp AS $$
 SELECT enabled FROM mail.stream WHERE family='identity' FOR SHARE
$$;
CREATE FUNCTION mail.issue(ticket_id uuid,locale text,envelope bytea) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER
 SET search_path=pg_catalog,pg_temp AS $$
DECLARE c identity.challenge%ROWTYPE;
BEGIN
 SELECT * INTO STRICT c FROM identity.challenge WHERE ticket=ticket_id AND NOT invalidated;
 -- Keep the public response and the cooldown identical for ineligible recovery.
 IF (c.recovery OR EXISTS(SELECT FROM identity.principal WHERE email=c.email))
    AND NOT EXISTS(SELECT FROM identity.principal p JOIN identity.member m ON m.principal=p.id
                   WHERE p.email=c.email AND m.active) THEN
   UPDATE identity.challenge SET invalidated=true WHERE ticket=ticket_id;
   RETURN true;
 END IF;
 IF NOT mail.codes() THEN RETURN false; END IF;
 IF envelope IS NULL THEN RAISE insufficient_privilege; END IF;
 INSERT INTO mail.job(family,event,recipient,purpose,language,created,deadline,sealed)
 VALUES('identity',ticket_id::text,ticket_id,CASE WHEN c.recovery THEN 'recovery' ELSE 'sign-in' END,
 locale,floor(extract(epoch FROM c.sent)*1000),floor(extract(epoch FROM c.sent)+300)*1000,envelope);
 RETURN true;
END
$$;
CREATE FUNCTION mail.enqueue() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
 SET search_path=pg_catalog,pg_temp AS $$
DECLARE
 f text := TG_ARGV[0]; target uuid; purpose text; business text;
 stamp bigint := floor(extract(epoch FROM clock_timestamp())*1000);
BEGIN
 SELECT enabled INTO STRICT NEW.via_v2 FROM mail.stream WHERE family=f FOR SHARE;
 IF NOT NEW.via_v2 THEN RETURN NEW; END IF;
 IF f='device' THEN
   SELECT m.scope INTO STRICT target FROM identity.connection c JOIN identity.member m USING(principal) WHERE c.device=NEW.device;
   business=NEW.id::text;
   purpose=CASE WHEN NEW.connected THEN 'device-connected' ELSE 'device-disconnected' END;
 ELSE
   target=NEW.scope;
   stamp=coalesce(NEW.created_ms,stamp);
   business=target::text||'/'||NEW.id::text;
   SELECT CASE WHEN quote#>>'{item,kind}'='automatic'
      THEN CASE WHEN state='paid' THEN 'recharge-paid' ELSE 'recharge-failed' END
      WHEN state='paid' THEN 'receipt' ELSE 'renewal-failed' END
    INTO STRICT purpose FROM checkout.orders WHERE scope=target AND id=NEW.id;
 END IF;
 INSERT INTO mail.job(family,event,recipient,purpose,language,created,deadline)
 SELECT f,business,target,purpose,m.language,stamp,stamp+86400000 FROM identity.member m WHERE m.scope=target;
 RETURN NEW;
END
$$;
CREATE TRIGGER select_delivery BEFORE INSERT ON identity.notice FOR EACH ROW EXECUTE FUNCTION mail.enqueue('device');
CREATE TRIGGER select_delivery BEFORE INSERT ON checkout.notices FOR EACH ROW EXECUTE FUNCTION mail.enqueue('billing');
CREATE FUNCTION mail.reminder(target uuid,business text,at_ms bigint,expires bigint) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER
 SET search_path=pg_catalog,pg_temp AS $$
DECLARE latest checkout.settings%ROWTYPE; term_end bigint; days integer;
BEGIN
 IF NOT checkout.bound(target) THEN RAISE insufficient_privilege; END IF;
 SELECT * INTO STRICT latest FROM checkout.settings WHERE scope=target ORDER BY revision DESC LIMIT 1;
 term_end=(latest.body#>>'{paidTerm,end}')::bigint;
 days=split_part(business,'/',4)::int;
 IF (latest.body#>'{contract,reminders}' ? business AND latest.body->>'cancelled' IS NULL
     AND (latest.body->>'effective')::bigint=at_ms
     AND business=concat_ws('/',target,latest.body#>>'{contract,order}',term_end,days,latest.revision)
     AND days IN (3,7,30) AND expires=term_end-(days-1)*86400000::bigint
     AND at_ms>=expires-86400000 AND at_ms<expires) IS NOT TRUE THEN RAISE insufficient_privilege; END IF;
 IF NOT (SELECT enabled FROM mail.stream WHERE family='billing' FOR SHARE) THEN RETURN false; END IF;
 INSERT INTO mail.job(family,event,recipient,purpose,language,created,deadline)
 SELECT 'billing',business,target,'renewal-reminder',language,at_ms,expires FROM identity.member WHERE scope=target AND active AND sharing<>'verify';
 IF NOT FOUND THEN RAISE insufficient_privilege; END IF;
 RETURN true;
END
$$;
-- Only a reserved job can resolve its recipient. No directory access for the worker.
CREATE FUNCTION mail.destination(token uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
 SET search_path=pg_catalog,pg_temp AS $$
DECLARE j mail.job%ROWTYPE; result jsonb;
BEGIN
 SELECT * INTO j FROM mail.job WHERE proof=token AND session_user::text='p_mail_'||family
   AND NOT stop AND NOT done AND valid_through>clock_timestamp();
 IF NOT FOUND THEN RETURN NULL; END IF;
 IF j.family='identity' THEN
   SELECT jsonb_build_object('email',c.email) INTO result FROM identity.challenge c
    LEFT JOIN identity.principal p USING(email) LEFT JOIN identity.member m ON p.id=m.principal
    WHERE c.ticket=j.recipient AND NOT c.invalidated AND (m.active OR (p.id IS NULL AND NOT c.recovery));
 ELSE
   IF j.family='billing' AND j.purpose IN ('receipt','recharge-paid') AND j.attempts=0 AND
    EXISTS(SELECT FROM identity.member WHERE scope=j.recipient AND active AND sharing='verify') THEN
    RETURN jsonb_build_object('defer',true);
   END IF;
   SELECT jsonb_build_object('email',p.email,'language',m.language) INTO result FROM identity.member m JOIN identity.principal p ON p.id=m.principal
    WHERE m.scope=j.recipient AND m.active AND (j.family='device' OR m.sharing<>'verify');
   IF j.family='device' THEN
     SELECT result||jsonb_build_object('device',c.device,'label',c.label) INTO result
     FROM identity.notice n JOIN identity.connection c USING(device) JOIN identity.member m USING(principal)
     WHERE n.id=j.event::uuid AND m.scope=j.recipient AND NOT n.suppressed AND n.via_v2;
   END IF;
 END IF;
 RETURN result;
END
$$;
CREATE FUNCTION mail.revoke_recipient() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
 SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 UPDATE mail.job SET stop=true,sealed=NULL,due=0
  WHERE NOT done AND recipient=NEW.scope AND (NOT NEW.active OR
    (family='billing' AND (attempts>0 OR purpose NOT IN ('receipt','recharge-paid'))));
 IF NOT NEW.active THEN
   UPDATE mail.job j SET stop=true,sealed=NULL,due=0 FROM identity.challenge c JOIN identity.principal p USING(email)
    WHERE j.family='identity' AND NOT j.done AND j.recipient=c.ticket AND p.id=NEW.principal;
 END IF;
 RETURN NEW;
END
$$;
CREATE TRIGGER stop_recipient AFTER UPDATE OF active,sharing,recoveries ON identity.member
 FOR EACH ROW WHEN (NOT NEW.active OR NEW.sharing='verify' OR OLD.recoveries<>NEW.recoveries)
 EXECUTE FUNCTION mail.revoke_recipient();
CREATE FUNCTION mail.stop_contested() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
 SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 UPDATE mail.job SET stop=true,sealed=NULL,due=0
  WHERE family='billing' AND recipient=NEW.scope AND NOT done AND split_part(event,'/',2)=NEW.id::text;
 RETURN NEW;
END
$$;
CREATE TRIGGER stop_contested AFTER INSERT ON checkout.exceptions
 FOR EACH ROW EXECUTE FUNCTION mail.stop_contested();
CREATE TRIGGER stop_disputed AFTER UPDATE OF disputed ON checkout.orders
 FOR EACH ROW WHEN (NEW.disputed) EXECUTE FUNCTION mail.stop_contested();
CREATE FUNCTION mail.recheck_renewal() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
 SET search_path=pg_catalog,pg_temp AS $$
DECLARE
 notice_family CONSTANT text := 'billing';
 reminder_purpose CONSTANT text := 'renewal-reminder';
BEGIN
 IF NEW.body->>'cancelled' IS NOT NULL OR NEW.body->>'contract' IS NULL
    OR NEW.body->>'primary' IS NULL OR NEW.body->>'profile' IS NULL
    OR NEW.body->'claims'->(NEW.body#>>'{contract,order}')->>'state' IN ('filed','pending') THEN
   UPDATE mail.job SET due=0,stop=true,sealed=NULL WHERE family=notice_family AND recipient=NEW.scope
     AND NOT done AND purpose=reminder_purpose;
 ELSE
   UPDATE mail.job SET due=0,stop=true,sealed=NULL WHERE family=notice_family AND recipient=NEW.scope
     AND NOT done AND purpose=reminder_purpose AND NOT (NEW.body#>'{contract,reminders}' ? event);
   UPDATE mail.job SET due=0 WHERE family=notice_family AND recipient=NEW.scope AND NOT done
     AND purpose=reminder_purpose AND attempts>0 AND problem IS NULL;
 END IF;
 RETURN NEW;
END
$$;
CREATE TRIGGER recheck_renewal AFTER INSERT ON checkout.settings FOR EACH ROW EXECUTE FUNCTION mail.recheck_renewal();
-- A worker may enter reconciliation, but only the custodian may reopen the stream.
CREATE FUNCTION mail.hold() RETURNS trigger LANGUAGE plpgsql
 SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 IF session_user::text='p_mail_'||OLD.family THEN RAISE insufficient_privilege; END IF;
 RETURN NEW;
END
$$;
CREATE TRIGGER hold BEFORE UPDATE ON mail.stream
 FOR EACH ROW WHEN (NEW.phase='open' AND OLD.phase<>'open') EXECUTE FUNCTION mail.hold();
CREATE FUNCTION mail.initial() RETURNS trigger LANGUAGE plpgsql
 SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 NEW.due=NEW.created;
 RETURN NEW;
END
$$;
CREATE TRIGGER initial BEFORE INSERT ON mail.job FOR EACH ROW EXECUTE FUNCTION mail.initial();
CREATE FUNCTION mail.in_order(notice_id text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER
 SET search_path=pg_catalog,pg_temp AS $$
 SELECT session_user IN ('p_identity','p_mail_device') AND NOT EXISTS(
  SELECT FROM identity.notice n JOIN identity.notice prior USING(device)
  WHERE n.id=notice_id::uuid AND NOT n.connected AND prior.connected AND NOT prior.suppressed AND
   CASE WHEN prior.via_v2 THEN NOT EXISTS(SELECT FROM mail.job WHERE family='device' AND event=prior.id::text AND done)
   ELSE NOT prior.delivered END)
$$;
-- Only a due job chosen by the database can receive a fresh claim proof.
CREATE FUNCTION mail.reserve(at_ms bigint) RETURNS TABLE(token uuid, proof uuid) LANGUAGE sql SECURITY DEFINER
 SET search_path=pg_catalog,pg_temp AS $$
 WITH stream AS (
   SELECT * FROM mail.stream WHERE session_user::text='p_mail_'||family FOR UPDATE SKIP LOCKED
 ), candidate AS (
   SELECT j.family,j.event FROM mail.job j JOIN stream s USING(family)
   WHERE NOT j.done AND j.due<=at_ms
     AND ((s.enabled AND s.phase='open' AND s.dispatch_after<=at_ms) OR j.stop OR
          (s.phase='open' AND j.deadline<=at_ms) OR (j.attempts>0 AND (s.phase='open' OR NOT j.scan)))
     AND CASE WHEN j.purpose='device-disconnected' THEN mail.in_order(j.event) ELSE true END
     AND NOT EXISTS(SELECT FROM mail.job b WHERE b.family=j.family AND b.lease IS NOT NULL AND b.until_ms>at_ms)
   ORDER BY j.stop DESC,j.due,j.created LIMIT 1 FOR UPDATE OF j SKIP LOCKED
 )
 UPDATE mail.job j SET lease=gen_random_uuid(),proof=gen_random_uuid(),until_ms=at_ms+45000,
   valid_through=clock_timestamp()+interval '45 seconds'
 FROM candidate c WHERE j.family=c.family AND j.event=c.event RETURNING j.lease,j.proof
$$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA mail FROM PUBLIC;
GRANT EXECUTE ON FUNCTION mail.in_order TO p_identity,p_mail_device,p_mail_identity,p_mail_billing;
GRANT EXECUTE ON FUNCTION mail.codes,mail.issue TO p_identity;
GRANT EXECUTE ON FUNCTION mail.reminder TO p_account;
GRANT EXECUTE ON FUNCTION mail.reserve,mail.destination TO p_mail_identity,p_mail_device,p_mail_billing;
END
$migration$;
