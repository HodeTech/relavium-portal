DO $migration$
BEGIN
SET LOCAL lock_timeout='2s';
SET LOCAL search_path=pg_catalog,pg_temp;
CREATE TABLE workforce.preflight (
 sequence bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 version integer NOT NULL REFERENCES workforce.catalog,
 checked timestamptz NOT NULL DEFAULT clock_timestamp(),
 valid_until bigint NOT NULL,
 mismatch text[] NOT NULL
);
CREATE TRIGGER keep_preflight BEFORE UPDATE OR DELETE OR TRUNCATE ON workforce.preflight
 FOR EACH STATEMENT EXECUTE FUNCTION pilot.protect_history();
GRANT SELECT, INSERT ON workforce.preflight TO p_staff;
END
$migration$;
