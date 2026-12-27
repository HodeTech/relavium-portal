DO $migration$
BEGIN
 SET LOCAL lock_timeout='2s';
 SET LOCAL search_path=pg_catalog,pg_temp;
 CREATE TABLE metering.decisions(
  scope uuid NOT NULL REFERENCES identity.member(scope),
  actor text NOT NULL REFERENCES workforce.principal(id),
  decision uuid NOT NULL, intent jsonb NOT NULL, effective bigint NOT NULL, response jsonb NOT NULL,
  PRIMARY KEY(actor,decision), CHECK(effective>0)
 );
 CREATE INDEX scoped_decisions ON metering.decisions(scope,effective);
 CREATE TRIGGER keep_decision BEFORE UPDATE OR DELETE OR TRUNCATE ON metering.decisions
  FOR EACH STATEMENT EXECUTE FUNCTION pilot.protect_history();
 ALTER TABLE metering.decisions ENABLE ROW LEVEL SECURITY;
 ALTER TABLE metering.decisions FORCE ROW LEVEL SECURITY;
 CREATE POLICY scoped ON metering.decisions USING(metering.bound(scope));
 GRANT SELECT ON metering.decisions TO p_account,p_receipts,p_correct,p_worker;
 GRANT INSERT ON checkout.refusals TO p_receipts;

 -- Order state is mutable. Retain the local observation time for an as-of replay.
 CREATE TABLE checkout.closures(
  scope uuid NOT NULL, id uuid NOT NULL, observed bigint NOT NULL CHECK(observed>0),
  PRIMARY KEY(scope,id), FOREIGN KEY(scope,id) REFERENCES checkout.orders
 );
 CREATE TRIGGER keep_closure BEFORE UPDATE OR DELETE OR TRUNCATE ON checkout.closures
  FOR EACH STATEMENT EXECUTE FUNCTION pilot.protect_history();
 ALTER TABLE checkout.closures ENABLE ROW LEVEL SECURITY;
 ALTER TABLE checkout.closures FORCE ROW LEVEL SECURITY;
 CREATE POLICY scoped ON checkout.closures USING(checkout.bound(scope));
 GRANT SELECT,INSERT ON checkout.closures TO p_account,p_receipts;

 CREATE TABLE checkout.exceptions(
  scope uuid NOT NULL, id uuid NOT NULL, reference uuid NOT NULL, observed bigint NOT NULL CHECK(observed>0),
  body jsonb NOT NULL, PRIMARY KEY(scope,reference,id,body), FOREIGN KEY(scope,id) REFERENCES checkout.orders
 );
 CREATE TRIGGER keep_exception BEFORE UPDATE OR DELETE OR TRUNCATE ON checkout.exceptions
  FOR EACH STATEMENT EXECUTE FUNCTION pilot.protect_history();
 ALTER TABLE checkout.exceptions ENABLE ROW LEVEL SECURITY;
 ALTER TABLE checkout.exceptions FORCE ROW LEVEL SECURITY;
 CREATE POLICY scoped ON checkout.exceptions USING(checkout.bound(scope));
 GRANT SELECT ON checkout.exceptions TO p_account,p_receipts;
 GRANT INSERT ON checkout.exceptions TO p_account;
 -- Scoped writers may retain only an authorized staff decision. The server
 -- supplies the live session separately, never as part of the stored payload.
 CREATE FUNCTION metering.record_decision(target uuid, sid text, item jsonb, stamp bigint, answer jsonb)
 RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 DECLARE person text:=item->>'actor'; op uuid:=(item->>'decisionId')::uuid;
   task text:=item#>>'{task,kind}';
   account_review CONSTANT boolean := task IN ('inspect','dismiss');
   permission CONSTANT text := CASE WHEN account_review THEN 'refund' ELSE task END;
 BEGIN
   IF item->>'action' IS DISTINCT FROM 'finance'
      OR item ? 'staffSession' OR coalesce(item->>'why','') NOT IN ('case-review','access-review','training')
      OR NOT (CASE
        WHEN account_review THEN pilot.authorized(target,'p_account')
        WHEN task='refund' THEN checkout.bound(target)
        WHEN task='correction' THEN pilot.authorized(target,'p_correct')
        WHEN task='goodwill' THEN pilot.authorized(target,'p_worker')
        ELSE false END)
      OR NOT EXISTS (
        SELECT FROM workforce.session s JOIN workforce.principal p ON p.id=s."userId"
        JOIN workforce.resource r ON r.id=(item->>'resource')::uuid AND r.scope=target
        JOIN workforce.policy g ON g.revision=(item->>'revision')::integer
        WHERE s.id=sid AND p.id=person AND p.active AND s."expiresAt">clock_timestamp()
        AND (p.owner OR EXISTS(SELECT FROM workforce.assignment a JOIN workforce.role w ON w.id=a.role
          WHERE a.staff=person AND a.resource=r.id AND w.permissions ? permission))
      ) THEN RETURN false; END IF;
   INSERT INTO metering.decisions(scope,actor,decision,intent,effective,response)
    VALUES(target,person,op,item,stamp,answer) ON CONFLICT DO NOTHING;
   RETURN FOUND;
 END
 $$;
 REVOKE ALL ON FUNCTION metering.record_decision(uuid,text,jsonb,bigint,jsonb) FROM PUBLIC;
 GRANT EXECUTE ON FUNCTION metering.record_decision(uuid,text,jsonb,bigint,jsonb) TO p_account,p_receipts,p_correct,p_worker;

 -- An externally disproved signal can be closed with its own staff receipt.
 -- A permanent contradictory settlement in orders.disputed stays quarantined.
 CREATE INDEX exception_order ON checkout.exceptions(scope,id,reference);
 CREATE UNIQUE INDEX dismissal ON metering.decisions(scope,(intent#>>'{task,reference}'))
  WHERE intent#>>'{task,kind}'='dismiss';
 CREATE UNIQUE INDEX dismissal_proof ON metering.decisions(scope,(intent#>>'{task,evidence}'))
  WHERE intent#>>'{task,kind}'='dismiss';
 CREATE FUNCTION checkout.contested(target uuid,ord uuid,cutoff bigint DEFAULT NULL)
 RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT EXISTS (
   SELECT FROM checkout.exceptions e WHERE e.scope=target AND e.id=ord AND (cutoff IS NULL OR e.observed<cutoff)
    AND NOT EXISTS (
     SELECT FROM metering.decisions d WHERE d.scope=e.scope AND d.intent#>>'{task,kind}'='dismiss'
      AND d.intent#>>'{task,reference}'=e.reference::text AND d.intent#>>'{task,order}'=e.id::text
      AND d.response->'signal'=e.body
      AND (cutoff IS NULL OR d.effective<cutoff)
    )
  )
 $$;
 REVOKE ALL ON FUNCTION checkout.contested(uuid,uuid,bigint) FROM PUBLIC;
 GRANT EXECUTE ON FUNCTION checkout.contested(uuid,uuid,bigint) TO p_account,p_receipts;
 -- The staff writer can test uniqueness without reading any financial payload.
 CREATE TABLE workforce.finance_refusals(
  actor text NOT NULL REFERENCES workforce.principal, operation uuid NOT NULL, kind text NOT NULL,
  resource uuid NOT NULL, revision integer NOT NULL CHECK(revision>0), outcome text NOT NULL,
  CHECK(kind IN ('inspect','dismiss','refund','goodwill','correction')),
  CHECK((outcome='denied' AND reason IN ('authority','assignment')) OR (outcome='conflict' AND reason='evidence')),
  reason text NOT NULL CHECK(reason IN ('authority','assignment','evidence')),
  observed timestamptz NOT NULL DEFAULT clock_timestamp(), PRIMARY KEY(actor,operation)
 );
 CREATE TRIGGER keep_finance_refusal BEFORE UPDATE OR DELETE OR TRUNCATE ON workforce.finance_refusals
  FOR EACH STATEMENT EXECUTE FUNCTION pilot.protect_history();
 GRANT SELECT,INSERT ON workforce.finance_refusals TO p_staff;
 CREATE FUNCTION workforce.finance_recorded(person text,op uuid) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT EXISTS(SELECT FROM metering.decisions WHERE actor=person AND decision=op)
 $$;
 REVOKE ALL ON FUNCTION workforce.finance_recorded(text,uuid) FROM PUBLIC;
 GRANT EXECUTE ON FUNCTION workforce.finance_recorded(text,uuid) TO p_staff;
END
$migration$;
