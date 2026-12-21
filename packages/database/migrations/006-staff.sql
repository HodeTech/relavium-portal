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
CREATE TABLE directory_history (
 revision integer PRIMARY KEY, actor text NOT NULL, target text NOT NULL REFERENCES principal,
 reason text NOT NULL, previous_active boolean NOT NULL, active boolean NOT NULL,
 previous_owner boolean NOT NULL, owner boolean NOT NULL, changed_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TRIGGER keep_directory_history BEFORE UPDATE OR DELETE OR TRUNCATE ON directory_history
 FOR EACH STATEMENT EXECUTE FUNCTION pilot.protect_history();
-- Directory updates and staff requests take the same policy lock first.
CREATE FUNCTION directory_revision() RETURNS trigger LANGUAGE plpgsql
SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 PERFORM revision FROM workforce.policy FOR UPDATE;
 RETURN NULL;
END
$$;
CREATE TRIGGER change_directory BEFORE UPDATE OF active,owner ON principal FOR EACH STATEMENT EXECUTE FUNCTION directory_revision();
CREATE FUNCTION end_staff_access() RETURNS trigger LANGUAGE plpgsql
SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 IF NEW.active AND EXISTS (SELECT FROM workforce.assignment WHERE staff=NEW.id) THEN
   RAISE EXCEPTION 'Remove assignments before reactivation' USING ERRCODE='55000';
 END IF;
 DELETE FROM workforce.session WHERE "userId"=NEW.id;
 WITH changed AS (UPDATE workforce.policy SET revision=revision+1 RETURNING revision)
 INSERT INTO workforce.directory_history(revision,actor,target,reason,previous_active,active,previous_owner,owner)
 SELECT revision,session_user,NEW.id,CASE WHEN OLD.owner<>NEW.owner THEN 'owner-change'
   WHEN NEW.active THEN 'reactivate' ELSE 'deactivate' END, OLD.active,NEW.active,OLD.owner,NEW.owner FROM changed;
 RETURN NEW;
END
$$;
CREATE TRIGGER end_staff_access AFTER UPDATE OF active,owner ON principal FOR EACH ROW
 WHEN (NEW.active IS DISTINCT FROM OLD.active OR NEW.owner IS DISTINCT FROM OLD.owner)
 EXECUTE FUNCTION end_staff_access();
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
