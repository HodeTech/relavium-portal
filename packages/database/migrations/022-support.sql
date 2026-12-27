-- Private conversations. Only the scoped act function is callable by either
-- browser service. Assignment records responsibility, never an access grant.
DO $migration$
BEGIN
SET LOCAL lock_timeout='2s';
SET LOCAL search_path=pg_catalog,pg_temp;
LOCK TABLE workforce.resource IN SHARE MODE;
CREATE SCHEMA helpdesk;
REVOKE ALL ON SCHEMA helpdesk FROM PUBLIC;
-- PostgreSQL text already rejects NUL. Match supportBody's UTF-16 length,
-- blank text and Unicode Cc/Cf rules even in the separate capture login.
CREATE FUNCTION helpdesk.valid_body(value text) RETURNS boolean LANGUAGE sql IMMUTABLE STRICT
 SET search_path=pg_catalog,pg_temp AS $$
 SELECT octet_length(value)<=3600
   AND length(value)+regexp_count(value,U&'[\+010000-\+10ffff]')<=1200
   AND btrim(value,U&' \0009\000a\000d\00a0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200a\2028\2029\202f\205f\3000')<>''
   AND value !~ U&'[\0001-\0008\000b-\000c\000e-\001f\007f-\009f\00ad\0600-\0605\061c\06dd\070f\0890-\0891\08e2\180e\200b-\200f\202a-\202e\2060-\2064\2066-\206f\feff\fff9-\fffb\+0110bd\+0110cd\+013430-\+01343f\+01bca0-\+01bca3\+01d173-\+01d17a\+0e0001\+0e0020-\+0e007f]'
$$;
CREATE FUNCTION helpdesk.valid_topic(value text) RETURNS boolean LANGUAGE sql IMMUTABLE STRICT
 SET search_path=pg_catalog,pg_temp AS $$
 SELECT value IN ('account','billing','subscription','usage','technical','feedback')
$$;
CREATE TABLE helpdesk.ticket (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), scope uuid NOT NULL REFERENCES identity.member(scope),
 topic text NOT NULL CHECK(helpdesk.valid_topic(topic)),
 payment uuid, usage text CHECK(usage ~ '^[a-z][a-z0-9-]{0,63}$'),
 CHECK(num_nonnulls(payment,usage)<=1), FOREIGN KEY(scope,payment) REFERENCES checkout.orders(scope,id),
 UNIQUE(scope,id)
);
CREATE TABLE helpdesk.event (
 seq integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 scope uuid NOT NULL, ticket uuid NOT NULL, FOREIGN KEY(scope,ticket) REFERENCES helpdesk.ticket(scope,id),
 version integer NOT NULL, public_version integer NOT NULL CHECK(public_version BETWEEN 1 AND version),
 author text NOT NULL, resource uuid REFERENCES workforce.resource,
 source text NOT NULL CHECK(source IN ('portal','email','staff')),
 kind text NOT NULL CHECK(kind IN ('message','note','status','assign')),
 body text CHECK(helpdesk.valid_body(body)),
 refund boolean NOT NULL DEFAULT false, refund_order uuid, assignee text REFERENCES workforce.principal,
 state text NOT NULL CHECK(state IN ('open','waiting','resolved')),
 message_id uuid NOT NULL, fingerprint bytea NOT NULL,
 created timestamptz NOT NULL DEFAULT clock_timestamp(),
 CHECK((source='staff')=(resource IS NOT NULL)),
 CHECK(source='staff' OR (kind='message' AND NOT refund AND state='open')),
 CHECK((kind IN ('message','note'))=(body IS NOT NULL)),
 CHECK(NOT refund OR kind='message'), CHECK(refund=(refund_order IS NOT NULL)),
 FOREIGN KEY(scope,refund_order) REFERENCES checkout.orders(scope,id),
 UNIQUE(scope,source,author,message_id), UNIQUE(ticket,version)
);
CREATE UNIQUE INDEX public_changes ON helpdesk.event(ticket,public_version)
 WHERE kind IN ('message','status');
CREATE TABLE helpdesk.audit (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, actor text NOT NULL, scope uuid,
 resource uuid, reason text CHECK(reason IN ('case-review','access-review','training')),
 source text NOT NULL CHECK(source IN ('portal','staff')), kind text NOT NULL,
 message_id uuid NOT NULL, fingerprint bytea NOT NULL, ticket uuid,
 outcome text NOT NULL CHECK(outcome IN ('allowed','denied','conflict')),
 revision integer NOT NULL, prior_version integer, version integer,
 created timestamptz NOT NULL DEFAULT clock_timestamp()
);
-- The authenticated principal owns the decision even for denied actions,
-- whose audit must omit the target scope. Retrying cannot rewrite history.
CREATE UNIQUE INDEX support_retry ON helpdesk.audit(source,actor,message_id);
CREATE TRIGGER keep_tickets BEFORE UPDATE OR DELETE OR TRUNCATE ON helpdesk.ticket
 FOR EACH STATEMENT EXECUTE FUNCTION pilot.protect_history();
CREATE TRIGGER keep_conversation BEFORE UPDATE OR DELETE OR TRUNCATE ON helpdesk.event
 FOR EACH STATEMENT EXECUTE FUNCTION pilot.protect_history();
CREATE TRIGGER keep_history BEFORE UPDATE OR DELETE OR TRUNCATE ON helpdesk.audit
 FOR EACH STATEMENT EXECUTE FUNCTION pilot.protect_history();

CREATE FUNCTION helpdesk.eligible(agent text,target uuid) RETURNS boolean LANGUAGE sql STABLE
 SET search_path=pg_catalog,pg_temp AS $$
 SELECT EXISTS(
  SELECT FROM workforce.principal p WHERE p.id=agent AND p.active AND (p.owner OR EXISTS(
   SELECT FROM workforce.assignment a JOIN workforce.role g ON g.id=a.role
   WHERE a.staff=p.id AND a.resource=target AND g.permissions ? 'support')))
$$;
-- Match customer activity: a dispatched attempt that has not subsequently
-- been voided. A replacement is independent of any void on its predecessor.
CREATE FUNCTION helpdesk.activity(target uuid,existing boolean)
 RETURNS TABLE(reference text,at bigint) LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
 SELECT j.body::jsonb#>>'{input,operation}',(j.body::jsonb->>'at')::bigint
 FROM metering.journal j WHERE j.scope=target AND j.body::jsonb#>>'{input,type}'='dispatch'
   AND j.result::jsonb->>'status'='unknown'
   AND (existing OR NOT EXISTS(SELECT FROM metering.journal v WHERE v.scope=target AND v.sequence>j.sequence
    AND v.body::jsonb#>>'{input,attempt}'=j.body::jsonb#>>'{input,attempt}'
    AND v.result::jsonb->>'status'='void'))
$$;
CREATE FUNCTION helpdesk.linked(target uuid,order_id uuid,operation text,refund boolean,existing boolean DEFAULT false)
 RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
 SELECT CASE
  WHEN order_id IS NOT NULL THEN operation IS NULL AND EXISTS(
   SELECT FROM checkout.orders o WHERE o.scope=target AND o.id=order_id
    AND (NOT refund OR (o.state='paid' AND o.quote#>>'{item,kind}'='subscription')))
  WHEN refund THEN false
  WHEN operation IS NULL THEN true
  ELSE EXISTS(SELECT FROM helpdesk.activity(target,existing) WHERE reference=operation) END
$$;

-- Called after authentication and the member lock. Only the separate
-- verified inbound adapter can append an email without a browser version.
CREATE FUNCTION helpdesk.options(target uuid,desk uuid,person text,ref uuid,
 instant bigint DEFAULT floor(extract(epoch FROM clock_timestamp())*1000)::bigint)
 RETURNS SETOF uuid LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
 SELECT o.id FROM helpdesk.ticket t JOIN checkout.orders o ON o.scope=t.scope
 CROSS JOIN LATERAL (SELECT body FROM checkout.settings WHERE scope=target ORDER BY revision DESC LIMIT 1) s
 WHERE t.id=ref AND t.scope=target AND desk IS NOT NULL
   -- Existing cases remain reviewable after the filing window. Checkout
   -- alone computes the current refundable balance and accepts a filing.
   AND o.captured IS NOT NULL AND (s.body->'claims' ? o.id::text OR
     (instant<o.captured+604800000 AND NOT o.disputed AND NOT checkout.contested(o.scope,o.id)
       AND s.body#>>'{contract,order}'=o.id::text AND s.body#>>'{contract,eligible}'='true'))
   AND o.state='paid' AND o.quote#>>'{item,kind}'='subscription'
   AND (t.payment=o.id OR t.payment IS NULL) AND EXISTS(
       SELECT FROM workforce.principal p WHERE p.id=person AND p.active AND (p.owner OR EXISTS(
        SELECT FROM workforce.assignment a JOIN workforce.role g ON a.role=g.id
        WHERE a.staff=person AND a.resource=desk AND g.permissions ? 'payment.read')))
 ORDER BY o.sequence DESC
$$;
-- A refreshed revision is an authority check, not a different message.
CREATE FUNCTION helpdesk.intent(item jsonb) RETURNS bytea LANGUAGE sql IMMUTABLE STRICT
 SET search_path=pg_catalog,pg_temp AS $$
 SELECT sha256(convert_to((item-'revision')::text,'UTF8'))
$$;
CREATE FUNCTION helpdesk.append(target uuid,person text,channel text,item jsonb)
 RETURNS uuid LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE
 task jsonb:=item->'task'; op text:=task->>'kind'; msg uuid:=(item->>'messageId')::uuid;
 email_source CONSTANT text := 'email';
 reply_action CONSTANT text := 'reply';
 assign_action CONSTANT text := 'assign';
 staff boolean:=channel='staff'; desk uuid:=(item->>'resource')::uuid;
 ref uuid:=(task->>'ticket')::uuid; pay uuid:=(task->>'payment')::uuid; activity text:=task->>'usage';
 chosen uuid:=(task->>'order')::uuid;
 link boolean:=coalesce((task->>'refund')::boolean,false);
 intent bytea:=helpdesk.intent(item);
 previous helpdesk.event%ROWTYPE; next_state text:='open'; agent text;
BEGIN
 IF msg IS NULL OR channel NOT IN ('staff','portal',email_source)
   OR (staff AND (op NOT IN (reply_action,'note','status',assign_action) OR NOT EXISTS(
     SELECT FROM workforce.resource WHERE id=desk AND scope=target AND helpdesk.eligible(person,desk))))
   OR (NOT staff AND (op NOT IN ('open',reply_action) OR link OR desk IS NOT NULL
     OR NOT EXISTS(SELECT FROM identity.member WHERE scope=target AND principal=person AND active)))
   OR (channel=email_source AND num_nonnulls(pay,activity)>0)
 THEN RETURN NULL; END IF;
 SELECT * INTO previous FROM helpdesk.event e
  WHERE e.scope=target AND e.author=person AND e.source=channel AND e.message_id=msg;
 IF FOUND THEN
   RETURN CASE WHEN previous.fingerprint=intent THEN previous.ticket END;
 END IF;
 IF op='open' THEN
   IF NOT helpdesk.linked(target,pay,activity,false) THEN RETURN NULL; END IF;
   -- Provision an owner-visible routing target under the same member lock.
   -- Never copy assignments or create grants for a new customer.
   INSERT INTO workforce.resource(scope,label)
    SELECT target,'Support '||gen_random_uuid() WHERE NOT EXISTS(
      SELECT FROM workforce.resource r WHERE r.scope=target);
   INSERT INTO helpdesk.ticket(scope,topic,payment,usage) VALUES(target,task->>'topic',pay,activity)
    RETURNING id INTO ref;
 ELSE
   SELECT t.payment,t.usage INTO pay,activity FROM helpdesk.ticket t WHERE t.scope=target AND t.id=ref;
   IF NOT FOUND OR NOT helpdesk.linked(target,pay,activity,false,true) THEN RETURN NULL; END IF;
   IF link THEN
     chosen:=coalesce(chosen,pay);
     IF chosen IS NULL OR NOT EXISTS(SELECT FROM helpdesk.options(target,desk,person,ref) x WHERE x=chosen)
       THEN RETURN NULL; END IF;
   ELSIF chosen IS NOT NULL THEN RETURN NULL; END IF;
   SELECT * INTO previous FROM helpdesk.event e WHERE e.ticket=ref ORDER BY version DESC LIMIT 1;
   IF NOT FOUND OR (channel<>email_source AND (task->>'expected')::bigint IS DISTINCT FROM
        (CASE WHEN staff THEN previous.version ELSE previous.public_version END))
   THEN RETURN NULL; END IF;
   agent:=previous.assignee;
   next_state:=previous.state;
   IF op=reply_action THEN next_state:=CASE WHEN staff THEN 'waiting' ELSE 'open' END;
   ELSIF op='status' THEN
     next_state:=task->>'state';
     IF next_state=previous.state THEN RETURN NULL; END IF;
   ELSIF op=assign_action THEN
     agent:=task->>'assignee';
     IF agent IS NOT DISTINCT FROM previous.assignee OR (agent IS NOT NULL AND NOT helpdesk.eligible(agent,desk))
     THEN RETURN NULL; END IF;
   END IF;
 END IF;
 INSERT INTO helpdesk.event(scope,ticket,version,public_version,author,resource,source,kind,body,
   refund,refund_order,assignee,state,message_id,fingerprint)
 VALUES(target,ref,coalesce(previous.version,0)+1,
   coalesce(previous.public_version,0)+CASE WHEN op IN (assign_action,'note') THEN 0 ELSE 1 END,
   person,desk,channel,CASE WHEN op IN ('open',reply_action) THEN 'message' ELSE op END,task->>'body',
   link,chosen,agent,next_state,msg,intent);
 RETURN ref;
END
$$;

-- Derive order, update time and the optimistic version from visible events
-- only. Private work must not reorder the customer list or move its cursor.
CREATE FUNCTION helpdesk.recent(target uuid) RETURNS jsonb LANGUAGE sql STABLE
 SET search_path=pg_catalog,pg_temp AS $$
 WITH payments AS (
  SELECT id AS reference,coalesce(captured,authorized) AS at,quote->'total' AS cents
  FROM checkout.orders WHERE scope=target ORDER BY sequence DESC LIMIT 10
 ), activity AS (
  SELECT reference,max(at) AS at FROM helpdesk.activity(target,false)
  GROUP BY 1 ORDER BY 2 DESC,1 LIMIT 10
 )
 SELECT jsonb_build_object('payment',coalesce((SELECT jsonb_agg(p ORDER BY p.at DESC,p.reference) FROM payments p),'[]'),
   'usage',coalesce((SELECT jsonb_agg(a ORDER BY a.at DESC,a.reference) FROM activity a),'[]'))
$$;
-- Installed before the mail adapter. A missing adapter cannot imply delivery.
CREATE FUNCTION helpdesk.delivery_state(n integer) RETURNS text LANGUAGE sql STABLE
 SET search_path=pg_catalog,pg_temp AS $$ SELECT 'blocked'::text $$;
CREATE FUNCTION helpdesk.page(target uuid,desk uuid,ref uuid,task jsonb,person text,msg uuid)
 RETURNS jsonb LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
 WITH cursor_bound AS (SELECT (task->>'before')::bigint AS ordinal), summaries AS (
  SELECT t.id,last_event.seq,jsonb_build_object(
   'id',t.id,'topic',t.topic,'state',last_event.state,'payment',t.payment,'usage',t.usage,
   'updated',floor(extract(epoch FROM last_event.created)*1000)::bigint,
   'version',CASE WHEN desk IS NULL THEN last_event.public_version ELSE last_event.version END)
   || CASE WHEN desk IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('assignee',last_event.assignee) END AS summary
  FROM helpdesk.ticket t CROSS JOIN LATERAL (
   SELECT * FROM helpdesk.event e WHERE e.ticket=t.id AND (desk IS NOT NULL OR e.kind IN ('message','status'))
   ORDER BY e.version DESC LIMIT 1
  ) last_event WHERE t.scope=target
 ), page AS (
  SELECT * FROM summaries ORDER BY seq DESC LIMIT 11 OFFSET coalesce((task->>'offset')::integer,0)
 ), history AS (
  SELECT CASE WHEN desk IS NULL THEN e.public_version ELSE e.version END AS ordinal,
   jsonb_build_object('ordinal',CASE WHEN desk IS NULL THEN e.public_version ELSE e.version END,'at',floor(extract(epoch FROM e.created)*1000)::bigint,
    'source',e.source,'body',e.body,'refund',e.refund,'order',e.refund_order)
    || CASE WHEN desk IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('note',e.kind='note',
     'mail',CASE WHEN e.source='staff' AND e.kind='message' THEN helpdesk.delivery_state(e.seq) END,
     'author',CASE WHEN e.source='staff' THEN e.author END) END AS line
  FROM helpdesk.event e WHERE e.scope=target AND e.ticket=ref
   AND (e.kind='message' OR (desk IS NOT NULL AND e.kind='note'))
   AND (CASE WHEN desk IS NULL THEN e.public_version ELSE e.version END)<coalesce((SELECT ordinal FROM cursor_bound),9223372036854775807)
  ORDER BY e.version DESC LIMIT 21
 ), lines AS (SELECT * FROM history ORDER BY ordinal DESC LIMIT 20)
 SELECT jsonb_build_object(
  'snapshot',encode(sha256(convert_to(target::text||coalesce((SELECT max(seq)::text FROM summaries),'0'),'UTF8')),'hex'),
  'tickets',coalesce((SELECT jsonb_agg(summary ORDER BY seq DESC)
    FROM (SELECT * FROM page ORDER BY seq DESC LIMIT 10) p),'[]'),
  'more',(SELECT count(*)>10 FROM page),
  'selected',(SELECT summary FROM summaries WHERE id=ref),
  'messages',coalesce((SELECT jsonb_agg(line ORDER BY ordinal) FROM lines),'[]'),
  'historical',(SELECT ordinal IS NOT NULL FROM cursor_bound),
  'before',CASE WHEN (SELECT count(*) FROM history)>20 THEN (SELECT min(ordinal) FROM lines) END)
  || CASE WHEN desk IS NULL AND task ? 'pick' THEN jsonb_build_object('recent',helpdesk.recent(target))
          ELSE '{}'::jsonb END
  || CASE WHEN desk IS NULL THEN jsonb_build_object('scope',target)
   ELSE jsonb_build_object('resource',desk,
    'delivery',(SELECT helpdesk.delivery_state(e.seq) FROM helpdesk.event e
      WHERE e.ticket=ref AND e.source='staff' AND e.author=person AND e.message_id=msg AND e.kind='message'),
    'orders',ARRAY(SELECT jsonb_build_object('id',o.id,'plan',o.quote#>>'{item,plan}',
        'at',o.captured,'cents',o.quote->'total','state',o.state)
      FROM helpdesk.options(target,desk,person,ref) x JOIN checkout.orders o ON o.id=x AND o.scope=target
      ORDER BY o.sequence DESC LIMIT 10),
    'agents',ARRAY(SELECT p.id FROM workforce.principal p WHERE helpdesk.eligible(p.id,desk)
      ORDER BY p.id LIMIT 100)) END
$$;

CREATE FUNCTION helpdesk.used(person text,msg uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER
 SET search_path=pg_catalog,pg_temp AS $$
  SELECT EXISTS(SELECT FROM helpdesk.audit WHERE source='staff' AND actor=person AND message_id=msg)
$$;
CREATE FUNCTION helpdesk.queue(sid text) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER
 SET search_path=pg_catalog,pg_temp AS $$
  WITH visible AS (
   SELECT DISTINCT ON (r.scope) r.id,r.scope,s."userId" AS agent FROM workforce.session s CROSS JOIN workforce.resource r
    JOIN identity.member m ON m.scope=r.scope AND m.active
   WHERE s.id=sid AND s."expiresAt">clock_timestamp() AND helpdesk.eligible(s."userId",r.id)
   ORDER BY r.scope,r.id
  ), summary AS (
   SELECT v.id,count(*) FILTER(WHERE e.state='open') AS open,count(*) FILTER(WHERE e.state='waiting') AS waiting,
    count(*) FILTER(WHERE e.assignee=v.agent AND e.state<>'resolved') AS assigned,
    coalesce(floor(extract(epoch FROM max(e.created))*1000)::bigint,0) AS updated
   FROM visible v LEFT JOIN helpdesk.ticket t ON v.scope=t.scope
   LEFT JOIN LATERAL (SELECT state,assignee,created FROM helpdesk.event WHERE ticket=t.id
     ORDER BY version DESC LIMIT 1) e ON true GROUP BY v.id
  )
  SELECT coalesce(jsonb_agg(jsonb_build_object('resource',id,'open',open,'waiting',waiting,
    'assigned',assigned,'updated',updated) ORDER BY updated DESC,id),'[]') FROM summary
$$;
CREATE FUNCTION helpdesk.act(item jsonb,sid text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
 SET search_path=pg_catalog,pg_temp AS $$
DECLARE
 accepted CONSTANT text:='allowed'; refused CONSTANT text:='denied'; stale CONSTANT text:='conflict';
 snapshot_key CONSTANT text:='snapshot';
 requested_revision bigint:=(item->>'revision')::bigint;
 staff boolean:=session_user='p_staff'; channel text:=CASE WHEN staff THEN 'staff' ELSE 'portal' END;
 target uuid; person text; desk uuid; why text; policy integer; allowed boolean; deadline timestamptz;
 task jsonb:=item->'task'; op text:=task->>'kind'; msg uuid:=(item->>'messageId')::uuid;
 ref uuid:=(task->>'ticket')::uuid; result text:=refused; old_version integer; new_version integer;
 intent bytea:=helpdesk.intent(item); seen helpdesk.audit%ROWTYPE; answer jsonb;
BEGIN
 IF current_setting('transaction_isolation')<>'read committed' OR msg IS NULL OR op IS NULL
    OR item->>'action' IS DISTINCT FROM (CASE WHEN staff THEN 'inbox' ELSE 'support' END)
 THEN RETURN NULL; END IF;
 IF staff THEN
   desk:=(item->>'resource')::uuid;
   why:=item->>'reason';
   SELECT revision INTO policy FROM workforce.policy FOR UPDATE;
   SELECT p.id,r.scope,s."expiresAt" INTO person,target,deadline FROM workforce.session s
    JOIN workforce.principal p ON p.id=s."userId" JOIN workforce.resource r ON r.id=desk
    WHERE s.id=sid AND p.id=item->>'actor' AND p.active FOR SHARE OF s;
   IF NOT FOUND OR why IS NULL OR deadline<=clock_timestamp() THEN RETURN NULL; END IF;
   IF workforce.finance_recorded(person,msg) OR EXISTS(
     SELECT FROM workforce.audit WHERE actor=person AND operation=msg
     UNION ALL SELECT FROM workforce.reviews WHERE actor=person AND operation=msg
     UNION ALL SELECT FROM workforce.interventions WHERE actor=person AND decision=msg
     UNION ALL SELECT FROM workforce.management WHERE actor=person AND decision=msg
     UNION ALL SELECT FROM workforce.finance_refusals WHERE actor=person AND operation=msg)
   THEN RETURN jsonb_build_object('error',stale); END IF;
   allowed:=helpdesk.eligible(person,desk);
   IF allowed THEN
     PERFORM FROM identity.member WHERE scope=target AND active FOR UPDATE;
     allowed:=FOUND;
   END IF;
 ELSIF session_user='p_identity' THEN
   SELECT m.scope,m.principal,m.revision INTO target,person,policy
    FROM identity.member m WHERE m.scope=(item->>'scope')::uuid AND m.active
      AND m.principal=(SELECT "userId" FROM identity.session WHERE id=sid) FOR UPDATE;
   IF NOT FOUND THEN RETURN NULL; END IF;
   SELECT s."expiresAt" INTO deadline FROM identity.session s
     WHERE s."userId"=person AND s.id=sid AND NOT EXISTS(
       SELECT FROM identity.connection WHERE session_id=s.id) FOR SHARE;
   allowed:=FOUND;
 ELSE RETURN NULL;
 END IF;
 IF allowed AND deadline>clock_timestamp() THEN
   SELECT * INTO seen FROM helpdesk.audit a WHERE a.actor=person AND a.source=channel AND a.message_id=msg;
   -- Recheck the current grant above. A recorded mutation can be read
   -- after policy rotation, but a stale revision cannot start new work.
   IF FOUND AND (seen.fingerprint<>intent OR seen.outcome<>accepted
        OR seen.scope IS DISTINCT FROM target OR seen.resource IS DISTINCT FROM desk) THEN
     RETURN jsonb_build_object('error',stale);
   ELSIF FOUND AND op<>'read' AND (staff OR requested_revision=policy) THEN
     RETURN helpdesk.page(target,desk,seen.ticket,task,person,msg);
   ELSIF requested_revision IS DISTINCT FROM policy THEN
     RETURN jsonb_build_object('error',stale);
   ELSIF ref IS NULL OR EXISTS(SELECT FROM helpdesk.ticket WHERE id=ref AND scope=target) THEN
     IF op='read' THEN result:=accepted;
     ELSE
       IF ref IS NOT NULL THEN
         SELECT e.version INTO old_version FROM helpdesk.event e WHERE e.ticket=ref ORDER BY e.version DESC LIMIT 1;
       END IF;
       ref:=helpdesk.append(target,person,channel,item);
       result:=CASE WHEN ref IS NULL THEN stale ELSE accepted END;
     END IF;
     IF ref IS NOT NULL THEN
       SELECT e.version INTO new_version FROM helpdesk.event e WHERE e.ticket=ref ORDER BY e.version DESC LIMIT 1;
     END IF;
   END IF;
 END IF;
 IF result=accepted THEN
   answer:=helpdesk.page(target,desk,ref,task,person,msg);
   IF op='read' AND coalesce((task->>'offset')::integer,0)>0 AND
      (task->>snapshot_key) IS DISTINCT FROM (answer->>snapshot_key) THEN result:=stale; END IF;
 END IF;
 -- No conversation text, addresses or authentication evidence in the audit.
 INSERT INTO helpdesk.audit(actor,scope,resource,reason,source,kind,message_id,fingerprint,ticket,
    outcome,revision,prior_version,version)
 VALUES(person,CASE WHEN result<>refused THEN target END,desk,why,channel,op,msg,intent,
    CASE WHEN result=accepted THEN ref END,result,policy,old_version,new_version)
 ON CONFLICT (source,actor,message_id) DO NOTHING;
 IF result=refused THEN RETURN NULL; END IF;
 IF result=stale THEN RETURN jsonb_build_object('error',stale); END IF;
 RETURN answer;
END
$$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA helpdesk FROM PUBLIC;
GRANT USAGE ON SCHEMA helpdesk TO p_staff,p_identity;
GRANT EXECUTE ON FUNCTION helpdesk.act(jsonb,text) TO p_staff,p_identity;
GRANT EXECUTE ON FUNCTION helpdesk.used(text,uuid),helpdesk.queue(text) TO p_staff;
END
$migration$;
