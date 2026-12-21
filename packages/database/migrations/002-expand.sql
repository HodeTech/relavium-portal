DO $migration$
BEGIN
SET LOCAL lock_timeout = '2s';
ALTER TABLE pilot.outbox ADD COLUMN contract text NOT NULL DEFAULT 'pilot-1' CHECK(contract='pilot-1');
END
$migration$;
