DO $migration$
DECLARE t text;
BEGIN
SET LOCAL lock_timeout='2s';
SET LOCAL search_path=pg_catalog,pg_temp;
-- Only private merchant accounts have a binding. Existing 014 profiles remain local.
CREATE TABLE checkout.merchants (
 scope uuid PRIMARY KEY REFERENCES identity.member(scope),
 issuer text NOT NULL, customer text NOT NULL, version text NOT NULL,
 UNIQUE(issuer,customer), UNIQUE(scope,issuer)
);
CREATE TABLE checkout.methods (
 scope uuid NOT NULL, issuer text NOT NULL, method uuid NOT NULL, reference text,
 PRIMARY KEY(scope,method), UNIQUE(issuer,reference),
 FOREIGN KEY(scope,issuer) REFERENCES checkout.merchants(scope,issuer)
);
CREATE TABLE checkout.routes (
 scope uuid NOT NULL, id uuid NOT NULL, issuer text NOT NULL,
 product text NOT NULL, method uuid NOT NULL,
 PRIMARY KEY(scope,id), UNIQUE(scope,id,issuer),
 FOREIGN KEY(scope,issuer) REFERENCES checkout.merchants(scope,issuer),
 FOREIGN KEY(scope,method) REFERENCES checkout.methods(scope,method),
 FOREIGN KEY(scope,id) REFERENCES checkout.orders(scope,id)
);
CREATE TABLE checkout.links (
 scope uuid NOT NULL, id uuid NOT NULL, issuer text NOT NULL,
 kind text NOT NULL CHECK(kind IN ('session','submitted','payment','subscription','invoice')),
 reference text NOT NULL,
 PRIMARY KEY(scope,id,kind), UNIQUE(issuer,kind,reference),
 FOREIGN KEY(scope,id,issuer) REFERENCES checkout.routes(scope,id,issuer)
);
CREATE TABLE checkout.deliveries (
 position bigint GENERATED ALWAYS AS IDENTITY,
 scope uuid NOT NULL, id uuid, issuer text NOT NULL, delivery text NOT NULL,
 fingerprint text NOT NULL, event uuid NOT NULL, signal jsonb NOT NULL,
 PRIMARY KEY(issuer,delivery), UNIQUE(scope,event),
 FOREIGN KEY(scope,issuer) REFERENCES checkout.merchants(scope,issuer),
 FOREIGN KEY(scope,id,issuer) REFERENCES checkout.routes(scope,id,issuer)
);
CREATE INDEX merchant_unmatched ON checkout.deliveries(scope,(signal->>'payment')) WHERE id IS NULL;
CREATE INDEX merchant_inbox ON checkout.deliveries(scope,id);
FOREACH t IN ARRAY ARRAY['merchants','methods','routes','links','deliveries'] LOOP
 EXECUTE format('ALTER TABLE checkout.%I ENABLE ROW LEVEL SECURITY',t);
 EXECUTE format('ALTER TABLE checkout.%I FORCE ROW LEVEL SECURITY',t);
 EXECUTE format('CREATE POLICY scoped ON checkout.%I USING (checkout.bound(scope))',t);
 EXECUTE format('GRANT SELECT ON checkout.%I TO p_account,p_receipts',t);
 EXECUTE format('GRANT INSERT ON checkout.%I TO p_account',t);
END LOOP;
GRANT INSERT ON checkout.links TO p_receipts;
END
$migration$;
