-- Private conversations. Only the scoped act function is callable by either
-- browser service. Assignment records responsibility, never an access grant.
DO $migration$
BEGIN
SET LOCAL lock_timeout='2s';
SET LOCAL search_path=pg_catalog,pg_temp;
LOCK TABLE workforce.resource IN SHARE MODE;
CREATE SCHEMA helpdesk;
REVOKE ALL ON SCHEMA helpdesk FROM PUBLIC;
CREATE TABLE helpdesk.ticket (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), scope uuid NOT NULL REFERENCES identity.member(scope),
 topic text NOT NULL CHECK(topic IN ('account','billing','subscription','usage','technical','feedback')),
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
 body text CHECK(length(btrim(body)) BETWEEN 1 AND 1200 AND octet_length(body)<=3600),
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
CREATE INDEX support_retry ON helpdesk.audit(scope,source,actor,message_id,id);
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
CREATE FUNCTION helpdesk.linked(target uuid,order_id uuid,operation text,refund boolean,existing boolean DEFAULT false)
 RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
 SELECT CASE
  WHEN order_id IS NOT NULL THEN operation IS NULL AND EXISTS(
   SELECT FROM checkout.orders o WHERE o.scope=target AND o.id=order_id
    AND (NOT refund OR (o.state='paid' AND o.quote#>>'{item,kind}'='subscription')))
  WHEN refund THEN false
  WHEN operation IS NULL THEN true
  ELSE EXISTS(
   SELECT FROM metering.journal j WHERE j.scope=target
   AND j.body::jsonb#>>'{input,type}'='dispatch' AND j.body::jsonb#>>'{input,operation}'=operation
   AND j.result::jsonb->>'status'='unknown'
   AND (existing OR NOT EXISTS(SELECT FROM metering.journal v WHERE v.scope=target AND v.sequence>j.sequence
    AND v.body::jsonb#>>'{input,attempt}'=j.body::jsonb#>>'{input,attempt}'
    AND v.result::jsonb->>'status'='void'))) END
$$;

-- Called after authentication and the member lock. Only the separate
-- verified inbound adapter can append an email without a browser version.
CREATE FUNCTION helpdesk.options(target uuid,desk uuid,person text,ref uuid,
 instant bigint DEFAULT floor(extract(epoch FROM statement_timestamp())*1000)::bigint)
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
   AND (t.payment=o.id OR (t.payment IS NULL AND EXISTS(
       SELECT FROM workforce.principal p WHERE p.id=person AND p.active AND (p.owner OR EXISTS(
        SELECT FROM workforce.assignment a JOIN workforce.role g ON a.role=g.id
        WHERE a.staff=person AND a.resource=desk AND g.permissions ? 'payment.read')))))
 ORDER BY o.sequence DESC
$$;
CREATE FUNCTION helpdesk.append(target uuid,person text,channel text,item jsonb)
 RETURNS uuid LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE
 task jsonb:=item->'task'; op text:=task->>'kind'; msg uuid:=(item->>'messageId')::uuid;
 staff boolean:=channel='staff'; desk uuid:=(item->>'resource')::uuid;
 ref uuid:=(task->>'ticket')::uuid; pay uuid:=(task->>'payment')::uuid; activity text:=task->>'usage';
 chosen uuid:=(task->>'order')::uuid;
 link boolean:=coalesce((task->>'refund')::boolean,false);
 intent bytea:=sha256(convert_to((item-'revision')::text,'UTF8'));
 previous helpdesk.event%ROWTYPE; next_state text:='open'; agent text;
BEGIN
 IF msg IS NULL OR channel NOT IN ('staff','portal','email')
   OR (staff AND (op NOT IN ('reply','note','status','assign') OR NOT EXISTS(
     SELECT FROM workforce.resource WHERE id=desk AND scope=target AND helpdesk.eligible(person,desk))))
   OR (NOT staff AND (op NOT IN ('open','reply') OR link OR desk IS NOT NULL
     OR NOT EXISTS(SELECT FROM identity.member WHERE scope=target AND principal=person AND active)))
   OR (channel='email' AND num_nonnulls(pay,activity)>0)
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
   IF NOT FOUND OR (channel<>'email' AND (task->>'expected')::bigint IS DISTINCT FROM
        (CASE WHEN staff THEN previous.version ELSE previous.public_version END))
   THEN RETURN NULL; END IF;
   agent:=previous.assignee;
   next_state:=previous.state;
   IF op='reply' THEN next_state:=CASE WHEN staff THEN 'waiting' ELSE 'open' END;
   ELSIF op='status' THEN
     next_state:=task->>'state';
     IF next_state=previous.state THEN RETURN NULL; END IF;
   ELSIF op='assign' THEN
     agent:=task->>'assignee';
     IF agent IS NOT DISTINCT FROM previous.assignee OR (agent IS NOT NULL AND NOT helpdesk.eligible(agent,desk))
     THEN RETURN NULL; END IF;
   END IF;
 END IF;
 INSERT INTO helpdesk.event(scope,ticket,version,public_version,author,resource,source,kind,body,
   refund,refund_order,assignee,state,message_id,fingerprint)
 VALUES(target,ref,coalesce(previous.version,0)+1,
   coalesce(previous.public_version,0)+CASE WHEN op IN ('assign','note') THEN 0 ELSE 1 END,
   person,desk,channel,CASE WHEN op IN ('open','reply') THEN 'message' ELSE op END,task->>'body',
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
  SELECT body::jsonb#>>'{input,operation}' AS reference,max((body::jsonb->>'at')::bigint) AS at
  FROM metering.journal j WHERE j.scope=target AND j.body::jsonb#>>'{input,type}'='dispatch'
    AND j.result::jsonb->>'status'='unknown'
    AND NOT EXISTS (SELECT FROM metering.journal v WHERE v.scope=target AND v.sequence>j.sequence
     AND v.result::jsonb->>'status'='void'
     AND v.body::jsonb#>>'{input,attempt}'=j.body::jsonb#>>'{input,attempt}')
  GROUP BY 1 ORDER BY 2 DESC,1 LIMIT 10
 )
 SELECT jsonb_build_object('payment',coalesce((SELECT jsonb_agg(p ORDER BY p.at DESC,p.reference) FROM payments p),'[]'),
   'usage',coalesce((SELECT jsonb_agg(a ORDER BY a.at DESC,a.reference) FROM activity a),'[]'))
$$;
-- Installed before the mail adapter. A missing adapter cannot imply delivery.
CREATE FUNCTION helpdesk.delivery_state(n integer) RETURNS text LANGUAGE sql STABLE
 SET search_path=pg_catalog,pg_temp AS $$ SELECT 'blocked'::text $$;
CREATE FUNCTION helpdesk.page(target uuid,desk uuid,ref uuid,task jsonb,person text)
 RETURNS jsonb LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
 WITH summaries AS (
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
   AND (NOT (task ? 'before') OR (CASE WHEN desk IS NULL THEN e.public_version ELSE e.version END)<(task->>'before')::bigint)
  ORDER BY e.version DESC LIMIT 21
 ), lines AS (SELECT * FROM history ORDER BY ordinal DESC LIMIT 20)
 SELECT jsonb_build_object(
  'snapshot',encode(sha256(convert_to(target::text||coalesce((SELECT max(seq)::text FROM summaries),'0'),'UTF8')),'hex'),
  'tickets',coalesce((SELECT jsonb_agg(summary ORDER BY seq DESC)
    FROM (SELECT * FROM page ORDER BY seq DESC LIMIT 10) p),'[]'),
  'more',(SELECT count(*)>10 FROM page),
  'selected',(SELECT summary FROM summaries WHERE id=ref),
  'messages',coalesce((SELECT jsonb_agg(line ORDER BY ordinal) FROM lines),'[]'),
  'historical',task ? 'before',
  'before',CASE WHEN (SELECT count(*) FROM history)>20 THEN (SELECT min(ordinal) FROM lines) END)
  || CASE WHEN desk IS NULL AND task ? 'pick' THEN jsonb_build_object('recent',helpdesk.recent(target))
          ELSE '{}'::jsonb END
  || CASE WHEN desk IS NULL THEN jsonb_build_object('scope',target)
   ELSE jsonb_build_object('resource',desk,'orders',ARRAY(SELECT helpdesk.options(target,desk,person,ref)),'agents',(SELECT jsonb_agg(p.id ORDER BY p.id)
     FROM workforce.principal p WHERE helpdesk.eligible(p.id,desk))) END
$$;

CREATE INDEX staff_retry ON helpdesk.audit(actor,message_id,id) WHERE source='staff';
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
 staff boolean:=session_user='p_staff'; channel text:=CASE WHEN staff THEN 'staff' ELSE 'portal' END;
 target uuid; person text; desk uuid; why text; policy integer; allowed boolean; deadline timestamptz;
 task jsonb:=item->'task'; op text:=task->>'kind'; msg uuid:=(item->>'messageId')::uuid;
 ref uuid:=(task->>'ticket')::uuid; result text:='denied'; old_version integer; new_version integer;
 intent bytea:=sha256(convert_to((item-'revision')::text,'UTF8')); seen helpdesk.audit%ROWTYPE; answer jsonb;
BEGIN
 IF current_setting('transaction_isolation')<>'read committed' OR msg IS NULL OR op IS NULL
    OR item->>'action' IS DISTINCT FROM (CASE WHEN staff THEN 'inbox' ELSE 'support' END)
 THEN RETURN NULL; END IF;
 IF staff THEN
   desk:=(item->>'resource')::uuid;
   why:=item->>'reason';
   SELECT revision INTO policy FROM workforce.policy FOR UPDATE;
   IF workforce.finance_recorded(item->>'actor',msg) OR EXISTS(
     SELECT FROM workforce.audit WHERE actor=item->>'actor' AND operation=msg
     UNION ALL SELECT FROM workforce.reviews WHERE actor=item->>'actor' AND operation=msg
     UNION ALL SELECT FROM workforce.interventions WHERE actor=item->>'actor' AND decision=msg
     UNION ALL SELECT FROM workforce.management WHERE actor=item->>'actor' AND decision=msg
     UNION ALL SELECT FROM workforce.finance_refusals WHERE actor=item->>'actor' AND operation=msg)
   THEN RETURN '{"error":"conflict"}'; END IF;
   SELECT p.id,r.scope,s."expiresAt" INTO person,target,deadline FROM workforce.session s
    JOIN workforce.principal p ON p.id=s."userId" JOIN workforce.resource r ON r.id=desk
    WHERE s.id=sid AND p.id=item->>'actor' AND p.active FOR SHARE OF s;
   IF NOT FOUND OR why IS NULL THEN RETURN NULL; END IF;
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
   SELECT * INTO seen FROM helpdesk.audit a WHERE (staff OR a.scope=target) AND a.actor=person
    AND a.source=channel AND a.message_id=msg ORDER BY a.id LIMIT 1;
   IF (item->>'revision')::bigint IS DISTINCT FROM policy
      OR (FOUND AND (seen.fingerprint<>intent OR seen.outcome<>'allowed'))
   THEN result:='conflict';
   ELSIF ref IS NULL OR EXISTS(SELECT FROM helpdesk.ticket WHERE id=ref AND scope=target) THEN
     IF op='read' THEN result:='allowed';
     ELSE
       IF ref IS NOT NULL THEN
         SELECT e.version INTO old_version FROM helpdesk.event e WHERE e.ticket=ref ORDER BY e.version DESC LIMIT 1;
       END IF;
       ref:=helpdesk.append(target,person,channel,item);
       result:=CASE WHEN ref IS NULL THEN 'conflict' ELSE 'allowed' END;
     END IF;
     IF ref IS NOT NULL THEN
       SELECT e.version INTO new_version FROM helpdesk.event e WHERE e.ticket=ref ORDER BY e.version DESC LIMIT 1;
     END IF;
   END IF;
 END IF;
 IF result='allowed' THEN
   answer:=helpdesk.page(target,desk,ref,task,person);
   IF op='read' AND coalesce((task->>'offset')::integer,0)>0 AND
      (task->>'snapshot') IS DISTINCT FROM (answer->>'snapshot') THEN result:='conflict'; END IF;
 END IF;
 -- No conversation text, addresses or authentication evidence in the audit.
 INSERT INTO helpdesk.audit(actor,scope,resource,reason,source,kind,message_id,fingerprint,ticket,
    outcome,revision,prior_version,version)
 VALUES(person,CASE WHEN result<>'denied' THEN target END,desk,why,channel,op,msg,intent,
    CASE WHEN result='allowed' THEN ref END,result,policy,old_version,new_version);
 IF result='denied' THEN RETURN NULL; END IF;
 IF result='conflict' THEN RETURN '{"error":"conflict"}'; END IF;
 RETURN answer;
END
$$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA helpdesk FROM PUBLIC;
GRANT USAGE ON SCHEMA helpdesk TO p_staff,p_identity;
GRANT EXECUTE ON FUNCTION helpdesk.act(jsonb,text) TO p_staff,p_identity;
GRANT EXECUTE ON FUNCTION helpdesk.used(text,uuid),helpdesk.queue(text) TO p_staff;
END
$migration$;
