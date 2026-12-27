-- Local HodeConnect conversation substitute. No REST v2 job, raw envelope or recipient address.
DO $migration$
BEGIN
SET LOCAL lock_timeout='2s';
SET LOCAL search_path=pg_catalog,pg_temp;
LOCK TABLE helpdesk.ticket IN SHARE MODE;
CREATE ROLE p_support LOGIN;
GRANT USAGE ON SCHEMA helpdesk TO p_support;

-- Only the fixture custodian can hand these independent, ephemeral proofs to the
-- simulated inbound transport. The login has no access to the directory.
CREATE TABLE helpdesk.mailbox (
 scope uuid PRIMARY KEY, principal text NOT NULL UNIQUE,
 proof uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(), alias uuid NOT NULL UNIQUE DEFAULT gen_random_uuid()
);
CREATE FUNCTION helpdesk.rotate_mailbox() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 IF TG_TABLE_NAME='principal' THEN
   UPDATE helpdesk.mailbox SET proof=gen_random_uuid(),alias=gen_random_uuid() WHERE principal=OLD.id;
 ELSE
   IF TG_OP='UPDATE' AND (NEW.scope,NEW.principal,NEW.active,NEW.recoveries)
       IS NOT DISTINCT FROM (OLD.scope,OLD.principal,OLD.active,OLD.recoveries) THEN RETURN NULL; END IF;
   IF TG_OP<>'INSERT' THEN DELETE FROM helpdesk.mailbox WHERE scope=OLD.scope; END IF;
   IF TG_OP<>'DELETE' AND NEW.active THEN
     INSERT INTO helpdesk.mailbox(scope,principal) VALUES(NEW.scope,NEW.principal);
   END IF;
 END IF;
 RETURN NULL;
END
$$;
CREATE TRIGGER replace_mailbox AFTER INSERT OR DELETE OR UPDATE OF active,scope,principal,recoveries ON identity.member
 FOR EACH ROW EXECUTE FUNCTION helpdesk.rotate_mailbox();
CREATE TRIGGER replace_address AFTER UPDATE OF email ON identity.principal
 FOR EACH ROW WHEN (OLD.email IS DISTINCT FROM NEW.email) EXECUTE FUNCTION helpdesk.rotate_mailbox();
INSERT INTO helpdesk.mailbox(scope,principal) SELECT scope,principal FROM identity.member WHERE active;

CREATE TABLE helpdesk.inbound (
 message uuid PRIMARY KEY, binding bytea NOT NULL, ticket uuid REFERENCES helpdesk.ticket,
 received timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE helpdesk.quarantine (
 message uuid PRIMARY KEY, held timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE helpdesk.delivery (
 seq int PRIMARY KEY REFERENCES helpdesk.event, token uuid UNIQUE NOT NULL DEFAULT gen_random_uuid(),
 alias uuid UNIQUE NOT NULL DEFAULT gen_random_uuid(), binding bytea NOT NULL,
 captured timestamptz, blocked boolean NOT NULL DEFAULT false, CHECK(NOT blocked OR captured IS NULL)
);
CREATE TRIGGER immutable BEFORE DELETE OR UPDATE OR TRUNCATE ON helpdesk.quarantine
 FOR EACH STATEMENT EXECUTE FUNCTION pilot.protect_history();
CREATE TRIGGER immutable BEFORE DELETE OR UPDATE OR TRUNCATE ON helpdesk.inbound
 FOR EACH STATEMENT EXECUTE FUNCTION pilot.protect_history();
CREATE TRIGGER immutable BEFORE DELETE OR TRUNCATE ON helpdesk.delivery
 FOR EACH STATEMENT EXECUTE FUNCTION pilot.protect_history();

CREATE OR REPLACE FUNCTION helpdesk.delivery_state(n integer) RETURNS text LANGUAGE sql STABLE
SET search_path=pg_catalog,pg_temp AS $$
 SELECT coalesce((
   SELECT CASE WHEN d.captured IS NOT NULL THEN 'captured'
               WHEN d.blocked OR b.scope IS NULL THEN 'blocked' ELSE 'pending' END
   FROM helpdesk.delivery d JOIN helpdesk.event e USING(seq)
   LEFT JOIN helpdesk.mailbox b ON b.scope=e.scope AND sha256(uuid_send(b.proof))=d.binding
   WHERE d.seq=n
 ),'blocked')
$$;

CREATE FUNCTION helpdesk.queue_mail() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 INSERT INTO helpdesk.delivery(seq,binding)
 SELECT NEW.seq,sha256(uuid_send(b.proof)) FROM helpdesk.ticket t
 JOIN helpdesk.mailbox b ON b.scope=t.scope WHERE t.id=NEW.ticket;
 RETURN NULL;
END
$$;
CREATE TRIGGER public_mail AFTER INSERT ON helpdesk.event FOR EACH ROW
 WHEN (NEW.source='staff' AND NEW.kind='message') EXECUTE FUNCTION helpdesk.queue_mail();

-- Only a captured reply alias selects an existing thread. Neither the sender's
-- address, a ticket locator nor a delivery receipt can authorize a message.
CREATE FUNCTION helpdesk.receive_mail(mid uuid,sender uuid,destination uuid,subject text,content text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE recipient helpdesk.mailbox; conversation helpdesk.ticket; previous helpdesk.inbound;
 stamp bytea; task jsonb; accepted uuid;
BEGIN
 IF session_user<>'p_support' OR current_setting('transaction_isolation')<>'read committed'
 THEN RAISE insufficient_privilege; END IF;
 -- Acquire the member table before mailbox access, as in the restore fence.
 LOCK TABLE identity.member IN ROW SHARE MODE;
 -- Serialize even two simultaneous claims to the same provider ID on different accounts.
 PERFORM pg_advisory_xact_lock(hashtextextended(mid::text,23));
 stamp=sha256(convert_to(jsonb_build_array(sender,destination,subject,content)::text,'UTF8'));
 SELECT * INTO previous FROM helpdesk.inbound WHERE message=mid;
 SELECT b.* INTO recipient FROM helpdesk.mailbox b JOIN identity.member m USING(scope,principal)
 JOIN identity.principal p ON p.id=m.principal
 WHERE b.proof=sender AND m.active AND p."emailVerified" FOR UPDATE OF m FOR SHARE OF b;
 IF FOUND AND mid IS NOT NULL AND helpdesk.valid_body(content) THEN
   IF destination=recipient.alias AND helpdesk.valid_topic(subject) THEN
     task=jsonb_build_object('kind','open','topic',subject,'body',content);
   ELSIF subject IS NULL THEN
     SELECT t.* INTO conversation FROM helpdesk.delivery d JOIN helpdesk.event e USING(seq)
       JOIN helpdesk.ticket t ON t.id=e.ticket WHERE d.alias=destination AND d.captured IS NOT NULL
       AND t.scope=recipient.scope AND d.binding=sha256(uuid_send(sender))
       AND (NOT e.refund OR helpdesk.linked(t.scope,e.refund_order,NULL,true,true));
     IF FOUND AND helpdesk.linked(recipient.scope,conversation.payment,conversation.usage,false,true) THEN
       task=jsonb_build_object('kind','reply','ticket',conversation.id,'body',content);
     END IF;
   END IF;
 END IF;
 IF task IS NOT NULL THEN
   IF previous.message IS NULL THEN
     accepted=helpdesk.append(recipient.scope,recipient.principal,'email',jsonb_build_object('messageId',mid,'task',task));
   ELSIF previous.binding=stamp THEN
     accepted=previous.ticket;
   END IF;
 END IF;
 IF previous.message IS NULL AND mid IS NOT NULL THEN
   INSERT INTO helpdesk.inbound(message,binding,ticket) VALUES(mid,stamp,accepted);
 END IF;
 IF accepted IS NULL AND mid IS NOT NULL THEN
   INSERT INTO helpdesk.quarantine(message) VALUES(mid) ON CONFLICT DO NOTHING;
 END IF;
 RETURN accepted;
END
$$;

-- Local capture is the release. No network call is made while holding locks.
CREATE FUNCTION helpdesk.capture_mail(handle uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,pg_temp AS $$
DECLARE queued helpdesk.delivery; reply helpdesk.event; thread helpdesk.ticket; locale text;
BEGIN
 IF session_user<>'p_support' OR current_setting('transaction_isolation')<>'read committed'
 THEN RAISE insufficient_privilege; END IF;
 PERFORM FROM workforce.policy FOR SHARE;
 SELECT * INTO queued FROM helpdesk.delivery WHERE token=handle AND captured IS NULL AND NOT blocked FOR UPDATE;
 IF NOT FOUND THEN RETURN NULL; END IF;
 SELECT * INTO STRICT reply FROM helpdesk.event WHERE seq=queued.seq AND kind='message' AND source='staff';
 SELECT * INTO STRICT thread FROM helpdesk.ticket WHERE id=reply.ticket;
 SELECT m.language INTO locale FROM identity.member m JOIN helpdesk.mailbox b USING(scope,principal)
 JOIN identity.principal p ON p.id=m.principal
 WHERE m.scope=thread.scope AND m.active AND p."emailVerified" AND sha256(uuid_send(b.proof))=queued.binding
 FOR SHARE OF m,b;
 IF (FOUND AND EXISTS(SELECT FROM workforce.resource WHERE id=reply.resource AND scope=thread.scope)
     AND helpdesk.eligible(reply.author,reply.resource)
     AND helpdesk.linked(thread.scope,thread.payment,thread.usage,false,true)
     AND (NOT reply.refund OR EXISTS(
       SELECT FROM helpdesk.options(thread.scope,reply.resource,reply.author,thread.id) x WHERE x=reply.refund_order))) IS NOT TRUE THEN
   UPDATE helpdesk.delivery SET blocked=true WHERE seq=queued.seq;
   RETURN NULL;
 END IF;
 UPDATE helpdesk.delivery SET captured=clock_timestamp() WHERE seq=queued.seq;
 RETURN jsonb_build_object('language',locale,'alias',queued.alias,'body',reply.body,
   'refund',CASE WHEN reply.refund THEN reply.refund_order END);
END
$$;
REVOKE ALL ON FUNCTION helpdesk.rotate_mailbox(),helpdesk.queue_mail(),helpdesk.delivery_state(integer),
 helpdesk.receive_mail(uuid,uuid,uuid,text,text),helpdesk.capture_mail(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION helpdesk.receive_mail(uuid,uuid,uuid,text,text),helpdesk.capture_mail(uuid) TO p_support;
END
$migration$;
