DO $migration$
BEGIN
SET LOCAL lock_timeout='2s';
SET LOCAL search_path=pg_catalog,pg_temp;
CREATE TABLE workforce.readback (
 sequence bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 version integer NOT NULL REFERENCES workforce.catalog,
 checked timestamptz NOT NULL DEFAULT clock_timestamp(),
 mismatch text[] NOT NULL
);
CREATE TRIGGER keep_readback BEFORE UPDATE OR DELETE OR TRUNCATE ON workforce.readback
 FOR EACH STATEMENT EXECUTE FUNCTION pilot.protect_history();
GRANT SELECT,INSERT ON workforce.readback TO p_staff;
END
$migration$;
