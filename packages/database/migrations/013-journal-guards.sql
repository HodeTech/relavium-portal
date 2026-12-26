DO $migration$
BEGIN
SET LOCAL lock_timeout='2s';
SET LOCAL search_path=pg_catalog,pg_temp;

-- Only canonical effects are unique. Re-deliveries contain duplicateOf instead.
CREATE UNIQUE INDEX ledger_settlement ON metering.journal(scope,(body::jsonb#>>'{input,attempt}'))
 WHERE result::jsonb->>'status'='settled';
CREATE UNIQUE INDEX ledger_posting ON metering.journal(scope,(result::jsonb->>'id'))
 WHERE body::jsonb#>>'{input,type}' IN ('grant','purchase') AND result::jsonb ? 'id';
DROP INDEX metering.ledger_lot;
ALTER TABLE metering.journal ADD CONSTRAINT entry_shape CHECK ((
 jsonb_typeof(body::jsonb->'id')='string' AND body::jsonb->>'id' ~ '^[a-z][a-z0-9-]{0,63}$'
 AND jsonb_typeof(body::jsonb->'at')='number' AND (body::jsonb->>'at') ~ '^[1-9][0-9]{0,12}$'
 AND (body::jsonb->>'at')::bigint<=4000000000000
 AND jsonb_typeof(body::jsonb->'actor')='string' AND length(body::jsonb->>'actor') BETWEEN 1 AND 128
 AND jsonb_typeof(body::jsonb#>'{input,type}')='string'
 AND jsonb_typeof(result::jsonb)='object' AND result::jsonb<>'{}'
 AND ((result::jsonb->>'status') IS DISTINCT FROM 'settled' OR
     (body::jsonb#>>'{input,type}'='settle' AND body::jsonb#>>'{input,attempt}' IS NOT NULL))
) IS TRUE);

-- A single, replaceable confirmation per authenticated browser session.
CREATE TABLE identity.spending_preview (
 sid text PRIMARY KEY REFERENCES identity.session(id) ON DELETE CASCADE,
 intent jsonb NOT NULL, ordinal integer NOT NULL, expires bigint NOT NULL
);
GRANT SELECT, INSERT, UPDATE ON identity.spending_preview TO p_identity;

CREATE FUNCTION metering.device_active(target uuid,link uuid) RETURNS boolean
LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT EXISTS(SELECT FROM pilot.devices WHERE scope=target AND device=link AND active FOR SHARE)
$$;
REVOKE ALL ON FUNCTION metering.device_active(uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION metering.device_active(uuid,uuid) TO p_identity;

-- Lock the member before its session, in the same order as deactivation.
-- Staff may close a case on an inactive member without restoring membership.
CREATE OR REPLACE FUNCTION metering.desk(target uuid,sid text) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE actor text;
BEGIN
 IF current_setting('transaction_isolation')<>'read committed' THEN RAISE insufficient_privilege; END IF;
 IF session_user='p_staff' THEN
   SELECT p.id INTO actor FROM workforce.session s JOIN workforce.principal p ON p.id=s."userId"
   WHERE p.owner AND p.active AND s.id=sid AND s."expiresAt">clock_timestamp() FOR SHARE OF p,s;
   IF target IS NOT NULL THEN
     PERFORM FROM identity.member WHERE scope=target FOR UPDATE;
     IF NOT FOUND THEN RAISE insufficient_privilege; END IF;
   END IF;
 ELSIF session_user='p_identity' THEN
   SELECT principal INTO actor FROM identity.member WHERE active AND scope=target
     AND principal=(SELECT "userId" FROM identity.session WHERE id=sid) FOR UPDATE;
   PERFORM FROM identity.session WHERE id=sid AND "userId"=actor AND "expiresAt">clock_timestamp() FOR SHARE;
   IF NOT FOUND THEN RAISE insufficient_privilege; END IF;
 END IF;
 IF actor IS NULL THEN RAISE insufficient_privilege; END IF;
 RETURN actor;
END
$$;

-- No rates, lots, credentials or raw attempt history cross the staff boundary.
REVOKE EXECUTE ON FUNCTION metering.entries(uuid,text) FROM p_staff;
CREATE FUNCTION metering.case_state(target uuid,sid text,incident uuid)
RETURNS TABLE(ordinal integer,pending boolean)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE latest metering.journal;
BEGIN
 PERFORM metering.desk(NULL,sid);
 PERFORM FROM identity.member WHERE scope=target FOR UPDATE;
 IF NOT FOUND THEN RETURN; END IF;
 SELECT * INTO latest FROM metering.journal WHERE scope=target AND
   (result::jsonb ? 'escalate' OR result::jsonb ? 'closed') ORDER BY sequence DESC LIMIT 1;
 IF latest.result::jsonb->>'escalate' IS DISTINCT FROM incident::text THEN RETURN; END IF;
 RETURN QUERY SELECT (SELECT max(sequence)+1 FROM metering.journal WHERE scope=target),
   EXISTS (SELECT FROM metering.journal r WHERE r.scope=target
     AND r.body::jsonb#>>'{input,type}'='reserve'
     AND r.body::jsonb#>>'{input,series}'=latest.body::jsonb#>>'{input,loop}'
     AND NOT EXISTS (SELECT FROM metering.journal d WHERE d.scope=target
       AND d.body::jsonb#>>'{input,attempt}'=r.body::jsonb#>>'{input,attempt}'
       AND d.result::jsonb->>'status' IN ('cancelled','void','settled')));
END
$$;
REVOKE ALL ON FUNCTION metering.case_state(uuid,text,uuid) FROM PUBLIC;

REVOKE EXECUTE ON FUNCTION metering.write_entry(uuid,text,integer,text,text) FROM p_staff;
CREATE FUNCTION metering.close_case(target uuid,sid text,item text,effect text) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE cmd jsonb:=item::jsonb->'input'; state record;
 incident_id CONSTANT text := cmd->>'incident';
 decision_reason CONSTANT text := cmd->>'reason';
BEGIN
 IF session_user<>'p_staff' OR cmd->>'type' IS DISTINCT FROM 'release'
    OR incident_id IS NULL OR coalesce(decision_reason,'') NOT IN ('false-positive','loop-stopped')
    OR effect::jsonb IS DISTINCT FROM jsonb_build_object('closed',incident_id,'reason',decision_reason)
 THEN RAISE insufficient_privilege; END IF;
 SELECT * INTO state FROM metering.case_state(target,sid,incident_id::uuid);
 IF NOT FOUND THEN RETURN 'conflict'; END IF;
 IF state.pending AND decision_reason='loop-stopped' THEN RETURN 'pending'; END IF;
 PERFORM metering.write_entry(target,sid,state.ordinal,item,effect);
 RETURN 'allowed';
END
$$;
REVOKE ALL ON FUNCTION metering.close_case(uuid,text,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION metering.close_case(uuid,text,text,text) TO p_staff;

CREATE FUNCTION metering.check_sequence() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE last_row metering.journal;
BEGIN
 -- The writer trigger has already serialized the member. Check the committed tail.
 SELECT * INTO last_row FROM metering.journal WHERE scope=NEW.scope ORDER BY sequence DESC LIMIT 1;
 IF NEW.body::jsonb->'guards' IS DISTINCT FROM '2'::jsonb OR NEW.sequence<>coalesce(last_row.sequence,0)+1 OR
    (NEW.body::jsonb->>'at')::bigint < (last_row.body::jsonb->>'at')::bigint
 THEN RAISE check_violation; END IF;
 RETURN NEW;
END
$$;
REVOKE ALL ON FUNCTION metering.check_sequence() FROM PUBLIC;
CREATE TRIGGER writer_tail BEFORE INSERT ON metering.journal FOR EACH ROW
 EXECUTE FUNCTION metering.check_sequence();

ALTER TABLE workforce.interventions DROP CONSTRAINT interventions_outcome_check,
 ADD CONSTRAINT interventions_outcome_check CHECK(outcome IN ('allowed','denied','conflict','pending'));
END
$migration$;
