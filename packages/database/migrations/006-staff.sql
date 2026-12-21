DO $migration$
BEGIN
SET LOCAL lock_timeout='2s';
SET LOCAL search_path=pg_catalog,pg_temp;
CREATE ROLE p_staff LOGIN;
CREATE SCHEMA workforce;
GRANT USAGE ON SCHEMA workforce TO p_staff;
SET LOCAL search_path=workforce,pg_catalog,pg_temp;
CREATE TABLE principal (LIKE identity.principal INCLUDING ALL,
 owner boolean NOT NULL DEFAULT false, active boolean NOT NULL DEFAULT true);
CREATE UNIQUE INDEX single_owner ON principal(owner) WHERE owner;
CREATE TABLE session (LIKE identity.session INCLUDING ALL, FOREIGN KEY ("userId") REFERENCES principal);
CREATE TABLE claims (event uuid PRIMARY KEY);
CREATE TABLE policy (singleton boolean PRIMARY KEY CHECK(singleton),revision integer NOT NULL);
INSERT INTO policy VALUES(true,1);
CREATE TABLE role (
 id uuid PRIMARY KEY, label text NOT NULL UNIQUE, permissions jsonb NOT NULL CHECK(jsonb_typeof(permissions)='array')
);
CREATE TABLE resource (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), scope uuid NOT NULL REFERENCES pilot.owners,
 label text NOT NULL UNIQUE
);
CREATE TABLE assignment (
 role uuid REFERENCES role, staff text REFERENCES principal, resource uuid REFERENCES resource,
 PRIMARY KEY(staff,resource,role)
);
CREATE TABLE audit (
 sequence bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, actor text REFERENCES principal NOT NULL,
 operation uuid NOT NULL, action text NOT NULL, target uuid NOT NULL, scope uuid REFERENCES pilot.owners,
 reason text NOT NULL, outcome text NOT NULL, prior_revision integer NOT NULL, revision integer NOT NULL,
 intent jsonb NOT NULL, before_state jsonb, changed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(actor,operation)
);
CREATE TRIGGER keep_audit BEFORE UPDATE OR DELETE OR TRUNCATE ON audit FOR EACH STATEMENT EXECUTE FUNCTION pilot.protect_history();
GRANT SELECT ON principal,resource TO p_staff;
GRANT SELECT,INSERT,UPDATE,DELETE ON session TO p_staff;
GRANT SELECT,UPDATE(revision) ON policy TO p_staff;
GRANT SELECT,INSERT,UPDATE(label,permissions) ON role TO p_staff;
GRANT SELECT,INSERT,DELETE ON assignment TO p_staff;
GRANT INSERT ON claims TO p_staff;
GRANT SELECT,INSERT ON audit TO p_staff;
END
$migration$;
