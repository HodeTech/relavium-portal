DO $migration$
DECLARE
 t text;
 open_states CONSTANT text[] := ARRAY['pending','review'];
 closed_states CONSTANT text[] := ARRAY['declined','paid','cancelled'];
BEGIN
SET LOCAL lock_timeout='2s';
SET LOCAL search_path=pg_catalog,pg_temp;
ALTER TABLE identity.member ADD COLUMN chosen_currency boolean NOT NULL DEFAULT false;
UPDATE identity.member SET chosen_currency=true WHERE currency<>'USD';
GRANT UPDATE(chosen_currency) ON identity.member TO p_identity;
CREATE SCHEMA checkout;
REVOKE ALL ON SCHEMA checkout FROM PUBLIC;
GRANT USAGE ON SCHEMA checkout TO p_account,p_receipts;
CREATE FUNCTION checkout.bound(target uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER
SET search_path=pg_catalog,pg_temp AS $$
 SELECT pilot.authorized(target,'p_account') OR pilot.authorized(target,'p_receipts')
$$;
CREATE FUNCTION checkout.owner(target uuid,sid text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,pg_temp AS $$
DECLARE member identity.member%ROWTYPE;
BEGIN
 IF NOT checkout.bound(target) THEN RAISE insufficient_privilege; END IF;
 SELECT * INTO STRICT member FROM identity.member WHERE scope=target AND active FOR UPDATE;
 IF sid IS NOT NULL THEN
   PERFORM FROM identity.session s WHERE s.id=sid AND s."userId"=member.principal
    AND s."expiresAt">clock_timestamp()
    AND NOT EXISTS(SELECT FROM identity.connection WHERE session_id=s.id) FOR SHARE;
   IF NOT FOUND THEN RETURN NULL; END IF;
 END IF;
 RETURN jsonb_build_object('language',member.language,'currency',member.currency,
   'chosen',member.chosen_currency,'revision',member.revision,'verify',member.sharing='verify');
END
$$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA checkout FROM PUBLIC;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA checkout TO p_account,p_receipts;

CREATE TABLE checkout.settings (
 scope uuid REFERENCES identity.member(scope),revision integer NOT NULL,body jsonb NOT NULL, actor text NOT NULL, operation uuid, intent jsonb, UNIQUE(scope,operation),
 PRIMARY KEY(scope,revision)
);
CREATE TABLE checkout.refusals (
 scope uuid REFERENCES identity.member(scope),operation uuid NOT NULL,intent jsonb NOT NULL,
 refused bigint NOT NULL,reason text NOT NULL,PRIMARY KEY(scope,operation)
);
CREATE TABLE checkout.orders (
 scope uuid REFERENCES identity.member(scope),id uuid NOT NULL, sequence integer NOT NULL,
 payment uuid NOT NULL,quote jsonb NOT NULL,state text NOT NULL DEFAULT 'pending',
 deferred boolean NOT NULL DEFAULT false, authorized bigint NOT NULL, observed bigint, captured bigint, serial integer NOT NULL DEFAULT 0, disputed boolean NOT NULL DEFAULT false,
 PRIMARY KEY(scope,id), UNIQUE(scope,payment), UNIQUE(scope,sequence),
 CHECK ((state='paid')=(captured IS NOT NULL))
);
-- The same open states must be valid and exclude a second checkout.
EXECUTE format('ALTER TABLE checkout.orders ADD CONSTRAINT orders_state_check CHECK (state = ANY(%L::text[]))',
               open_states || closed_states);
EXECUTE format('CREATE UNIQUE INDEX checkout_open ON checkout.orders(scope) WHERE state = ANY(%L::text[])',
               open_states);
CREATE INDEX checkout_month ON checkout.orders(scope,captured) WHERE state='paid';
CREATE TABLE checkout.evidence (
 scope uuid NOT NULL, event uuid NOT NULL, id uuid NOT NULL, body jsonb NOT NULL,
 PRIMARY KEY(scope,event), FOREIGN KEY(scope,id) REFERENCES checkout.orders
);
CREATE TABLE checkout.conflicts (
 scope uuid NOT NULL,event uuid NOT NULL,id uuid NOT NULL,body jsonb NOT NULL,observed bigint NOT NULL,
 PRIMARY KEY(scope,event,id,body), FOREIGN KEY(scope,id) REFERENCES checkout.orders
);
CREATE TABLE checkout.notices (
 scope uuid NOT NULL, id uuid NOT NULL, delivered boolean NOT NULL DEFAULT false,
 PRIMARY KEY(scope,id), FOREIGN KEY(scope,id) REFERENCES checkout.orders
);
FOREACH t IN ARRAY ARRAY['settings','refusals','orders','evidence','conflicts','notices'] LOOP
 EXECUTE format('ALTER TABLE checkout.%I ENABLE ROW LEVEL SECURITY',t);
 EXECUTE format('ALTER TABLE checkout.%I FORCE ROW LEVEL SECURITY',t);
 EXECUTE format('CREATE POLICY scoped ON checkout.%I USING (checkout.bound(scope))',t);
 EXECUTE format('GRANT SELECT ON checkout.%I TO p_account,p_receipts',t);
END LOOP;
GRANT INSERT ON checkout.settings,checkout.evidence,checkout.conflicts,checkout.notices TO p_account,p_receipts;
GRANT INSERT ON checkout.refusals,checkout.orders TO p_account;
GRANT UPDATE(state,captured,serial,disputed,observed,deferred) ON checkout.orders TO p_account,p_receipts;
GRANT UPDATE(delivered) ON checkout.notices TO p_account;
CREATE INDEX checkout_disputes ON checkout.orders(scope) WHERE disputed;
END
$migration$;
