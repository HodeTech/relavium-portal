DO $migration$
BEGIN
SET LOCAL lock_timeout = '2s';
-- The original append-only records are the audit trail. Include pre-migration corrections.
CREATE VIEW pilot.correction_audit WITH (security_invoker=true) AS
 SELECT p.scope,p.actor,p.posted_at,p.operation,p.purpose AS action,p.reason,
        p.original AS target,p.posting AS result,'posted'::text AS outcome,
        p.original_micro_usd,p.micro_usd AS correction_micro_usd
 FROM pilot.postings p WHERE p.purpose='correction';
REVOKE ALL ON pilot.correction_audit FROM PUBLIC;
-- Security-invoker access requires the columns referenced by the view.
-- Restrict those columns and their underlying rows to the reviewer's scope.
GRANT EXECUTE ON FUNCTION pilot.authorized TO p_audit;
GRANT SELECT (scope,actor,posted_at,operation,purpose,reason,original,posting,original_micro_usd,micro_usd)
  ON pilot.postings TO p_audit;
CREATE POLICY audit ON pilot.postings FOR SELECT TO p_audit
  USING (purpose='correction' AND pilot.authorized(scope,'p_audit'));
GRANT SELECT ON pilot.correction_audit TO p_audit;
END
$migration$;
