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

CREATE OR REPLACE FUNCTION metering.check_writer() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,pg_temp AS $$
DECLARE item jsonb:=NEW.body::jsonb; op text:=item#>>'{input,type}';
BEGIN
 -- Only the authenticated routines can write from the private desks.
 IF (session_user='p_identity' AND op IN ('choice','term','adopt'))
    OR (session_user='p_staff' AND op='release') THEN RETURN NEW; END IF;
 IF op IS NULL OR op IN ('inspect','repair') OR NOT metering.authorize(NEW.scope,(item#>>'{input,device}')::uuid,op)
 OR item->>'actor' IS DISTINCT FROM coalesce(item#>>'{input,device}',session_user::text)
 THEN RAISE insufficient_privilege; END IF;
 RETURN NEW;
END
$$;

CREATE OR REPLACE FUNCTION metering.write_entry(target uuid,sid text,ordinal integer,item text,effect text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE actor text:=metering.desk(target,sid); op text:=item::jsonb#>>'{input,type}';
BEGIN
 IF actor IS DISTINCT FROM (item::jsonb->>'actor') OR op IS NULL OR
 (session_user='p_identity' AND op NOT IN ('choice','adopt') AND NOT
 (op='term' AND (item::jsonb#>>'{input,plan}') IS NOT DISTINCT FROM 'Free'
 AND NOT EXISTS (SELECT FROM metering.journal j WHERE j.scope=target AND j.body::jsonb#>>'{input,type}'='term'))) OR
 (session_user='p_staff' AND op<>'release') THEN RAISE insufficient_privilege; END IF;
 INSERT INTO metering.journal(scope,sequence,body,result) VALUES(target,ordinal,item,effect);
END
$$;

-- Stopped-writer cutover. Preserve existing entries and fence all untagged writes.
CREATE FUNCTION metering.check_policy() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE item jsonb:=NEW.body::jsonb; activation bigint;
BEGIN
 IF item->>'rules' IS DISTINCT FROM 'individual-1' THEN RAISE insufficient_privilege; END IF;
 IF item#>>'{input,type}'='adopt' AND (
   session_user <> 'p_identity' OR item->'input' <> '{"type":"adopt"}'::jsonb
   OR NEW.result::jsonb <> '{"rules":"individual-1"}'::jsonb
   OR NOT EXISTS (SELECT FROM metering.journal j WHERE j.scope=NEW.scope
     AND j.body::jsonb#>>'{input,type}'='term')
   OR EXISTS (SELECT FROM metering.journal j WHERE j.scope=NEW.scope AND j.body::jsonb ? 'rules')
 ) THEN RAISE insufficient_privilege; END IF;
 IF item#>>'{input,type}'='term' AND
    (session_user='p_identity' OR item#>>'{input,calendar}'='utc-activation-1') THEN
   activation:=metering.enrolled_at(NEW.scope,item->>'actor');
   IF session_user <> 'p_identity' OR activation IS NULL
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
