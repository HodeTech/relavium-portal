import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import postgres from "postgres";
import { z } from "zod";

import { deliver, receiveConfirmed } from "../packages/database/src/index.ts";
import { environment } from "./environment.ts";
import { fixtures, supplement } from "./fixtures/examples.ts";
import { rehearsal } from "./fixtures/lab.ts";
import { observed } from "./fixtures/observed.ts";
import { legacy } from "./fixtures/outbox-v1.ts";

const config = environment();
const connections: postgres.Sql[] = [];
function connect(username: string, max = 1, database = "postgres") {
  const db = postgres({
    host: config.socket,
    username,
    database,
    max,
    onnotice: () => {},
  });
  connections.push(db);
  return db;
}
const root = connect("pilot");
const account = connect("account_a"),
  other = connect("account_b"),
  staff = connect("correct_a"),
  reviewer = connect("audit_a"),
  input = connect("receipts_a", 2);
const worker = connect("worker_a", 2),
  gateway = connect("gateway_a", 2);
const example = fixtures.examples.find(
  (x) => x.body.kind === "payment" && x.body.state === "confirmed",
);
const order = fixtures.examples.find(
  (x) => x.body.kind === "order" && x.body.order === "order-a",
)?.body;
if (example?.body.kind !== "payment" || order?.kind !== "order") assert.fail();
const subscription = example.body;
const funding = {
  owner: "owner-a",
  operation: "prepay-a",
  order: "funding-a",
  quote: "funding-quote-a",
  amountUSD: "1.000000",
};
const authorized = { ...funding, kind: "prepaid", consent: "pay-only" };
const payment = { ...example.body, ...funding, payment: "funds-a", event: "funds-confirmed" };
assert.deepEqual(supplement.prepayment.order, authorized);
assert.deepEqual(supplement.prepayment.event.body, payment);
const clock = Date.parse(example.asOf);
const encode = (value: unknown) => new TextEncoder().encode(JSON.stringify(value));
const receipt = (body: unknown) => encode({ ...example, body });
const uuid = z.uuid();
const denied = { code: "42501" };
const missing = { code: "P0002" };
const unavailable = { code: "P0001", message: "unavailable" };
const conflict = { code: "P0001", message: "conflict" };
function migration(name: string) {
  return readFileSync(`packages/database/migrations/${name}.sql`, "utf8");
}
async function migrate(name: string, abort = false) {
  const file = migration(name);
  await root.begin(async (tx) => {
    await tx.unsafe(file).simple();
    if (abort) throw new Error("simulated interruption");
  });
}
async function seed(key: string) {
  const owner = `owner-${key}`;
  const scope = uuid.parse(
    (
      await root`insert into pilot.owners(owner_ref,tenant,account,billing_owner) values(${owner},gen_random_uuid(),gen_random_uuid(),gen_random_uuid()) returning scope`
    )[0]?.scope,
  );
  await root`insert into pilot.devices(scope) values(${scope})`;
  for (const service of ["account", "receipts", "worker", "gateway", "correct", "audit"]) {
    const name = `${service}_${key}`;
    const purpose = `p_${service}`;
    await root`create role ${root(name)} login in role ${root(purpose)}`;
    await root`insert into pilot.authority(scope,principal,purpose) values(${scope},${name},${purpose})`;
  }
}
async function count(db: postgres.Sql, table: string) {
  return Number((await db`select count(*) as n from pilot.${db(table)}`)[0]?.n);
}
async function balance(db: postgres.Sql) {
  return String((await db`select sum(micro_usd) as total from pilot.postings`)[0]?.total);
}
async function bootstrap() {
  const file = migration("001-scope");
  const interrupted = file.replace(
    "CREATE TABLE authority",
    "RAISE EXCEPTION 'interrupted bootstrap'; CREATE TABLE authority",
  );
  await assert.rejects(root.unsafe(interrupted).simple(), {
    code: "P0001",
    message: "interrupted bootstrap",
  });
  assert.equal(
    (
      await root`select to_regnamespace('pilot') is null and to_regrole('p_effect') is null as clean`
    )[0]?.clean,
    true,
  );
  const fresh = { code: "55000", message: "fresh disposable cluster required" };
  for (const ddl of [
    "create role occupied login",
    "create role occupied nologin bypassrls",
    "create role occupied superuser",
    "create function pg_catalog.occupied() returns integer language sql as 'select 1'",
    "create table public.occupied(id int)",
    "create type public.occupied as enum ('demo')",
    "create function public.occupied() returns integer language sql as 'select 1'",
  ]) {
    await assert.rejects(
      root.begin(async (tx) => {
        await tx.unsafe(ddl);
        await tx.unsafe(file).simple();
      }),
      fresh,
    );
  }
  await assert.rejects(migrate("001-scope", true), /simulated interruption/);
  await migrate("001-scope");
  await assert.rejects(migrate("001-scope"), fresh);
  await root`create database second`;
  const second = connect("pilot", 1, "second");
  await assert.rejects(second.unsafe(file).simple(), fresh);
  assert.equal((await second`select to_regnamespace('pilot') is null as clean`)[0]?.clean, true);
}

async function verifyDefiners(db: postgres.Sql | postgres.TransactionSql) {
  const memberships = await db`select from pg_auth_members where roleid='p_effect'::regrole`;
  assert.equal(memberships.length, 0, "effect owner must have no members");
  const functions = await db`select proname, pg_get_userbyid(proowner) as owner,
    proconfig @> array['search_path=pg_catalog, pilot, pg_temp'] as pinned
    from pg_proc where pronamespace='pilot'::regnamespace and prosecdef order by proname`;
  assert.deepEqual(
    functions.map((f) => f.proname),
    ["authorized", "consume", "correct", "deliver", "receive", "require_scope"],
  );
  for (const fn of functions) {
    assert.equal(fn.owner, "p_effect");
    assert.equal(fn.pinned, true, "untrusted search path");
  }
}

async function verifyBinding(purchase: string) {
  const scope = uuid.parse((await account`select scope from pilot.owners`)[0]?.scope);
  // Extra memberships must fail closed, including a mistaken effect-role grant.
  await root`grant p_account to worker_a`;
  assert.equal(await count(worker, "invoices"), 0);
  await root`revoke p_account from worker_a`;
  await assert.rejects(worker`set role p_effect`, denied);
  await assert.rejects(worker`alter function pilot.deliver reset all`, denied);
  await root`grant p_effect to worker_a,receipts_a`;
  await assert.rejects(verifyDefiners(root), /effect owner must have no members/);
  await assert.rejects(
    worker`insert into pilot.postings(scope,purchase,purpose,operation,micro_usd,reason)
      values(${scope},${purchase},'fund','direct',1,'confirmed')`,
    denied,
  );
  await assert.rejects(
    input`insert into pilot.purchases(scope,external_id,order_id,operation,micro_usd)
      values(${scope},'direct','direct','direct',1)`,
    denied,
  );
  await root`revoke p_effect from worker_a,receipts_a`;
}

async function verifyPrivileges() {
  const tables = await root`select relname,relrowsecurity,relforcerowsecurity from pg_class
    where relnamespace='pilot'::regnamespace and relkind='r' order by relname`;
  assert.deepEqual(
    tables.map((t) => t.relname),
    [
      "access_history",
      "authority",
      "delivered",
      "devices",
      "invoices",
      "outbox",
      "owners",
      "postings",
      "purchases",
      "receipts",
    ],
  );
  assert.ok(tables.every((t) => t.relrowsecurity && t.relforcerowsecurity));
  const policies = await root`select policyname,with_check from pg_policies
    where schemaname='pilot' and tablename='postings' and roles='{p_effect}' order by policyname`;
  assert.deepEqual(
    policies.map((p) => p.policyname),
    ["correction", "funding", "usage"],
  );
  for (const [i, purpose, role] of [
    [0, "correction", "p_correct"],
    [1, "fund", "p_worker"],
    [2, "usage", "p_gateway"],
  ] as const) {
    const check = z.string().parse(policies[i]?.with_check);
    assert.ok(check.includes(`purpose = '${purpose}'`));
    assert.ok(check.includes(`authorized(scope, '${role}'`));
  }
  assert.equal(
    (
      await root`select not rolcanlogin and not rolsuper and not rolbypassrls
      and not exists (select from pg_auth_members where roleid=pg_roles.oid) as isolated
      from pg_roles where rolname='p_effect'`
    )[0]?.isolated,
    true,
  );
  const roles = [
    [account, ["authorized"]],
    [reviewer, ["authorized"]],
    [input, ["receive"]],
    [worker, ["authorized", "deliver"]],
    [gateway, ["consume"]],
    [staff, ["correct"]],
  ] as const;
  for (const [db, expected] of roles) {
    const allowed = await db`select proname from pg_proc where pronamespace='pilot'::regnamespace
      and has_function_privilege(oid, 'EXECUTE') order by proname`;
    assert.deepEqual(
      allowed.map((f) => f.proname),
      expected,
    );
    await assert.rejects(db`select pilot.require_scope('p_account')`, denied);
    await assert.rejects(db`select * from pilot.authority`, denied);
    await assert.rejects(db`select * from pilot.access_history`, denied);
    await assert.rejects(db`truncate pilot.postings`, denied);
  }
  for (const db of [worker, input, gateway, staff]) {
    await assert.rejects(db`select * from pilot.purchases`, denied);
    await assert.rejects(db`select posting from pilot.postings`, denied);
    await assert.rejects(db`insert into pilot.postings default values`, denied);
  }
  for (const column of ["actor", "device", "reason", "rate"]) {
    await assert.rejects(account`select ${account(column)} from pilot.postings`, denied);
  }
  const view =
    await root`select pg_get_userbyid(relowner) as owner, reloptions @> array['security_invoker=true'] as invoker
    from pg_class where oid='pilot.correction_audit'::regclass`;
  assert.equal(view[0]?.owner, "pilot");
  assert.equal(view[0]?.invoker, true);
  assert.equal(
    (await reviewer`select rolsuper from pg_roles where rolname=current_user`)[0]?.rolsuper,
    false,
  );
  assert.equal((await reviewer`select actor from pilot.correction_audit`)[0]?.actor, "correct_a");
  assert.equal(await count(reviewer, "postings"), 1);
  assert.equal(await count(connect("audit_b"), "correction_audit"), 0);
  assert.equal(
    (await reviewer`select posting from pilot.postings where purpose<>'correction'`).length,
    0,
  );
  for (const column of ["purchase", "rate", "device", "attempt"])
    await assert.rejects(reviewer`select ${reviewer(column)} from pilot.postings`, denied);
  const trail = await reviewer`select * from pilot.correction_audit
    where actor='correct_a' and operation='fix-a' and action='correction' and outcome='posted'
    and reason='wrong-rate' and posted_at is not null`;
  assert.equal(trail.length, 1);
  const row = trail[0];
  assert.ok(row);
  assert.equal(row.original_micro_usd, "-1000000");
  assert.equal(row.correction_micro_usd, "125000");
  // A separate account read verifies the actual link without bypassing either role's scope.
  const link = await account`select from pilot.postings p join pilot.postings c
    on p.scope=c.scope and c.original=p.posting and p.purchase=c.purchase
    where p.scope=${row.scope} and p.posting=${row.target} and c.posting=${row.result}
    and p.purpose='usage' and p.micro_usd=${row.original_micro_usd}
    and c.purpose='correction' and c.micro_usd=${row.correction_micro_usd}`;
  assert.equal(link.length, 1);
  await assert.rejects(reviewer`delete from pilot.correction_audit`, denied);
  await root`update pilot.authority set active=false where principal='audit_a'`;
  assert.equal(await count(reviewer, "correction_audit"), 0);
  await root`update pilot.authority set active=true where principal='audit_a'`;
  assert.equal(await count(reviewer, "correction_audit"), 1);
}

// Wait for the actual database lock graph. The deadline bounds failures only.
async function waitForLocks(tx: postgres.TransactionSql, principal: string, count: number) {
  const limit = AbortSignal.timeout(5000);
  while (!limit.aborted) {
    await tx`select pg_stat_clear_snapshot()`;
    const blocked = await tx`select pid from pg_stat_activity where usename=${principal}
      and cardinality(pg_blocking_pids(pid))>0`;
    if (blocked.length === count) return;
  }
  assert.fail("expected concurrent sessions did not block");
}

// Hold the revocation uncommitted until PostgreSQL confirms that the competing
// effect is waiting on our transaction. Then require a fresh authority check.
async function revokeDuring(principal: string, action: () => Promise<unknown>) {
  let result: Promise<PromiseSettledResult<unknown>[]> | undefined;
  await root.begin(async (tx) => {
    await tx`update pilot.authority set active=false where principal=${principal}`;
    result = Promise.allSettled([action()]);
    await waitForLocks(tx, principal, 1);
  });
  assert.ok(result);
  const [effect] = await result;
  assert.equal(effect?.status, "rejected");
  assert.equal(effect.reason.code, denied.code);
  await root`update pilot.authority set active=true where principal=${principal}`;
}

// Hold the first batch at the authority row until all eight sessions have arrived.
async function overlapCorrections<T>(batch: () => Promise<T>) {
  let pending: Promise<T> | undefined;
  await root.begin(async (tx) => {
    await tx`select from pilot.authority where principal='correct_stress' for update`;
    pending = batch();
    await waitForLocks(tx, "correct_stress", 8);
  });
  assert.ok(pending);
  return pending;
}

async function stressCorrections() {
  await seed("stress");
  const reader = connect("account_stress");
  const stress = { owner: "owner-stress", amountUSD: "0.000100" };
  const lot = await receiveConfirmed(
    connect("receipts_stress"),
    stress.owner,
    receipt({ ...payment, ...stress }),
    { ...authorized, ...stress },
    clock,
  );
  const delivery = connect("worker_stress");
  assert.ok(await deliver(delivery, (await legacy(delivery)).event));
  const device = uuid.parse((await reader`select device from pilot.devices`)[0]?.device);
  const spend = connect("gateway_stress");
  const writers = connect("correct_stress", 8);
  const ids = new Set<string>();
  let refused = 0;
  for (let i = 0; i < 100; i++) {
    const op = `use-${i}`;
    const attempt = `attempt-${i}`;
    const usage =
      await spend`select pilot.consume(${device},${lot},${op},${attempt},'rate',1) as id`;
    const target = uuid.parse(usage[0]?.id);
    const fix = (key: string) =>
      writers`select pilot.correct(${target},${key},1,'wrong-rate') as id`;
    const batch = () => Promise.all(Array.from({ length: 8 }, () => fix(`fix-${i}`)));
    const replies = await (i === 0 ? overlapCorrections(batch) : batch());
    const id = uuid.parse(replies[0]?.[0]?.id);
    assert.ok(replies.every((rows) => rows[0]?.id === id));
    ids.add(id);
    const conflicts = [assert.rejects(fix(`other-${i}`), conflict)];
    if (i > 0) conflicts.push(assert.rejects(fix(`fix-${i - 1}`), conflict));
    await Promise.all(conflicts);
    refused += conflicts.length;
  }
  assert.equal(ids.size, 100);
  assert.equal(refused, 199);
  assert.equal(await count(connect("audit_stress"), "correction_audit"), 100);
  assert.equal(await balance(reader), "100");
  assert.equal(await balance(account), "125000");
  console.log(
    "800 correction calls, 100 results, 100 second corrections and 99 mismatched retries refused",
  );
}

async function setup() {
  await bootstrap();
  await seed("a");
  await seed("b");
  await assert.rejects(
    root`insert into pilot.owners(owner_ref,tenant,account,billing_owner)
    select 'other-owner',tenant,account,gen_random_uuid() from pilot.owners limit 1`,
    { code: "23505" },
  );
  await assert.rejects(
    root`insert into pilot.authority(principal,purpose,scope)
    select 'account_a','p_account',scope from pilot.owners where owner_ref='owner-b'`,
    { code: "23505" },
  );

  await assert.rejects(
    root`insert into pilot.owners(owner_ref,tenant,account,billing_owner)
      select 'other-owner',tenant,gen_random_uuid(),billing_owner from pilot.owners where owner_ref='owner-a'`,
    { code: "23505" },
  );
  const receive = (payload: unknown) =>
    receiveConfirmed(input, "owner-a", receipt(payload), authorized, clock);
  const receiveB = (db: postgres.Sql) =>
    receiveConfirmed(
      db,
      "owner-b",
      receipt({ ...payment, owner: "owner-b" }),
      { ...authorized, owner: "owner-b" },
      clock,
    );
  for (const change of [
    { owner: "owner-b" },
    { state: "failed" },
    { state: "pending" },
    { state: "reversed" },
    { quote: "other" },
    { order: "order-other" },
    { amountUSD: "2.000000" },
    { operation: "buy-c" },
    { occurred: "2026-12-19T14:00:01Z" },
  ])
    await assert.rejects(receive({ ...payment, ...change }), /Unconfirmed payment/);
  // A confirmed subscription order must never fund a spendable lot.
  await assert.rejects(
    receiveConfirmed(input, "owner-a", receipt(subscription), order, clock),
    /Unconfirmed payment/,
  );
  const valid = receipt(payment);
  for (const invalid of [
    { ...authorized, consent: "withdraw-only" },
    { ...order, ...funding },
  ])
    await assert.rejects(
      receiveConfirmed(input, "owner-a", valid, invalid, clock),
      /Unconfirmed payment/,
    );
  for (const invalid of [
    new Uint8Array(8193),
    new Uint8Array([255]),
    new TextEncoder().encode(new TextDecoder().decode(valid).replace("{", '{"asOf":null,')),
  ])
    await assert.rejects(
      receiveConfirmed(input, "owner-a", invalid, authorized, clock),
      /Unconfirmed payment/,
    );
  for (const time of [Number.NaN, clock - 1, Date.parse("2026-12-19T14:05:00Z")])
    await assert.rejects(
      receiveConfirmed(input, "owner-a", valid, authorized, time),
      /Unconfirmed payment/,
    );
  await assert.rejects(receiveB(input), denied);
  await revokeDuring("receipts_a", () => receive(payment));
  await assert.rejects(
    input.begin(
      "isolation level repeatable read",
      (tx) =>
        tx`select pilot.receive('owner-a','funding-a','event','funds-a','prepay-a',1000000,now())`,
    ),
    denied,
  );
  assert.equal(await count(root, "receipts"), 0);
  const [a, replay, b] = await Promise.all([
    receiveConfirmed(
      input,
      "owner-a",
      encode(supplement.prepayment.event),
      supplement.prepayment.order,
      clock,
    ),
    receiveConfirmed(
      input,
      "owner-a",
      encode({ ...example, asOf: "2026-12-19T14:01:00Z", body: { ...payment, event: "event-b" } }),
      authorized,
      clock + 60000,
    ),
    receiveB(connect("receipts_b")),
  ]);
  assert.equal(a, replay);
  assert.notEqual(a, b);
  assert.equal(await receive(payment), a);
  await assert.rejects(receive({ ...payment, occurred: "2026-12-19T13:58:00Z" }), conflict);
  // Also exercise durable deduplication independently of adapter-level order verification.
  await assert.rejects(
    input`select pilot.receive('owner-a','other','event-c','funds-a','prepay-a',1000000,now())`,
    conflict,
  );
  await assert.rejects(
    input`select pilot.receive('owner-a','funding-a','event-c','funds-a','prepay-a',2000000,now())`,
    conflict,
  );
  await assert.rejects(
    input`select pilot.receive('owner-a','order-c',${payment.event},'payment-c','buy-c',1000000,now())`,
    conflict,
  );
  assert.equal(await count(root, "receipts"), 3);
  assert.equal(await count(account, "invoices"), 1);
  assert.equal(await count(other, "invoices"), 1);
  assert.equal(await count(worker, "outbox"), 1);
  const before = await legacy(worker);
  await assert.rejects(migrate("002-expand", true), /simulated interruption/);
  await assert.rejects(root`select contract from pilot.outbox`, { code: "42703" });
  await worker.begin(async (tx) => {
    await tx`select event from pilot.outbox`;
    await assert.rejects(migrate("002-expand"), {
      code: "55P03",
      message: "canceling statement due to lock timeout",
    });
  });
  assert.deepEqual(await legacy(worker), before);
  await migrate("002-expand");
  assert.deepEqual(await legacy(worker), before);
  assert.equal((await worker`select contract from pilot.outbox`)[0]?.contract, "pilot-1");
  const device = uuid.parse((await account`select device from pilot.devices`)[0]?.device);
  const foreign = uuid.parse((await other`select device from pilot.devices`)[0]?.device);
  await account`select set_config('app.owner','other',false)`;
  assert.equal((await account`select purchase from pilot.purchases where purchase=${b}`).length, 0);
  assert.equal((await account`select purchase from pilot.purchases`)[0]?.purchase, a);
  await assert.rejects(account`set role p_worker`, { code: "42501" });
  assert.equal(
    (await account`select has_database_privilege(current_database(),'TEMP') as temp`)[0]?.temp,
    false,
  );
  await verifyDefiners(root);
  await assert.rejects(
    root.begin(async (tx) => {
      await tx`alter function pilot.authorized reset all`;
      await verifyDefiners(tx);
    }),
    /untrusted search path/,
  );
  await verifyBinding(a);
  const job = (await legacy(worker)).event;
  await assert.rejects(
    worker.begin("isolation level repeatable read", (tx) => tx`select pilot.deliver(${job})`),
    denied,
  );
  await assert.rejects(deliver(account, job), denied);
  await assert.rejects(deliver(connect("worker_b"), job), missing);
  await revokeDuring("worker_a", () => deliver(worker, job));
  await assert.rejects(
    worker.begin(async (tx) => {
      await tx`select pilot.deliver(${job})`;
      throw new Error("interrupted delivery");
    }),
    /interrupted delivery/,
  );
  assert.equal(await count(worker, "delivered"), 0);
  assert.equal(await count(account, "postings"), 0);
  const minute = Date.UTC(2026, 11, 19);
  const blocked = Promise.withResolvers<never>();
  const started = Promise.withResolvers<void>();
  let now = minute;
  const exporter = observed(() => now, {
    environment: rehearsal.environment,
    accept: () => {
      started.resolve();
      // This receiver never acknowledges, even if the worker times out.
      return blocked.promise;
    },
  });
  const gauges = { reservationAgeMs: 0, paymentLagMs: 0, releaseDrift: false };
  await exporter.pulse(gauges);
  await exporter.lab.provider({ parts: 1, result: "complete" }).bytes();
  now += 60000;
  assert.ok((await exporter.pulse(gauges))?.queued);
  const pending = exporter.tick();
  await Promise.race([started.promise, pending.then(() => assert.fail("receiver did not start"))]);
  assert.equal(await count(account, "invoices"), 1);
  assert.equal((await exporter.account.request("/health/ready")).status, 200);
  assert.equal((await exporter.ingress.request("/health/ready")).status, 200);
  const simulated = exporter.lab.provider({ parts: 1, result: "complete" });
  assert.equal(simulated.status, 200);
  await simulated.bytes();
  const results = await Promise.all([deliver(worker, job), deliver(worker, job)]);
  assert.deepEqual(results.sort(), [false, true]);
  assert.equal(await balance(account), "1000000");
  assert.equal(exporter.status().buffered, 1);
  blocked.reject(new Error("synthetic"));
  await pending;
  const use = (id: string, lot: string, op: string, amount: number, physical = `attempt-${op}`) =>
    gateway`select pilot.consume(${id},${lot},${op},${physical},'price-a',${amount}) as id`;
  await assert.rejects(use(foreign, a, "other", 1), denied);
  await assert.rejects(use(device, b, "other", 1), unavailable);
  await revokeDuring("gateway_a", () => use(device, a, "revoked", 1));
  await assert.rejects(
    gateway.begin(
      "isolation level repeatable read",
      (tx) => tx`select pilot.consume(${device},${a},'other','attempt-a','price-a',1)`,
    ),
    denied,
  );
  const race = await Promise.allSettled(["op-a", "op-b"].map((op) => use(device, a, op, 1000000)));
  assert.equal(race.filter((x) => x.status === "fulfilled").length, 1);
  const failures = race.filter((x) => x.status === "rejected");
  assert.equal(failures.length, 1);
  assert.equal(failures[0]?.reason.code, unavailable.code);
  assert.equal(failures[0]?.reason.message, unavailable.message);
  const usage = (
    await account`select posting,operation from pilot.postings where purpose='usage'`
  )[0];
  const op = z.string().parse(usage?.operation);
  const posting = uuid.parse(usage?.posting);
  assert.equal((await use(device, a, op, 1000000))[0]?.id, posting);
  await assert.rejects(use(device, a, op, 1), conflict);
  await assert.rejects(use(device, a, "different", 1000000, `attempt-${op}`), conflict);
  const second = uuid.parse(
    (
      await root`insert into pilot.devices(scope) select scope from pilot.devices where device=${device} returning device`
    )[0]?.device,
  );
  await assert.rejects(use(second, a, op, 1000000), conflict);
  assert.equal(await balance(account), "0");
  const correct = (db: postgres.Sql, n: number) =>
    db`select pilot.correct(${posting},'fix-a',${n},'wrong-rate') as id`;
  await assert.rejects(
    staff.begin(
      "isolation level repeatable read",
      (tx) => tx`select pilot.correct(${posting},'fix-a',1,'wrong-rate')`,
    ),
    denied,
  );
  await assert.rejects(correct(account, 1), denied);
  await assert.rejects(correct(connect("correct_b"), 1), missing);
  await assert.rejects(correct(staff, 1000001), missing);
  await revokeDuring("correct_a", () => correct(staff, 1));
  await assert.rejects(
    staff.begin(async (tx) => {
      await tx`select pilot.correct(${posting},'rolled-back',1,'wrong-rate')`;
      throw new Error("rolled back");
    }),
    /rolled back/,
  );
  assert.equal(await balance(account), "0");
  assert.equal(await count(account, "postings"), 2);
  const corrections = await Promise.all([
    correct(staff, 125000),
    correct(connect("correct_a"), 125000),
  ]);
  await assert.rejects(migrate("003-audit", true), /simulated interruption/);
  await assert.rejects(root`select * from pilot.correction_audit`, { code: "42P01" });
  await account.begin(async (tx) => {
    await tx`select from pilot.postings limit 1`;
    await assert.rejects(migrate("003-audit"), { code: "55P03" });
  });
  await migrate("003-audit");
  assert.equal(await count(root, "correction_audit"), 1);
  const correction = corrections[0][0]?.id;
  assert.equal(corrections[1][0]?.id, correction);
  assert.ok(correction);
  assert.equal((await correct(staff, 125000))[0]?.id, correction);
  await assert.rejects(correct(staff, 1), conflict);
  await assert.rejects(use(device, a, "different", 1, `attempt-${op}`), conflict);
  assert.equal(await balance(account), "125000");
  await verifyPrivileges();
  for (const db of [staff, account, other, worker, gateway, input]) {
    await assert.rejects(db`select * from pilot.correction_audit`, { code: "42501" });
    await assert.rejects(db`delete from pilot.correction_audit`, { code: "42501" });
  }
  await assert.rejects(staff`delete from pilot.postings`, denied);
  await assert.rejects(account`update pilot.postings set micro_usd=0`, denied);
  await root`update pilot.devices set active=false where scope=(select scope from pilot.devices where device=${device})`;
  await assert.rejects(use(device, a, "op-c", 1), denied);
  await assert.rejects(
    account.begin(
      "isolation level repeatable read",
      (tx) => tx`select count(*) from pilot.invoices`,
    ),
    denied,
  );
  await account.begin("isolation level read committed", async (tx) => {
    const visible = async () => (await tx`select count(*) as n from pilot.invoices`)[0]?.n;
    assert.equal(await visible(), "1");
    await root`update pilot.authority set active=false where principal='account_a'`;
    assert.equal(await visible(), "0");
    await root`update pilot.authority set active=true where principal='account_a'`;
    assert.equal(await visible(), "1");
  });
  await assert.rejects(
    root.begin(async (tx) => {
      await tx`update pilot.authority set active=false where principal='account_a'`;
      throw new Error("interrupted revocation");
    }),
    /interrupted revocation/,
  );
  await verifyHistory();
  await verifyStoredInputs();
  await verifyConstraints();
}
async function verifyHistory() {
  const protectedHistory = { code: "55000", message: "append-only history" };
  for (const table of [
    "access_history",
    "postings",
    "invoices",
    "purchases",
    "receipts",
    "outbox",
    "delivered",
  ]) {
    await assert.rejects(root`update pilot.${root(table)} set scope=scope`, protectedHistory);
    await assert.rejects(root`delete from pilot.${root(table)}`, protectedHistory);
    await assert.rejects(root`truncate pilot.${root(table)} cascade`, protectedHistory);
  }

  for (const table of ["authority", "devices"]) {
    await assert.rejects(root`delete from pilot.${root(table)}`, protectedHistory);
    await assert.rejects(root`truncate pilot.${root(table)} cascade`, protectedHistory);
  }
  await assert.rejects(
    root`update pilot.authority set principal='other' where principal='account_a'`,
    { code: "55000" },
  );
  const history = await root`select prior_active, h.active, reason from pilot.access_history h
    join pilot.authority a on a.scope=h.scope and a.grant_id=h.target
    where h.binding='authority' and h.actor='pilot' and a.principal='account_a' order by revision`;
  assert.deepEqual(
    history.map((x) => [x.prior_active, x.active, x.reason]),
    [
      [null, true, "provisioning"],
      [true, false, "revocation-check"],
      [false, true, "restore-after-check"],
    ],
  );
  const revoked = await root`select from pilot.access_history h join pilot.devices d
    on d.scope=h.scope and d.device=h.target join pilot.owners o on o.scope=h.scope
    where o.owner_ref='owner-a' and h.binding='devices' and h.prior_active and not h.active
    and h.reason='revocation-check' and h.actor='pilot' and not d.active`;
  assert.equal(revoked.length, 2);
}

async function verifyStoredInputs() {
  for (const [db, expected, deviceCount] of [
    [account, "owner-a", 2],
    [other, "owner-b", 1],
  ] as const) {
    const scopes = await db`select scope,owner_ref from pilot.owners`;
    assert.deepEqual(
      scopes.map((x) => x.owner_ref),
      [expected],
    );
    const scope = uuid.parse(scopes[0]?.scope);
    const devices = await db`select scope,active from pilot.devices`;
    assert.equal(devices.length, deviceCount);
    assert.ok(devices.every((d) => d.scope === scope && d.active === (expected === "owner-b")));
    const receipts = await root`select event_id from pilot.receipts r
      join pilot.purchases p using(scope,purchase) join pilot.invoices i using(scope,purchase)
      join pilot.outbox o using(scope,purchase)
      where p.scope=${scope} and p.micro_usd=1000000 and p.external_id='funds-a'
      and p.operation='prepay-a' and p.order_id='funding-a' and o.contract='pilot-1' and o.revision=1
      and r.occurred_at=${payment.occurred} order by event_id`;
    assert.deepEqual(
      receipts.map((x) => x.event_id),
      expected === "owner-a" ? ["event-b", "funds-confirmed"] : ["funds-confirmed"],
    );
  }
  for (const table of ["purchases", "invoices", "outbox"])
    assert.equal(await count(root, table), 2);
  assert.equal(await count(root, "receipts"), 3);
}
async function verifyConstraints() {
  const unique = { code: "23505" },
    invalid = { code: "23514" },
    foreign = { code: "23503" };
  for (const [order, operation] of [
    ["funding-a", "another"],
    ["another", "prepay-a"],
  ] as const)
    await assert.rejects(
      root`insert into pilot.purchases(scope,external_id,order_id,operation,micro_usd)
      select scope,'another',${order},${operation},1 from pilot.owners where owner_ref='owner-a'`,
      unique,
    );
  for (const table of ["invoices", "outbox"])
    await assert.rejects(
      root`insert into pilot.${root(table)}(scope,purchase) select scope,purchase from pilot.purchases`,
      unique,
    );
  await assert.rejects(
    root`insert into pilot.purchases(scope,external_id,order_id,operation,micro_usd)
    select scope,'another','another','another',0 from pilot.owners where owner_ref='owner-a'`,
    invalid,
  );
  await assert.rejects(
    root`insert into pilot.receipts(scope,event_id,purchase,occurred_at)
    select o.scope,'foreign',p.purchase,now() from pilot.owners o join pilot.purchases p on p.scope<>o.scope`,
    foreign,
  );
  await assert.rejects(
    root`insert into pilot.outbox(scope,purchase,revision)
    select scope,purchase,2 from pilot.purchases`,
    invalid,
  );
  await assert.rejects(
    root`insert into pilot.outbox(scope,purchase,contract)
    select scope,purchase,'unknown' from pilot.purchases`,
    invalid,
  );
  for (const reason of ["confirmed", "measured"])
    await assert.rejects(
      root`insert into pilot.postings(scope,purchase,purpose,operation,micro_usd,reason)
      select scope,purchase,'fund','duplicate',1,${reason} from pilot.postings where purpose='fund'`,
      reason === "confirmed" ? unique : invalid,
    );
  await assert.rejects(
    root`insert into pilot.postings(scope,purchase,purpose,operation,attempt,device,rate,micro_usd,reason)
    select scope,purchase,'usage','another',attempt,device,rate,-1,'measured' from pilot.postings where purpose='usage'`,
    unique,
  );
  for (const [original, debit, amount, why, error] of [
    ["fund", 1000000, 1, "wrong-rate", invalid],
    ["fund", -1000000, 1, "wrong-rate", foreign],
    ["usage", -1000000, 1000001, "wrong-rate", invalid],
    ["usage", -1000000, 1, "measured", invalid],
  ] as const)
    await assert.rejects(
      root`insert into pilot.postings(scope,purchase,purpose,operation,original,original_micro_usd,micro_usd,reason)
      select scope,purchase,'correction','another',posting,${debit},${amount},${why} from pilot.postings where purpose=${original}`,
      error,
    );
}
// Compare the original rows, including generated IDs and timestamps, outside the
// restored cluster. Only the digest lives in the private rehearsal directory.
const manifest = join(config.socket, "history.sha256");
async function historyDigest() {
  const digest = createHash("sha256");
  for (const table of [
    "owners",
    "devices",
    "authority",
    "access_history",
    "purchases",
    "receipts",
    "invoices",
    "outbox",
    "delivered",
    "postings",
  ]) {
    const rows =
      await root`select to_jsonb(t)::text as body from pilot.${root(table)} t order by body`;
    digest.update(JSON.stringify([table, rows.map((row) => row.body)]));
  }
  return digest.digest("hex");
}

async function reconcileFunding(deliveredB: boolean) {
  const rows = await root`select owner_ref, d.event is not null as delivered,
      f.operation=p.operation and f.micro_usd=p.micro_usd as funded,
      u.micro_usd as debit, c.micro_usd as credit
    from pilot.owners join pilot.purchases p using(scope)
    join pilot.outbox o using(scope,purchase)
    left join pilot.delivered d using(scope,event)
    left join pilot.postings f on f.scope=p.scope and f.purchase=p.purchase and f.purpose='fund'
    left join pilot.postings u on u.scope=p.scope and u.purchase=p.purchase and u.purpose='usage'
    left join pilot.postings c on c.scope=p.scope and c.purchase=p.purchase and c.original=u.posting
      and c.original_micro_usd=u.micro_usd and c.purpose='correction'
    order by owner_ref`;
  assert.deepEqual(
    rows.map((r) => [r.owner_ref, r.delivered, r.funded, r.debit, r.credit]),
    [
      ["owner-a", true, true, "-1000000", "125000"],
      ["owner-b", deliveredB, deliveredB ? true : null, null, null],
    ],
  );
  assert.equal(await count(root, "postings"), deliveredB ? 4 : 3);
}

async function check() {
  const original = readFileSync(manifest, "utf8");
  assert.equal(await historyDigest(), original);
  await verifyDefiners(root);
  await verifyStoredInputs();
  await verifyConstraints();
  await verifyHistory();
  assert.equal(await count(root, "correction_audit"), 1);
  const purchase = uuid.parse((await account`select purchase from pilot.purchases`)[0]?.purchase);
  assert.equal(
    await receiveConfirmed(input, "owner-a", receipt(payment), authorized, clock),
    purchase,
  );
  const changed = { ...payment, amountUSD: "2.000000" };
  await assert.rejects(
    receiveConfirmed(
      input,
      "owner-a",
      receipt(changed),
      { ...authorized, amountUSD: changed.amountUSD },
      clock,
    ),
    conflict,
  );
  const job = (await legacy(worker)).event;
  assert.equal(await deliver(worker, job), false);
  assert.equal(await count(account, "postings"), 3);
  assert.equal(await balance(account), "125000");
  assert.equal(await count(other, "postings"), 0);
  assert.equal((await account`select active from pilot.devices where active`).length, 0);
  assert.equal(
    (
      await account`select a.micro_usd as debit from pilot.postings a join pilot.postings b on a.scope=b.scope and a.posting=b.original`
    )[0]?.debit,
    "-1000000",
  );
  await reconcileFunding(false);
  assert.equal(await historyDigest(), original);
  // Privilege checks intentionally add an audit record for each grant change.
  await verifyPrivileges();
  const pending = connect("worker_b");
  assert.equal(await count(pending, "delivered"), 0);
  const event = uuid.parse((await pending`select event from pilot.outbox`)[0]?.event);
  assert.equal(await deliver(pending, event), true);
  const settled = await historyDigest();
  assert.equal(await deliver(pending, event), false);
  assert.equal(await historyDigest(), settled);
  await reconcileFunding(true);
  // Reusing a local attempt reference in a different tenant is valid.
  const attempt = z
    .string()
    .parse((await account`select attempt from pilot.postings where purpose='usage'`)[0]?.attempt);
  const device = uuid.parse((await other`select device from pilot.devices`)[0]?.device);
  const lot = uuid.parse((await other`select purchase from pilot.purchases`)[0]?.purchase);
  await assert.rejects(
    connect("gateway_b").begin(async (tx) => {
      await tx`select pilot.consume(${device},${lot},'other',${attempt},'rate',1)`;
      await tx`select pilot.consume(${device},${lot},'other','replacement','rate',1)`;
      throw new Error("rollback scoped debits");
    }),
    /rollback scoped debits/,
  );
  assert.equal(await balance(other), "1000000");
  assert.equal(await balance(account), "125000");
}
try {
  if (process.argv[2] === "seed") {
    await setup();
    await reconcileFunding(false);
    const original = await historyDigest();
    const pending = await legacy(worker);
    await assert.rejects(() => migrate("004-identity", true), /simulated interruption/);
    assert.equal(await historyDigest(), original);
    await migrate("004-identity");
    await migrate("005-devices");
    await migrate("006-staff");
    assert.deepEqual(await legacy(worker), pending);
    assert.equal(await historyDigest(), original);
    writeFileSync(manifest, original, { flag: "wx", mode: 0o600 });
  } else if (process.argv[2] === "restore") {
    await check();
    await stressCorrections();
  } else assert.fail();
  console.log("Storage rehearsal passed", process.argv[2]);
} finally {
  await Promise.all(connections.map((c) => c.end()));
}
