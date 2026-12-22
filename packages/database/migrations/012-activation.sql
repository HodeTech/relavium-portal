DO $migration$
BEGIN
SET LOCAL lock_timeout='2s';
SET LOCAL search_path=pg_catalog,pg_temp;

-- Enrollment is journaled by the membership trigger after verified sign-in.
-- Never backfill from principal creation, last login or the migration clock.
CREATE UNIQUE INDEX personal_activation ON identity.history(target) WHERE reason='enroll';
CREATE FUNCTION metering.enrolled_at(target_scope uuid,person text) RETURNS bigint
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
 SELECT floor(extract(epoch FROM changed_at))::bigint * 1000
 FROM identity.history
 WHERE target=target_scope::text AND reason='enroll' AND active AND actor=person
$$;
CREATE FUNCTION metering.activation(target uuid,sid text) RETURNS bigint
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 IF session_user <> 'p_identity' OR target IS NULL THEN RAISE insufficient_privilege; END IF;
 RETURN metering.enrolled_at(target,metering.desk(target,sid));
END
$$;
REVOKE ALL ON FUNCTION metering.enrolled_at(uuid,text),metering.activation(uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION metering.activation(uuid,text) TO p_identity;

-- Expand readers first. An untagged writer cannot resume a switched account.
CREATE FUNCTION metering.check_policy() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE item jsonb:=NEW.body::jsonb; activation bigint;
BEGIN
 IF item ? 'rules' THEN
   IF item->>'rules' IS DISTINCT FROM 'individual-1' THEN RAISE insufficient_privilege; END IF;
 ELSIF EXISTS (SELECT FROM metering.journal j WHERE j.scope=NEW.scope
   AND j.sequence=NEW.sequence-1 AND j.body::jsonb ? 'rules') THEN
   RAISE insufficient_privilege;
 END IF;
 IF item#>>'{input,type}'='term' AND
    (session_user='p_identity' OR item#>>'{input,calendar}'='utc-activation-1') THEN
   activation:=metering.enrolled_at(NEW.scope,item->>'actor');
   IF session_user <> 'p_identity' OR activation IS NULL
      OR item->>'rules' IS DISTINCT FROM 'individual-1'
      OR item#>>'{input,calendar}' IS DISTINCT FROM 'utc-activation-1'
      OR (item#>>'{input,anchor}')::bigint IS DISTINCT FROM activation
      OR (NEW.result::jsonb->>'anchor')::bigint IS DISTINCT FROM activation
   THEN RAISE insufficient_privilege; END IF;
 END IF;
 RETURN NEW;
END
$$;
REVOKE ALL ON FUNCTION metering.check_policy() FROM PUBLIC;
CREATE TRIGGER policy BEFORE INSERT ON metering.journal FOR EACH ROW
 EXECUTE FUNCTION metering.check_policy();
END
$migration$;
