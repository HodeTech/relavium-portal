-- Only the custodian can designate a catalog resource. A customer case is never global.
DO $migration$
BEGIN
SET LOCAL lock_timeout='2s';
SET LOCAL search_path=pg_catalog,pg_temp;
CREATE TABLE workforce.catalog_scope (
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 provisioned_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 provisioned_by name NOT NULL DEFAULT session_user,
 resource uuid NOT NULL UNIQUE REFERENCES workforce.resource
);
CREATE FUNCTION workforce.check_catalog_scope() RETURNS trigger LANGUAGE plpgsql
 SET search_path=pg_catalog,pg_temp AS $guard$
BEGIN
 IF NOT EXISTS (SELECT FROM workforce.resource r JOIN pilot.owners o USING(scope)
   WHERE r.id=NEW.resource AND o.owner_ref='catalog'
   AND NOT EXISTS (SELECT FROM identity.member WHERE scope=r.scope)) THEN
   RAISE EXCEPTION 'Dedicated catalog resource required' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END
$guard$;
REVOKE ALL ON FUNCTION workforce.check_catalog_scope() FROM PUBLIC;
CREATE TRIGGER check_scope BEFORE INSERT ON workforce.catalog_scope
 FOR EACH ROW EXECUTE FUNCTION workforce.check_catalog_scope();
CREATE TRIGGER keep_scope BEFORE UPDATE OR DELETE OR TRUNCATE ON workforce.catalog_scope
 FOR EACH STATEMENT EXECUTE FUNCTION pilot.protect_history();
CREATE TRIGGER keep_resource_scope BEFORE UPDATE OF scope ON workforce.resource
 FOR EACH ROW WHEN (OLD.scope IS DISTINCT FROM NEW.scope) EXECUTE FUNCTION pilot.protect_history();
CREATE TABLE workforce.sources (
 revision integer PRIMARY KEY CHECK(revision>0), raw text NOT NULL CHECK(octet_length(raw)<=65536),
 digest text NOT NULL UNIQUE CHECK(digest ~ '^[a-f0-9]{64}$'),
 received_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE workforce.catalog (
 version integer PRIMARY KEY CHECK(version>0), source integer NOT NULL REFERENCES workforce.sources,
 actor text NOT NULL, event text NOT NULL CHECK(event IN ('notification','poll','automatic','policy','recheck','approve','reject','suspend','resume','stage','restore','promote','discard')),
 operation uuid, UNIQUE(actor,operation),
 CHECK((operation IS NULL)=(event IN ('notification','poll','automatic','policy','recheck'))),
 body text NOT NULL CHECK(octet_length(body)<=16777216 AND
  (jsonb_typeof(body::jsonb)='object' AND (body::jsonb->>'version')::integer=version AND
   (body::jsonb->'source'->>'revision')::integer=source) IS TRUE),
 effective_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE workforce.comparison (
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 source integer NOT NULL REFERENCES workforce.sources,
 checked bigint NOT NULL CHECK(checked>0), missed integer NOT NULL CHECK(missed>=0)
);
CREATE TABLE workforce.reviews (
 actor text NOT NULL REFERENCES workforce.principal, operation uuid NOT NULL,
 intent jsonb NOT NULL, outcome text NOT NULL CHECK(outcome IN ('allowed','denied','conflict')),
 CHECK((intent->>'action'='catalog' AND intent->>'reason' IN ('access-review','case-review','training') AND
    (intent->>'operation')::uuid=operation AND (intent->>'resource')::uuid IS NOT NULL) IS TRUE),
 revision integer NOT NULL CHECK(revision>0), changed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(actor,operation)
);
ALTER TABLE workforce.catalog ADD FOREIGN KEY(actor,operation)
 REFERENCES workforce.reviews(actor,operation) DEFERRABLE INITIALLY DEFERRED;
CREATE TRIGGER keep_sources BEFORE UPDATE OR DELETE OR TRUNCATE ON workforce.sources
 FOR EACH STATEMENT EXECUTE FUNCTION pilot.protect_history();
CREATE TRIGGER keep_catalog BEFORE UPDATE OR DELETE OR TRUNCATE ON workforce.catalog
 FOR EACH STATEMENT EXECUTE FUNCTION pilot.protect_history();
CREATE TRIGGER keep_reviews BEFORE UPDATE OR DELETE OR TRUNCATE ON workforce.reviews
 FOR EACH STATEMENT EXECUTE FUNCTION pilot.protect_history();
GRANT SELECT ON workforce.catalog_scope TO p_staff;
GRANT SELECT,INSERT ON workforce.sources,workforce.catalog,workforce.reviews TO p_staff;
GRANT SELECT,INSERT,UPDATE ON workforce.comparison TO p_staff;
END
$migration$;
