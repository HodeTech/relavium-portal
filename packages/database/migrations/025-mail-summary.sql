-- Read-only samples for Account and the owner console. Neither login gets
-- access to the streams, messages, identifiers, timestamps or recipients.
DO $migration$
BEGIN
SET LOCAL lock_timeout='2s';
SET LOCAL search_path=pg_catalog,pg_temp;
CREATE INDEX mail_recent ON mail.job(family,created DESC,event);
CREATE INDEX mail_personal ON mail.job(recipient,family,created DESC,event) WHERE family IN ('device','billing');
CREATE FUNCTION mail.summary(sid text,target uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER
 SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 IF target IS NULL THEN
  IF session_user<>'p_staff' OR NOT EXISTS (
    SELECT FROM workforce.session s JOIN workforce.principal p ON p.id=s."userId"
     WHERE s.id=sid AND s."expiresAt">clock_timestamp() AND p.active AND p.owner)
   THEN RETURN NULL; END IF;
 ELSIF session_user<>'p_identity' OR NOT EXISTS(
    SELECT FROM identity.session s JOIN identity.member m ON m.principal=s."userId"
    WHERE m.scope=target AND m.active AND s.id=sid AND s."expiresAt">clock_timestamp()
     AND NOT EXISTS(SELECT FROM identity.connection WHERE session_id=s.id))
   THEN RETURN NULL;
 END IF;
 RETURN (WITH sample AS (
    SELECT f.family,j.* FROM mail.stream f CROSS JOIN LATERAL (
     (SELECT created,event,attempts,stop,done,message,current_view,problem,cancel_started,cancellation_requested,evidence_pending,
       provider_accepted_at,delivered_at FROM mail.job
      WHERE target IS NULL AND family=f.family ORDER BY created DESC,event LIMIT 100)
     UNION ALL
     (SELECT created,event,attempts,stop,done,message,current_view,problem,cancel_started,cancellation_requested,evidence_pending,
       provider_accepted_at,delivered_at FROM mail.job
      WHERE recipient=target AND family IN ('device','billing') AND family=f.family
      ORDER BY created DESC,event LIMIT 100)
    ) j
 ), results AS (
   SELECT family,CASE
    WHEN evidence_pending OR (message IS NOT NULL AND current_view IS NULL)
      OR (problem IN ('conflict','missing') AND NOT done)
      OR (current_view->>'state' IN ('queued','scheduled','retry_wait','cancelled')
          AND (provider_accepted_at IS NOT NULL OR delivered_at IS NOT NULL))
      THEN 'unknown'
    WHEN current_view->>'state'='cancelled' THEN 'cancelled'
    WHEN current_view->>'state' IN ('bounced','complained','expired','failed','suppressed') THEN 'failed'
    WHEN current_view->>'state'='unknown' OR (message IS NULL AND attempts>0 AND NOT done) THEN 'unknown'
    WHEN delivered_at IS NOT NULL OR current_view->>'state'='delivered' THEN 'delivered'
    WHEN provider_accepted_at IS NOT NULL OR current_view->>'state' IN ('submitted','delayed') THEN 'provider'
    WHEN message IS NOT NULL THEN 'accepted'
    WHEN done THEN 'stopped'
    ELSE 'pending' END AS state,
    (cancel_started OR cancellation_requested) AND (NOT done OR evidence_pending) AS cancelling
   FROM sample
 ), totals AS (
   SELECT family,state,cancelling,count(*) AS n FROM results GROUP BY family,state,cancelling
 )
 SELECT coalesce(jsonb_agg(jsonb_build_object('family',family,'state',state,'count',n,
  'cancelling',cancelling) ORDER BY family,state,cancelling),'[]') FROM totals);
END
$$;
REVOKE ALL ON FUNCTION mail.summary FROM PUBLIC;
GRANT USAGE ON SCHEMA mail TO p_staff;
GRANT EXECUTE ON FUNCTION mail.summary TO p_staff,p_identity;
END
$migration$;
