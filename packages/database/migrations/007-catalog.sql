-- Only the custodian can designate a catalog resource. A customer case is never global.
DO $migration$
BEGIN
SET LOCAL lock_timeout='2s';
SET LOCAL search_path=pg_catalog,pg_temp;
CREATE TABLE workforce.catalog_scope (
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 resource uuid NOT NULL UNIQUE REFERENCES workforce.resource
);
CREATE TABLE workforce.sources (
 revision integer PRIMARY KEY CHECK(revision>0), raw text NOT NULL CHECK(octet_length(raw)<=65536),
 digest text NOT NULL UNIQUE CHECK(digest ~ '^[a-f0-9]{64}$'),
 received_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE workforce.catalog (
 version integer PRIMARY KEY CHECK(version>0), source integer NOT NULL REFERENCES workforce.sources,
 actor text NOT NULL, event text NOT NULL, body text NOT NULL,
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
 revision integer NOT NULL, changed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(actor,operation)
);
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
