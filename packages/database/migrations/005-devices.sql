DO $migration$
BEGIN
SET LOCAL lock_timeout='2s';
SET LOCAL search_path=identity,pg_catalog,pg_temp;
CREATE TABLE "deviceCode" (
 id text PRIMARY KEY, "deviceCode" text UNIQUE NOT NULL, "userCode" text UNIQUE NOT NULL,
 "userId" text REFERENCES member, "expiresAt" timestamptz NOT NULL,
 status text NOT NULL CHECK(status IN ('pending','denied','approved','cancelled')),
 "lastPolledAt" timestamptz, "pollingInterval" integer NOT NULL, "clientId" text NOT NULL, scope text,
 challenge uuid UNIQUE NOT NULL DEFAULT gen_random_uuid(), target uuid REFERENCES member(scope), label text,
 next_poll timestamptz NOT NULL DEFAULT clock_timestamp()+interval '5 seconds'
);
CREATE INDEX code_expiry ON "deviceCode"("expiresAt");
CREATE INDEX pending_target ON "deviceCode"(target);
CREATE INDEX session_expiry ON session("expiresAt");
CREATE INDEX pending_owner ON "deviceCode"("userId");
CREATE TABLE connection (
 device uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 principal text NOT NULL REFERENCES member, label text NOT NULL, challenge uuid NOT NULL UNIQUE,
 proof bytea NOT NULL UNIQUE, session_id text UNIQUE REFERENCES session ON DELETE SET NULL,
 activity timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE UNIQUE INDEX device_reference ON connection(principal,left(device::text,13));
CREATE INDEX devices_by_owner ON connection(principal,device) WHERE session_id IS NOT NULL;
CREATE TABLE notice (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), device uuid NOT NULL REFERENCES connection,
 connected boolean NOT NULL, delivered boolean NOT NULL DEFAULT false, suppressed boolean NOT NULL DEFAULT false,
 UNIQUE(device,connected)
);
CREATE INDEX pending_notice ON notice(connected DESC,id) WHERE NOT delivered AND NOT suppressed;
CREATE TABLE allowance (
 principal text PRIMARY KEY REFERENCES member, operation uuid NOT NULL, device uuid REFERENCES connection
);
ALTER TABLE member ADD COLUMN sharing text NOT NULL DEFAULT 'clear' CHECK(sharing IN ('clear','warn','verify')),
 ADD COLUMN warned_at timestamptz, ADD COLUMN checks integer NOT NULL DEFAULT 0, ADD COLUMN checked_at timestamptz;
CREATE FUNCTION sharing_history() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 INSERT INTO identity.history(actor,target,reason,active)
 VALUES(session_user,NEW.scope::text,CASE WHEN OLD.sharing IS DISTINCT FROM NEW.sharing
 THEN 'sharing-'||NEW.sharing ELSE 'acknowledge' END,NEW.active);
 RETURN NEW;
END
$$;
REVOKE ALL ON FUNCTION sharing_history() FROM PUBLIC;
CREATE TRIGGER sharing_history AFTER UPDATE OF sharing,warned_at ON member
 FOR EACH ROW WHEN (OLD.sharing IS DISTINCT FROM NEW.sharing OR OLD.warned_at IS DISTINCT FROM NEW.warned_at)
 EXECUTE FUNCTION sharing_history();
CREATE TABLE observations (event uuid PRIMARY KEY, principal text NOT NULL REFERENCES member);
GRANT SELECT,INSERT,UPDATE,DELETE ON "deviceCode" TO p_identity;
GRANT SELECT,INSERT,UPDATE(activity,session_id) ON connection TO p_identity;
GRANT SELECT,INSERT ON allowance TO p_identity;
GRANT SELECT,UPDATE(delivered) ON notice TO p_identity;
GRANT UPDATE(warned_at,checks,checked_at) ON member TO p_identity;

CREATE FUNCTION record_connection() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,pg_temp AS $$
DECLARE customer uuid;
 connecting CONSTANT boolean := TG_OP='INSERT';
BEGIN
 IF (connecting AND NEW.session_id IS NULL) OR
    (NOT connecting AND OLD.session_id IS NULL AND NEW.session_id IS NOT NULL) THEN
   RAISE EXCEPTION 'Invalid device transition' USING ERRCODE='55000';
 END IF;
 IF NOT connecting AND (NEW.session_id IS NOT NULL OR OLD.session_id IS NULL) THEN RETURN NEW; END IF;
 UPDATE identity.member SET revision=revision+1 WHERE principal=NEW.principal RETURNING scope INTO customer;
 IF connecting THEN
  INSERT INTO pilot.devices(scope,device) VALUES(customer,NEW.device);
 ELSE
  UPDATE pilot.devices SET active=false WHERE scope=customer AND device=NEW.device;
 END IF;
 INSERT INTO identity.notice(device,connected) VALUES(NEW.device,connecting);
 RETURN NEW;
END
$$;
REVOKE ALL ON FUNCTION record_connection() FROM PUBLIC;
CREATE TRIGGER connection_change AFTER INSERT OR UPDATE OF session_id ON connection FOR EACH ROW EXECUTE FUNCTION record_connection();

CREATE FUNCTION end_access() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 DELETE FROM identity."deviceCode" WHERE "userId"=NEW.principal OR target=NEW.scope;
 IF NOT NEW.active THEN
   UPDATE identity.notice n SET suppressed=true FROM identity.connection c
    WHERE c.device=n.device AND c.principal=NEW.principal AND NOT n.delivered;
 END IF;
 IF NEW.recoveries<>OLD.recoveries THEN
   UPDATE identity.member SET sharing='clear',warned_at=NULL WHERE principal=NEW.principal;
 END IF;
 RETURN NEW;
END
$$;
REVOKE ALL ON FUNCTION end_access() FROM PUBLIC;
CREATE TRIGGER reset_access AFTER UPDATE OF active,recoveries ON member FOR EACH ROW EXECUTE FUNCTION end_access();

-- The private reviewer records independent direct evidence, never IP or device counts.
CREATE ROLE p_signal LOGIN;
GRANT USAGE ON SCHEMA identity TO p_signal;
CREATE FUNCTION report(target uuid, event_id uuid, observed timestamptz, distinct_operators boolean,
  confirmed_delegation boolean) RETURNS void LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,pg_temp AS $$
DECLARE m identity.member;
BEGIN
 SELECT * INTO STRICT m FROM identity.member WHERE scope=target AND active FOR UPDATE;
 IF observed IS NULL OR observed>clock_timestamp() THEN RETURN; END IF;
 INSERT INTO identity.observations VALUES(event_id,m.principal) ON CONFLICT DO NOTHING;
 IF NOT FOUND OR (distinct_operators AND confirmed_delegation) IS NOT TRUE THEN RETURN; END IF;
 IF m.sharing='clear' THEN
  UPDATE identity.member SET sharing='warn',revision=revision+1 WHERE principal=m.principal;
 ELSIF m.sharing='warn' AND observed>m.warned_at THEN
  UPDATE identity.member SET sharing='verify',revision=revision+1 WHERE principal=m.principal;
 END IF;
END
$$;
REVOKE ALL ON FUNCTION report(uuid,uuid,timestamptz,boolean,boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION report(uuid,uuid,timestamptz,boolean,boolean) TO p_signal;
END
$migration$;
