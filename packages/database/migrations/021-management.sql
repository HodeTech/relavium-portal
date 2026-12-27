-- Private staff actions. The application already holds the policy lock, then the
-- selected account is locked in the same order as checkout. Nothing dispatches.
DO $migration$
BEGIN
SET LOCAL lock_timeout='2s';
SET LOCAL search_path=pg_catalog,pg_temp;
LOCK TABLE workforce.resource IN SHARE MODE;
CREATE TABLE workforce.management (
 number integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 actor text NOT NULL REFERENCES workforce.principal, decision uuid NOT NULL,
 resource uuid NOT NULL REFERENCES workforce.resource, intent jsonb NOT NULL,
 recorded timestamptz NOT NULL DEFAULT clock_timestamp(), outcome text NOT NULL
 CHECK(outcome IN ('allowed','denied','conflict')), prior jsonb, release jsonb,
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
CREATE FUNCTION workforce.affected(sku text) RETURNS uuid[] LANGUAGE sql
 SET search_path=pg_catalog,pg_temp AS $$
 WITH latest AS (
  SELECT DISTINCT ON (scope) scope,body FROM checkout.settings ORDER BY scope,revision DESC
 ), customers AS (
  SELECT scope FROM latest WHERE sku IN (body#>>'{contract,item,plan}',body#>>'{contract,next,plan}')
  UNION SELECT scope FROM checkout.orders WHERE state IN ('pending','review') AND quote#>>'{item,plan}'=sku
 )
 SELECT ARRAY(SELECT scope FROM customers ORDER BY scope)
$$;

CREATE FUNCTION workforce.plan_review(sku text, instant_ms bigint) RETURNS jsonb LANGUAGE sql
 SET search_path=pg_catalog,pg_temp AS $$
 WITH history AS (
  SELECT number,release,impacted,intent#>>'{task,kind}'='approve' AS approved,
    (release->>'effective')::bigint AS due
  FROM workforce.management WHERE release IS NOT NULL AND release->>'plan'=sku
 ), latest AS (SELECT * FROM history ORDER BY number DESC LIMIT 1)
 SELECT jsonb_build_object('kind','terms','plan',sku,'asOf',instant_ms,
  'expected',coalesce((SELECT number FROM latest),0),
  'current',(SELECT release||jsonb_build_object('number',number) FROM history
      WHERE approved AND due<=instant_ms ORDER BY number DESC LIMIT 1),
  'scheduled',(SELECT release||jsonb_build_object('number',number) FROM history
      WHERE approved AND due>instant_ms ORDER BY number DESC LIMIT 1),
  'draft',(SELECT release||jsonb_build_object('number',number) FROM latest WHERE NOT approved),
  'affected',coalesce((SELECT cardinality(impacted) FROM latest),0))
$$;

CREATE FUNCTION workforce.manage(item jsonb, sid text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
 SET search_path=pg_catalog,pg_temp AS $$
DECLARE
 person text := item->>'actor'; op uuid := (item->>'decisionId')::uuid;
 selected uuid := (item->>'resource')::uuid; task jsonb := item->'task';
 action text := task->>'kind'; sku text := task->>'plan';
 mutation boolean := action NOT IN ('terms','subscription','access');
 permission text; subject_scope uuid; allowed boolean; seen workforce.management%ROWTYPE;
 result text := 'conflict'; snapshot jsonb; proposal jsonb; recipients uuid[];
 ticket integer; m identity.member%ROWTYPE; s checkout.settings%ROWTYPE;
 hold bigint; active_contract boolean; cancelled boolean; busy boolean;
 instant_ms bigint; current_policy integer; deadline timestamptz;
BEGIN
 permission:=CASE
  WHEN action IN ('access','suspend','restore') THEN 'suspension'
  WHEN action IN ('subscription','cancel','propose') THEN 'subscription.edit'
  WHEN action IN ('terms','draft','approve') THEN 'plan.edit'
 END;
 SELECT r.scope, (p.owner OR (action<>'approve' AND EXISTS (
    SELECT FROM workforce.assignment a JOIN workforce.role g ON a.role=g.id
    WHERE a.resource=r.id AND a.staff=p.id AND g.permissions ? permission)))
  ,pol.revision,ss."expiresAt" INTO subject_scope,allowed,current_policy,deadline
 FROM workforce.session ss JOIN workforce.principal p ON p.id=ss."userId"
 JOIN workforce.resource r ON r.id=selected
 CROSS JOIN workforce.policy pol
 WHERE ss.id=sid AND p.id=person AND p.active AND ss."expiresAt">clock_timestamp()
 FOR UPDATE OF pol;
 IF NOT FOUND OR permission IS NULL OR item->>'action' IS DISTINCT FROM 'manage' THEN RETURN NULL; END IF;
 SELECT * INTO seen FROM workforce.management WHERE actor=person AND decision=op;
 IF FOUND THEN
  IF NOT allowed THEN RETURN NULL; END IF;
  IF seen.intent<>item OR seen.outcome='conflict' THEN RETURN '{"error":"conflict"}'; END IF;
  IF seen.outcome='denied' THEN RETURN NULL; END IF;
  RETURN jsonb_build_object('kind','recorded','number',seen.number);
 END IF;
 IF EXISTS(SELECT FROM workforce.audit WHERE actor=person AND operation=op
       UNION ALL SELECT FROM workforce.reviews WHERE actor=person AND operation=op
       UNION ALL SELECT FROM workforce.interventions WHERE actor=person AND decision=op)
 THEN RETURN '{"error":"conflict"}'; END IF;
 IF (item->>'revision')::integer IS DISTINCT FROM current_policy THEN result:='conflict';
 ELSIF NOT allowed THEN result:='denied';
 ELSIF permission='plan.edit' THEN
  -- Shared portfolio designation, separate grant. No model changes.
  IF NOT EXISTS(SELECT FROM workforce.catalog_scope WHERE resource=selected) THEN RETURN NULL; END IF;
  instant_ms:=floor(extract(epoch FROM clock_timestamp())*1000);
  snapshot:=workforce.plan_review(sku,instant_ms);
  IF NOT mutation THEN RETURN snapshot; END IF;
  IF snapshot->'expected'=task->'expected' AND snapshot->>'scheduled' IS NULL THEN
   recipients:=workforce.affected(sku);
   IF deadline<=clock_timestamp() THEN RETURN NULL; END IF;
   instant_ms:=floor(extract(epoch FROM clock_timestamp())*1000);
   IF action='draft' AND (task->>'effective')::bigint>instant_ms THEN
     proposal:=task-'expected'-'kind'; result:='allowed';
   ELSIF action='approve' AND (snapshot#>>'{draft,effective}')::bigint>instant_ms
      AND EXISTS(SELECT FROM workforce.management WHERE number=(task->>'expected')::int AND impacted=recipients) THEN
     proposal:=(snapshot->'draft')-'number'; result:='allowed';
   END IF;
  END IF;
 ELSE
  SELECT * INTO m FROM identity.member WHERE scope=subject_scope FOR UPDATE;
  IF NOT FOUND OR deadline<=clock_timestamp() THEN RETURN NULL; END IF;
  IF permission='suspension' THEN
   SELECT max(revision) INTO hold FROM identity.history WHERE identity.history.target=subject_scope::text
     AND reason='membership' AND NOT active;
   snapshot:=jsonb_build_object('kind','access','member',m.revision,'active',m.active,
      'held',NOT m.active AND EXISTS(SELECT FROM workforce.suspensions WHERE scope=subject_scope AND epoch=hold));
   IF NOT mutation THEN RETURN snapshot; END IF;
   IF task->'member'=snapshot->'member' AND ((action='suspend' AND m.active) OR
       (action='restore' AND (snapshot->>'held')::boolean)) THEN
    UPDATE identity.member SET active=(action='restore'),revision=revision+1 WHERE scope=subject_scope;
    result:='allowed';
   END IF;
  ELSE
   SELECT * INTO s FROM checkout.settings WHERE scope=subject_scope ORDER BY revision DESC LIMIT 1;
   instant_ms:=floor(extract(epoch FROM clock_timestamp())*1000);
   active_contract:=coalesce(s.body#>>'{contract,term}'=s.body#>>'{paidTerm,id}',false);
   cancelled:=coalesce(s.body->>'cancelled'=s.body#>>'{contract,term}',false);
   -- Wait for checkout to drop authorizations from a previous access epoch.
   SELECT coalesce(max(revision),0) INTO hold FROM identity.history WHERE target=subject_scope::text
     AND (reason='recover' OR (reason='membership' AND NOT active));
   busy:=(s.body->>'epoch')::bigint IS DISTINCT FROM hold OR NOT m.active OR NOT active_contract OR cancelled OR m.sharing='verify' OR
      s.body#>>'{claims}' IS NULL OR (s.body#>>'{paidTerm,end}')::bigint<=instant_ms OR
      EXISTS(SELECT FROM jsonb_each(s.body->'claims') WHERE value->>'state' IN ('pending','filed')) OR
      EXISTS(SELECT FROM checkout.orders WHERE scope=subject_scope AND (state IN ('pending','review') OR disputed OR checkout.contested(scope,id))) OR
      EXISTS(SELECT FROM checkout.merchants WHERE scope=subject_scope);
   snapshot:=jsonb_build_object('kind','subscription','member',m.revision,'active',m.active,
     'billing',coalesce(s.revision,0),'item',s.body#>'{contract,item}','end',s.body#>'{paidTerm,end}',
     'next',s.body#>'{contract,next}','proposal',s.body#>'{contract,proposal}','cancelled',cancelled,'blocked',busy);
   IF NOT mutation THEN RETURN snapshot; END IF;
   IF NOT busy AND task->'member'=snapshot->'member' AND task->'billing'=snapshot->'billing'
        AND instant_ms>=(s.body->>'effective')::bigint THEN
    s.revision:=s.revision+1;
    s.body:=s.body||jsonb_build_object('effective',instant_ms,'revision',s.revision,'preview',NULL);
    s.intent:=jsonb_build_object('staffDecision',op);
    IF action='cancel' THEN
     s.body:=jsonb_set(s.body#-'{contract,proposal}','{contract,reminders}','[]')||
       jsonb_build_object('cancelled',s.body#>>'{contract,term}','mandate',NULL);
     result:='allowed';
    ELSIF action='propose' AND task->'item'<>s.body#>'{contract,item}'
       AND task->'item' IS DISTINCT FROM s.body#>'{contract,next}' THEN
     s.body:=jsonb_set(s.body,'{contract,proposal}',task->'item'); result:='allowed';
    END IF;
    IF result='allowed' THEN
     INSERT INTO checkout.settings(scope,revision,body,actor,intent) VALUES(subject_scope,s.revision,s.body,person,s.intent);
    END IF;
   END IF;
  END IF;
 END IF;
 IF mutation THEN
  INSERT INTO workforce.management(actor,decision,resource,intent,outcome,prior,release,impacted)
   VALUES(person,op,selected,item,result,snapshot,proposal,recipients) RETURNING number INTO ticket;
 END IF;
 IF result='denied' THEN RETURN NULL; END IF;
 IF result<>'allowed' THEN RETURN '{"error":"conflict"}'; END IF;
 IF action='suspend' THEN
  INSERT INTO workforce.suspensions SELECT subject_scope,max(revision),ticket FROM identity.history h
   WHERE h.target=subject_scope::text AND reason='membership' AND NOT active;
 ELSIF action='approve' THEN
  INSERT INTO workforce.plan_notice SELECT ticket,scope,language FROM identity.member
    WHERE scope=ANY(recipients) AND active AND sharing<>'verify';
 END IF;
 RETURN jsonb_build_object('kind','recorded','number',ticket);
END
$$;
REVOKE ALL ON FUNCTION workforce.manage(jsonb,text),workforce.affected(text),workforce.plan_review(text,bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION workforce.manage(jsonb,text) TO p_staff;
END
$migration$;
