-- Private staff actions. The application already holds the policy lock, then the
-- selected account is locked in the same order as checkout. Nothing dispatches.
DO $migration$
BEGIN
SET LOCAL lock_timeout='2s';
SET LOCAL search_path=pg_catalog,pg_temp;
SET LOCAL row_security=off;
PERFORM FROM checkout.settings LIMIT 0;
LOCK TABLE workforce.resource IN SHARE MODE;
-- Inactive members retain their existing voluntary claims. The scoped inbox
-- may close one only with a live staff decision recorded in this transaction.
-- All ordinary writers, including new purchases, retain migration 012's guard.
CREATE OR REPLACE FUNCTION metering.check_writer() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,pg_temp AS $$
DECLARE item jsonb:=NEW.body::jsonb; op text:=item#>>'{input,type}';
 actor_id text:=item->>'actor';
 restore_op CONSTANT text:='restore';
BEGIN
 IF (session_user='p_identity' AND op IN ('choice','term','adopt'))
    OR (session_user='p_staff' AND op='release') THEN RETURN NEW; END IF;
 IF actor_id IS DISTINCT FROM coalesce(item#>>'{input,device}',session_user::text)
    OR op IS NULL OR op IN ('inspect','repair') THEN RAISE insufficient_privilege; END IF;
 IF op IN (restore_op,'refund') AND pilot.authorized(NEW.scope,'p_account')
    AND actor_id=session_user AND EXISTS (
      SELECT FROM metering.decisions d JOIN identity.member m USING(scope)
      CROSS JOIN LATERAL (SELECT body->'claims' AS claims FROM checkout.settings WHERE scope=m.scope ORDER BY revision DESC LIMIT 1) s
      CROSS JOIN LATERAL (SELECT d.intent#>>'{task,order}' AS id,
       d.intent#>>'{task,reason}'='eligible' AS approved) c
      WHERE m.scope=NEW.scope AND NOT m.active AND d.xmin=pg_current_xact_id()::xid
       AND d.intent#>>'{task,kind}'='refund' AND item->>'id'='close-'||c.id
       AND s.claims->c.id @> '{"state":"pending"}'
       AND d.intent#>'{task,amount}'=s.claims->c.id->'amount'
       AND CASE WHEN op=restore_op THEN item#>>'{input,term}'=s.claims->c.id->>'term'
         AND coalesce((item#>>'{input,retire}')::boolean,false)=c.approved
        ELSE item#>>'{input,lot}'='paid-'||c.id AND item#>>'{input,claim}'='case-'||c.id
         AND coalesce((item#>>'{input,release}')::boolean,false)<>c.approved END
    ) THEN RETURN NEW; END IF;
 IF NOT metering.authorize(NEW.scope,(item#>>'{input,device}')::uuid,op)
 THEN RAISE insufficient_privilege; END IF;
 RETURN NEW;
END
$$;

CREATE TABLE workforce.management (
 number integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 actor text NOT NULL REFERENCES workforce.principal, decision uuid NOT NULL,
 resource uuid NOT NULL REFERENCES workforce.resource, intent jsonb NOT NULL,
 recorded timestamptz NOT NULL DEFAULT clock_timestamp(), outcome text NOT NULL
 CHECK(outcome IN ('allowed','denied','conflict')), prior jsonb, release jsonb,
 resulting_revision integer,
 impacted uuid[], UNIQUE(actor,decision)
);
CREATE INDEX plan_history ON workforce.management ((release->>'plan'),number DESC)
 WHERE release IS NOT NULL;
CREATE TABLE workforce.plan_notice(
 number integer REFERENCES workforce.management, scope uuid REFERENCES identity.member(scope),
 language text NOT NULL, PRIMARY KEY(number,scope)
);
CREATE TABLE workforce.suspensions(
 scope uuid NOT NULL REFERENCES identity.member(scope), epoch bigint NOT NULL,
 number integer UNIQUE REFERENCES workforce.management, PRIMARY KEY(scope,epoch)
);
CREATE TRIGGER preserve_management BEFORE UPDATE OR DELETE OR TRUNCATE ON workforce.management
 FOR EACH STATEMENT EXECUTE FUNCTION pilot.protect_history();
CREATE TRIGGER preserve_notice BEFORE UPDATE OR DELETE OR TRUNCATE ON workforce.plan_notice
 FOR EACH STATEMENT EXECUTE FUNCTION pilot.protect_history();
CREATE TRIGGER preserve_holds BEFORE UPDATE OR DELETE OR TRUNCATE ON workforce.suspensions
 FOR EACH STATEMENT EXECUTE FUNCTION pilot.protect_history();
GRANT SELECT(actor,decision) ON workforce.management TO p_staff;

-- Include incoming upgrades and unacknowledged payments in the notification set.
CREATE FUNCTION workforce.open_order(status text) RETURNS boolean LANGUAGE sql IMMUTABLE STRICT
 SET search_path=pg_catalog,pg_temp AS $$
 SELECT status IN ('pending','review')
$$;
REVOKE ALL ON FUNCTION workforce.open_order(text) FROM PUBLIC;

CREATE FUNCTION workforce.affected(sku text) RETURNS uuid[] LANGUAGE sql
 SET search_path=pg_catalog,pg_temp SET row_security=off AS $$
 WITH latest AS (
  SELECT DISTINCT ON (scope) scope,body FROM checkout.settings ORDER BY scope,revision DESC
 ), customers AS (
  SELECT scope FROM latest WHERE sku IN (body#>>'{contract,item,plan}',body#>>'{contract,next,plan}')
  UNION SELECT scope FROM checkout.orders WHERE workforce.open_order(state) AND quote#>>'{item,plan}'=sku
 )
 SELECT ARRAY(SELECT scope FROM customers ORDER BY scope)
$$;

CREATE FUNCTION workforce.plan_review(sku text, instant_ms bigint) RETURNS jsonb LANGUAGE sql
 SET search_path=pg_catalog,pg_temp SET row_security=off AS $$
 WITH history AS (
  SELECT number,release||jsonb_build_object('number',number) AS version,impacted,intent#>>'{task,kind}'='approve' AS approved,
    (release->>'effective')::bigint AS due
  FROM workforce.management WHERE release IS NOT NULL AND release->>'plan'=sku
 ), latest AS (SELECT * FROM history ORDER BY number DESC LIMIT 1)
 SELECT jsonb_build_object('kind','terms','plan',sku,'asOf',instant_ms,
  'expected',coalesce((SELECT number FROM latest),0),
  'current',(SELECT version FROM history
      WHERE approved AND due<=instant_ms ORDER BY number DESC LIMIT 1),
  'scheduled',(SELECT version FROM history
      WHERE approved AND due>instant_ms ORDER BY number DESC LIMIT 1),
  'draft',(SELECT version FROM latest WHERE NOT approved),
  'affected',coalesce((SELECT cardinality(impacted) FROM latest),0))
$$;

-- Keep a single trusted clock for plan approvals and effective-date reads.
CREATE FUNCTION workforce.plan_time() RETURNS bigint LANGUAGE sql VOLATILE
 SET search_path=pg_catalog,pg_temp AS $$
 SELECT floor(extract(epoch FROM clock_timestamp())*1000)::bigint
$$;
REVOKE ALL ON FUNCTION workforce.plan_time() FROM PUBLIC;

CREATE FUNCTION workforce.valid_terms(data jsonb) RETURNS boolean LANGUAGE sql IMMUTABLE STRICT
 SET search_path=pg_catalog,pg_temp AS $$
 SELECT data=to_jsonb(t)
   AND monthly BETWEEN 1 AND 1000000 AND annual BETWEEN monthly AND 12*monthly
   AND (week IS NULL OR week BETWEEN 1 AND 100)
   AND (short IS NULL OR (week IS NOT NULL AND short BETWEEN 1 AND 100))
   AND normal BETWEEN 1 AND 1000 AND peak BETWEEN normal AND 1000
 FROM jsonb_to_record(data) AS t(monthly integer,annual integer,week integer,short integer,normal integer,peak integer)
$$;
REVOKE ALL ON FUNCTION workforce.valid_terms(jsonb) FROM PUBLIC;

CREATE FUNCTION workforce.manage(item jsonb, sid text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
 SET search_path=pg_catalog,pg_temp SET row_security=off AS $$
DECLARE
 outcome_allowed CONSTANT text := 'allowed';
 outcome_denied CONSTANT text := 'denied';
 outcome_conflict CONSTANT text := 'conflict';
 conflict_reply CONSTANT jsonb := '{"error":"conflict"}';
 access_action CONSTANT text := 'access';
 suspend_action CONSTANT text := 'suspend';
 restore_action CONSTANT text := 'restore';
 subscription_action CONSTANT text := 'subscription';
 approve_action CONSTANT text := 'approve';
 hold_permission CONSTANT text := 'suspension';
 plan_permission CONSTANT text := 'plan.edit';
 draft_key CONSTANT text := 'draft';
 terms_key CONSTANT text := 'terms';
 expected_key CONSTANT text := 'expected';
 number_key CONSTANT text := 'number';
 effective_key CONSTANT text := 'effective';
 member_key CONSTANT text := 'member';
 cancelled_key CONSTANT text := 'cancelled';
 membership_event CONSTANT text := 'membership';
 term_path CONSTANT text[] := '{contract,term}';
 proposal_path CONSTANT text[] := '{contract,proposal}';
 person text; op uuid := (item->>'decisionId')::uuid;
 selected uuid := (item->>'resource')::uuid; task jsonb := item->'task';
 requested integer := (item->>'revision')::integer;
 action text := task->>'kind'; sku text := task->>'plan';
 mutation boolean := action NOT IN (terms_key,subscription_action,access_action);
 permission text; subject_scope uuid; allowed boolean; seen workforce.management%ROWTYPE;
 result text := outcome_conflict; snapshot jsonb; proposal jsonb; recipients uuid[];
 ticket integer; m identity.member%ROWTYPE; s checkout.settings%ROWTYPE;
 hold bigint; active_contract boolean; cancelled boolean; busy boolean;
 instant_ms bigint; current_policy integer; deadline timestamptz;
BEGIN
 permission:=CASE
  WHEN action IN (access_action,suspend_action,restore_action) THEN hold_permission
  WHEN action IN (subscription_action,'cancel','propose') THEN 'subscription.edit'
  WHEN action IN (terms_key,draft_key,approve_action) THEN plan_permission
 END;
 IF permission IS NULL OR item->>'action' IS DISTINCT FROM 'manage'
    OR coalesce(item->>'reason','') NOT IN ('access-review','case-review','training') THEN RETURN NULL; END IF;
 IF mutation THEN PERFORM FROM workforce.policy FOR UPDATE;
 ELSE PERFORM FROM workforce.policy FOR SHARE; END IF;
 SELECT p.id,r.scope, (p.owner OR (action<>approve_action AND EXISTS (
    SELECT FROM workforce.assignment a JOIN workforce.role g ON a.role=g.id
    WHERE a.resource=r.id AND a.staff=p.id AND g.permissions ? permission)))
  ,pol.revision,ss."expiresAt" INTO person,subject_scope,allowed,current_policy,deadline
 FROM workforce.session ss JOIN workforce.principal p ON p.id=ss."userId"
 JOIN workforce.resource r ON r.id=selected
 CROSS JOIN workforce.policy pol
 WHERE ss.id=sid AND p.active AND ss."expiresAt">clock_timestamp() FOR SHARE OF ss;
 IF NOT FOUND THEN RETURN NULL; END IF;
 allowed:=allowed AND person IS NOT DISTINCT FROM item->>'actor'
   AND (permission<>plan_permission OR EXISTS(SELECT FROM workforce.catalog_scope WHERE resource=selected));
 SELECT * INTO seen FROM workforce.management WHERE actor=person AND decision=op;
 IF FOUND THEN
  IF NOT allowed THEN RETURN NULL; END IF;
  IF seen.intent<>item OR seen.outcome=outcome_conflict THEN RETURN conflict_reply; END IF;
  IF seen.outcome=outcome_denied THEN RETURN NULL; END IF;
  RETURN jsonb_build_object('kind','recorded',number_key,seen.number);
 END IF;
 IF EXISTS(SELECT FROM workforce.audit WHERE actor=person AND operation=op
       UNION ALL SELECT FROM workforce.reviews WHERE actor=person AND operation=op
       UNION ALL SELECT FROM workforce.interventions WHERE actor=person AND decision=op
       UNION ALL SELECT FROM workforce.finance_refusals WHERE actor=person AND operation=op)
    OR workforce.finance_recorded(person,op)
 THEN RETURN conflict_reply; END IF;
 IF to_regprocedure('helpdesk.used(text,uuid)') IS NOT NULL THEN
   IF helpdesk.used(person,op) THEN RETURN conflict_reply; END IF;
 END IF;
 IF NOT mutation THEN
   IF allowed AND permission<>plan_permission THEN
     SELECT * INTO m FROM identity.member WHERE scope=subject_scope FOR SHARE;
     allowed:=FOUND AND deadline>clock_timestamp();
   END IF;
   INSERT INTO workforce.inspection(actor,resource,revision,reason,payments,reporting,action,permitted)
    VALUES(person,selected,current_policy,item->>'reason',false,false,action,
      allowed AND current_policy IS NOT DISTINCT FROM requested);
 END IF;
 IF requested IS DISTINCT FROM current_policy THEN result:=outcome_conflict;
 ELSIF NOT allowed THEN result:=outcome_denied;
 ELSIF permission=plan_permission THEN
  -- Shared portfolio designation, separate grant. No model changes.
  instant_ms:=workforce.plan_time();
  snapshot:=workforce.plan_review(sku,instant_ms);
  IF NOT mutation THEN RETURN snapshot; END IF;
  IF snapshot->expected_key=task->expected_key AND snapshot->>'scheduled' IS NULL THEN
   -- A purchase or upgrade cannot cross the recipient comparison and notice insert.
   IF action=approve_action THEN LOCK TABLE checkout.orders,checkout.settings IN SHARE MODE; END IF;
   recipients:=workforce.affected(sku);
   instant_ms:=workforce.plan_time();
   IF deadline<=clock_timestamp() THEN result:=outcome_denied;
   ELSIF action=draft_key AND (task->>effective_key)::bigint BETWEEN instant_ms+1 AND 8640000000000000
       AND sku IN ('One','Plus','Pro','Ultra','Max')
       AND workforce.valid_terms(task->terms_key) THEN
     proposal:=jsonb_build_object('plan',sku,effective_key,(task->>effective_key)::bigint,terms_key,task->terms_key); result:=outcome_allowed;
   ELSIF action=approve_action AND (snapshot#>>'{draft,effective}')::bigint>instant_ms
      AND EXISTS(SELECT FROM workforce.management WHERE number=(task->>expected_key)::int AND impacted=recipients) THEN
     proposal:=(snapshot->draft_key)-number_key; result:=outcome_allowed;
   END IF;
  END IF;
 ELSE
  IF mutation THEN SELECT * INTO m FROM identity.member WHERE scope=subject_scope FOR UPDATE; END IF;
  IF m.scope IS NULL OR deadline<=clock_timestamp() THEN result:=outcome_denied;
  ELSIF permission=hold_permission THEN
   SELECT max(revision) INTO hold FROM identity.history WHERE identity.history.target=subject_scope::text
     AND reason=membership_event AND NOT active;
   snapshot:=jsonb_build_object('kind',access_action,member_key,m.revision,'active',m.active,
      'held',NOT m.active AND EXISTS(SELECT FROM workforce.suspensions WHERE scope=subject_scope AND epoch=hold));
   IF NOT mutation THEN RETURN snapshot; END IF;
   IF task->member_key=to_jsonb(m.revision) AND ((action=suspend_action AND m.active) OR
       (action=restore_action AND (snapshot->>'held')::boolean)) THEN
    UPDATE identity.member SET active=(action=restore_action),revision=revision+1 WHERE scope=subject_scope;
    result:=outcome_allowed;
   END IF;
  ELSE
   SELECT * INTO s FROM checkout.settings WHERE scope=subject_scope ORDER BY revision DESC LIMIT 1;
   instant_ms:=floor(extract(epoch FROM clock_timestamp())*1000);
   active_contract:=coalesce(s.body#>>term_path=s.body#>>'{paidTerm,id}',false);
   cancelled:=coalesce(s.body->>cancelled_key=s.body#>>term_path,false);
   -- Wait for checkout to drop authorizations from a previous access epoch.
   SELECT coalesce(max(revision),0) INTO hold FROM identity.history WHERE target=subject_scope::text
     AND (reason='recover' OR (reason=membership_event AND NOT active));
   busy:=(s.body->>'epoch')::bigint IS DISTINCT FROM hold OR NOT m.active OR NOT active_contract OR cancelled OR m.sharing='verify' OR
      s.body#>>'{claims}' IS NULL OR (s.body#>>'{paidTerm,end}')::bigint<=instant_ms OR
      EXISTS(SELECT FROM jsonb_each(s.body->'claims') WHERE value->>'state' IN ('pending','filed')) OR
      EXISTS(SELECT FROM checkout.orders WHERE scope=subject_scope AND (workforce.open_order(state) OR disputed OR checkout.contested(scope,id))) OR
      EXISTS(SELECT FROM checkout.merchants WHERE scope=subject_scope);
   snapshot:=jsonb_build_object('kind',subscription_action,member_key,m.revision,'active',m.active,
     'billing',coalesce(s.revision,0),'item',s.body#>'{contract,item}','end',s.body#>'{paidTerm,end}',
     'next',s.body#>'{contract,next}','proposal',s.body#>proposal_path,cancelled_key,cancelled,'blocked',busy);
   IF NOT mutation THEN RETURN snapshot; END IF;
   IF NOT busy AND task->member_key=to_jsonb(m.revision) AND task->'billing'=to_jsonb(s.revision)
        AND instant_ms>=(s.body->>effective_key)::bigint THEN
    s.revision:=s.revision+1;
    s.body:=s.body||jsonb_build_object(effective_key,instant_ms,'revision',s.revision,'preview',NULL);
    s.intent:=jsonb_build_object('staffDecision',op);
    IF action='cancel' THEN
     s.body:=jsonb_set(s.body#-proposal_path,'{contract,reminders}','[]')||
       jsonb_build_object(cancelled_key,s.body#>>term_path,'mandate',NULL);
     result:=outcome_allowed;
    ELSIF action='propose' AND task->'item'<>s.body#>'{contract,item}'
       AND task->'item' IS DISTINCT FROM s.body#>'{contract,next}'
       AND task->'item' IS DISTINCT FROM s.body#>proposal_path THEN
     s.body:=jsonb_set(s.body,proposal_path,task->'item'); result:=outcome_allowed;
    END IF;
    IF result=outcome_allowed THEN
     INSERT INTO checkout.settings(scope,revision,body,actor,intent) VALUES(subject_scope,s.revision,s.body,person,s.intent);
    END IF;
   END IF;
  END IF;
 END IF;
 IF mutation THEN
  INSERT INTO workforce.management(actor,decision,resource,intent,outcome,prior,release,impacted,resulting_revision)
   VALUES(person,op,selected,item,result,snapshot,proposal,recipients,
     CASE WHEN result=outcome_allowed THEN
       CASE WHEN permission=hold_permission THEN m.revision+1 ELSE s.revision END
     END) RETURNING number INTO ticket;
 END IF;
 IF result=outcome_denied THEN RETURN NULL; END IF;
 IF result<>outcome_allowed THEN RETURN conflict_reply; END IF;
 IF action=suspend_action THEN
  INSERT INTO workforce.suspensions SELECT subject_scope,max(revision),ticket FROM identity.history h
   WHERE h.target=subject_scope::text AND reason=membership_event AND NOT active;
 ELSIF action=approve_action THEN
  INSERT INTO workforce.plan_notice SELECT ticket,scope,language FROM identity.member
    WHERE scope=ANY(recipients) AND active AND sharing<>'verify';
 END IF;
 RETURN jsonb_build_object('kind','recorded',number_key,ticket);
END
$$;
REVOKE ALL ON FUNCTION workforce.manage(jsonb,text),workforce.affected(text),workforce.plan_review(text,bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION workforce.manage(jsonb,text) TO p_staff;
END
$migration$;
