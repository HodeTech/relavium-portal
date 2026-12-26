DO $migration$
BEGIN
 SET LOCAL lock_timeout='2s';
 SET LOCAL search_path=pg_catalog,pg_temp;
 CREATE TABLE metering.decisions(
  scope uuid NOT NULL REFERENCES identity.member(scope),
  actor text NOT NULL REFERENCES workforce.principal(id),
  decision uuid NOT NULL, intent jsonb NOT NULL, effective bigint NOT NULL,
  PRIMARY KEY(actor,decision), CHECK(effective>0)
 );
 CREATE INDEX scoped_decisions ON metering.decisions(scope,effective);
 CREATE TRIGGER keep_decision BEFORE UPDATE OR DELETE OR TRUNCATE ON metering.decisions
  FOR EACH STATEMENT EXECUTE FUNCTION pilot.protect_history();
 ALTER TABLE metering.decisions ENABLE ROW LEVEL SECURITY;
 ALTER TABLE metering.decisions FORCE ROW LEVEL SECURITY;
 CREATE POLICY scoped ON metering.decisions USING(metering.bound(scope));
 GRANT SELECT,INSERT ON metering.decisions TO p_account,p_receipts,p_correct,p_worker;
 GRANT INSERT ON checkout.refusals TO p_receipts;

 -- Order state is mutable. Retain the local observation time for an as-of replay.
 CREATE TABLE checkout.closures(
  scope uuid NOT NULL, id uuid NOT NULL, observed bigint NOT NULL CHECK(observed>0),
  PRIMARY KEY(scope,id), FOREIGN KEY(scope,id) REFERENCES checkout.orders
 );
 CREATE TRIGGER keep_closure BEFORE UPDATE OR DELETE OR TRUNCATE ON checkout.closures
  FOR EACH STATEMENT EXECUTE FUNCTION pilot.protect_history();
 ALTER TABLE checkout.closures ENABLE ROW LEVEL SECURITY;
 ALTER TABLE checkout.closures FORCE ROW LEVEL SECURITY;
 CREATE POLICY scoped ON checkout.closures USING(checkout.bound(scope));
 GRANT SELECT,INSERT ON checkout.closures TO p_account,p_receipts;

 CREATE TABLE checkout.exceptions(
  scope uuid NOT NULL, id uuid NOT NULL, reference uuid NOT NULL, observed bigint NOT NULL,
  body jsonb NOT NULL, PRIMARY KEY(scope,reference,id,body), FOREIGN KEY(scope,id) REFERENCES checkout.orders
 );
 CREATE TRIGGER keep_exception BEFORE UPDATE OR DELETE OR TRUNCATE ON checkout.exceptions
  FOR EACH STATEMENT EXECUTE FUNCTION pilot.protect_history();
 ALTER TABLE checkout.exceptions ENABLE ROW LEVEL SECURITY;
 ALTER TABLE checkout.exceptions FORCE ROW LEVEL SECURITY;
 CREATE POLICY scoped ON checkout.exceptions USING(checkout.bound(scope));
 GRANT SELECT ON checkout.exceptions TO p_account,p_receipts;
 GRANT INSERT ON checkout.exceptions TO p_account;
-- The staff writer can test uniqueness without reading any financial payload.
 CREATE TABLE workforce.finance_refusals(
  actor text NOT NULL REFERENCES workforce.principal, operation uuid NOT NULL, kind text NOT NULL,
  resource uuid NOT NULL, revision integer NOT NULL, outcome text NOT NULL,
  reason text NOT NULL CHECK(reason IN ('authority','assignment','evidence')),
  observed timestamptz NOT NULL DEFAULT clock_timestamp(), PRIMARY KEY(actor,operation)
 );
 CREATE TRIGGER keep_finance_refusal BEFORE UPDATE OR DELETE OR TRUNCATE ON workforce.finance_refusals
  FOR EACH STATEMENT EXECUTE FUNCTION pilot.protect_history();
 GRANT SELECT,INSERT ON workforce.finance_refusals TO p_staff;
 CREATE FUNCTION workforce.finance_recorded(person text,op uuid) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT EXISTS(SELECT FROM metering.decisions WHERE actor=person AND decision=op)
 $$;
 REVOKE ALL ON FUNCTION workforce.finance_recorded(text,uuid) FROM PUBLIC;
 GRANT EXECUTE ON FUNCTION workforce.finance_recorded(text,uuid) TO p_staff;
END
$migration$;
