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

 CREATE TABLE checkout.exceptions(
  scope uuid NOT NULL, id uuid NOT NULL, reference uuid NOT NULL, observed bigint NOT NULL,
  body jsonb NOT NULL, PRIMARY KEY(scope,reference), FOREIGN KEY(scope,id) REFERENCES checkout.orders
 );
 CREATE TRIGGER keep_exception BEFORE UPDATE OR DELETE OR TRUNCATE ON checkout.exceptions
  FOR EACH STATEMENT EXECUTE FUNCTION pilot.protect_history();
 ALTER TABLE checkout.exceptions ENABLE ROW LEVEL SECURITY;
 ALTER TABLE checkout.exceptions FORCE ROW LEVEL SECURITY;
 CREATE POLICY scoped ON checkout.exceptions USING(checkout.bound(scope));
 GRANT SELECT ON checkout.exceptions TO p_account,p_receipts;
 GRANT INSERT ON checkout.exceptions TO p_account;
END
$migration$;
