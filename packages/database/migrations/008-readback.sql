DO $migration$
BEGIN
SET LOCAL lock_timeout='2s';
SET LOCAL search_path=pg_catalog,pg_temp;
CREATE TABLE workforce.readback (
 sequence bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 version integer NOT NULL REFERENCES workforce.catalog,
 checked timestamptz NOT NULL DEFAULT clock_timestamp(),
 valid_until bigint NOT NULL CHECK(valid_until>0),
 mismatch text[] NOT NULL CHECK(array_position(mismatch,NULL) IS NULL AND
 mismatch <@ ARRAY['catalog','portal','cli','gateway','paid','detail','search','families','count','missing','unpublished','stale','unexpected'])
);
CREATE INDEX ON workforce.readback(version,sequence DESC);
CREATE TRIGGER keep_readback BEFORE UPDATE OR DELETE OR TRUNCATE ON workforce.readback
 FOR EACH STATEMENT EXECUTE FUNCTION pilot.protect_history();
GRANT SELECT,INSERT ON workforce.readback TO p_staff;
END
$migration$;
