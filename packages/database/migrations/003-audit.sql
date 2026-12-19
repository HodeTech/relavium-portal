SET LOCAL lock_timeout = '2s';
-- The original append-only records are the audit trail. Include pre-migration corrections.
CREATE VIEW pilot.correction_audit WITH (security_invoker=true) AS
 SELECT p.scope,p.actor,p.posted_at,p.operation,p.purpose AS action,p.reason,
        p.original AS target,p.posting AS result,'posted'::text AS outcome
 FROM pilot.postings p WHERE p.purpose='correction';
REVOKE ALL ON pilot.correction_audit FROM PUBLIC;
