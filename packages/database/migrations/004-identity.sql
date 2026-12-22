-- Atomic expansion of the disposable writer. No permission on existing money tables.
DO $migration$
BEGIN
SET LOCAL lock_timeout='2s';
SET LOCAL search_path=pg_catalog,pg_temp;
CREATE ROLE p_identity LOGIN;
CREATE SCHEMA identity;
GRANT USAGE ON SCHEMA identity TO p_identity;
SET LOCAL search_path=identity,pg_catalog,pg_temp;

CREATE TABLE principal (
  id text PRIMARY KEY, email text NOT NULL UNIQUE CHECK(email=lower(email)),
  name text NOT NULL, image text, "emailVerified" boolean NOT NULL CHECK ("emailVerified"),
  "createdAt" timestamptz NOT NULL, "updatedAt" timestamptz NOT NULL
);
CREATE TABLE session (
  id text PRIMARY KEY, "userId" text NOT NULL REFERENCES principal, token text UNIQUE NOT NULL,
  "expiresAt" timestamptz NOT NULL, "createdAt" timestamptz NOT NULL, "updatedAt" timestamptz NOT NULL,
  "userAgent" text, "ipAddress" text
);
CREATE INDEX session_owner ON session("userId");
CREATE TABLE verification (
  id text PRIMARY KEY, identifier text NOT NULL UNIQUE, value text NOT NULL,
  "expiresAt" timestamptz NOT NULL, "createdAt" timestamptz NOT NULL, "updatedAt" timestamptz NOT NULL
);
CREATE TABLE account (
  id text PRIMARY KEY, "userId" text NOT NULL REFERENCES principal,
  "providerId" text NOT NULL CHECK ("providerId" IN ('github','google')), "accountId" text NOT NULL,
  "accessToken" text, "refreshToken" text, "idToken" text, "accessTokenExpiresAt" timestamptz,
  "refreshTokenExpiresAt" timestamptz, scope text, password text,
  CHECK (num_nonnulls("accessToken","refreshToken","idToken","accessTokenExpiresAt","refreshTokenExpiresAt",scope,password)=0),
  "createdAt" timestamptz NOT NULL DEFAULT now(), "updatedAt" timestamptz NOT NULL DEFAULT now(),
  active boolean NOT NULL DEFAULT true, UNIQUE("providerId","accountId")
);
CREATE UNIQUE INDEX one_active_link ON account("userId","providerId") WHERE active;
CREATE TABLE claims (event uuid PRIMARY KEY, accepted_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE challenge (email text NOT NULL, recovery boolean NOT NULL, sent timestamptz NOT NULL,
  invalidated boolean NOT NULL DEFAULT false, PRIMARY KEY(email,recovery));
GRANT UPDATE(active,"updatedAt") ON account TO p_identity;
GRANT INSERT ON claims TO p_identity;
GRANT SELECT,INSERT,UPDATE(sent,invalidated) ON challenge TO p_identity;
CREATE TABLE member (
  principal text PRIMARY KEY REFERENCES principal, scope uuid NOT NULL UNIQUE REFERENCES pilot.owners,
  plan text NOT NULL DEFAULT 'Free' CHECK(plan='Free'),
  language text NOT NULL CHECK(language IN ('en','tr')),
  currency text NOT NULL DEFAULT 'USD' CHECK(currency IN ('USD','TRY','EUR','GBP')),
  revision integer NOT NULL DEFAULT 1, first_success timestamptz,
  active boolean NOT NULL DEFAULT true, recoveries integer NOT NULL DEFAULT 0
);
-- A trusted local completion source is the only writer of first success.
CREATE ROLE p_completion LOGIN;
GRANT USAGE ON SCHEMA identity TO p_completion;
CREATE FUNCTION confirm_success(target uuid) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,pg_temp AS $$
BEGIN
  UPDATE identity.member SET first_success=clock_timestamp(), revision=revision+1
    WHERE scope=target AND first_success IS NULL;
  RETURN FOUND;
END
$$;
REVOKE ALL ON FUNCTION confirm_success(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION confirm_success(uuid) TO p_completion;
CREATE FUNCTION revoke_sessions() RETURNS trigger LANGUAGE plpgsql
SET search_path=pg_catalog,pg_temp AS $$
BEGIN
  DELETE FROM identity.session WHERE "userId"=NEW.principal;
  RETURN NEW;
END
$$;
REVOKE ALL ON FUNCTION revoke_sessions() FROM PUBLIC;
CREATE TRIGGER deactivate AFTER UPDATE OF active ON member FOR EACH ROW
  WHEN (NOT NEW.active) EXECUTE FUNCTION revoke_sessions();
CREATE FUNCTION enroll() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,pg_temp AS $$
BEGIN
  INSERT INTO pilot.owners(owner_ref,tenant,account,billing_owner)
    VALUES('owner-'||gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),gen_random_uuid())
    RETURNING scope INTO NEW.scope;
  RETURN NEW;
END
$$;
REVOKE ALL ON FUNCTION enroll() FROM PUBLIC;
CREATE TRIGGER enroll BEFORE INSERT ON member FOR EACH ROW EXECUTE FUNCTION enroll();
CREATE TABLE history (
 revision bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, changed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 actor text NOT NULL, target text NOT NULL, reason text NOT NULL, outcome text NOT NULL DEFAULT 'committed',
 prior_active boolean, active boolean NOT NULL
);
CREATE TRIGGER immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON history FOR EACH STATEMENT EXECUTE FUNCTION pilot.protect_history();
CREATE FUNCTION journal() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 IF TG_TABLE_NAME='account' THEN
  INSERT INTO identity.history(actor,target,reason,prior_active,active)
  VALUES(NEW."userId",NEW.id,CASE WHEN TG_OP='INSERT' THEN 'link' WHEN NEW.active THEN 'relink' ELSE 'unlink' END,OLD.active,NEW.active);
 ELSE
  INSERT INTO identity.history(actor,target,reason,prior_active,active)
  VALUES(CASE WHEN TG_OP='UPDATE' AND NEW.active IS DISTINCT FROM OLD.active THEN session_user::text ELSE NEW.principal END,
   NEW.scope::text,CASE WHEN TG_OP='INSERT' THEN 'enroll' WHEN OLD.recoveries<>NEW.recoveries THEN 'recover' ELSE 'membership' END,OLD.active,NEW.active);
 END IF;
 RETURN NEW;
END
$$;
REVOKE ALL ON FUNCTION journal() FROM PUBLIC;
CREATE TRIGGER linked AFTER INSERT OR UPDATE OF active ON account FOR EACH ROW EXECUTE FUNCTION journal();
CREATE TRIGGER membership AFTER INSERT OR UPDATE OF active,recoveries ON member FOR EACH ROW EXECUTE FUNCTION journal();
GRANT SELECT,INSERT ON principal,account TO p_identity;
GRANT SELECT,INSERT,UPDATE,DELETE ON session,verification TO p_identity;
GRANT SELECT,INSERT(principal,language),UPDATE(language,currency,revision,recoveries) ON member TO p_identity;
END
$migration$;
