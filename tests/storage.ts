import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import postgres from "postgres";
import { z } from "zod";

import { deliver, receiveConfirmed } from "../packages/database/src/index.ts";
import { environment } from "./environment.ts";
import { fixtures } from "./fixtures/examples.ts";
import { rehearsal } from "./fixtures/lab.ts";
import { observed } from "./fixtures/observed.ts";
import { legacy } from "./fixtures/outbox-v1.ts";

const config = environment();
const connections: postgres.Sql[] = [];
function connect(username: string, max = 1) {
  const db = postgres({
    host: config.socket,
    username,
    database: "postgres",
    max,
    onnotice: () => {},
  });
  connections.push(db);
  return db;
}
const root = connect("pilot");
const account = connect("account_a"),
  other = connect("account_b"),
  staff = connect("correct_a");
const worker = connect("worker_a", 2),
  gateway = connect("gateway_a", 2);
const event = fixtures.examples.find((x) => x.body.kind === "payment")?.body;
if (event?.kind !== "payment") assert.fail();
const payment = { ...event, state: "confirmed", amountUSD: "1.000000" };
const uuid = z.uuid();
async function migrate(name: string, abort = false) {
  const file = readFileSync(`packages/database/migrations/${name}.sql`, "utf8");
  await root.begin(async (tx) => {
    await tx.unsafe(file).simple();
    if (abort) throw Error("simulated interruption");
  });
}
async function seed(key: string) {
  const scope = uuid.parse(
    (
      await root`insert into pilot.owners(owner_ref,tenant,account,billing_owner) values(${`owner-${key}`},gen_random_uuid(),gen_random_uuid(),gen_random_uuid()) returning scope`
    )[0]?.scope,
  );
  await root`insert into pilot.devices(scope) values(${scope})`;
  for (const service of ["account", "receipts", "worker", "gateway", "correct"]) {
    const name = `${service}_${key}`;
    await root`create role ${root(name)} login in role ${root(`p_${service}`)}`;
    await root`insert into pilot.authority(scope,principal,purpose) values(${scope},${name},${`p_${service}`})`;
  }
}
async function count(db: postgres.Sql, table: string) {
  return Number((await db`select count(*) as n from pilot.${db(table)}`)[0]?.n);
}
async function balance(db: postgres.Sql) {
  return String((await db`select sum(micro_usd) as total from pilot.postings`)[0]?.total);
}
async function setup() {
  await assert.rejects(migrate("001-scope", true), /simulated interruption/);
  await migrate("001-scope");
  await seed("a");
  await seed("b");
  const input = connect("receipts_a", 2);
  const receive = (payload: unknown) => receiveConfirmed(input, "owner-a", payload);
  await assert.rejects(receive(event));
  await assert.rejects(receive({ ...payment, owner: "owner-b" }));
  await assert.rejects(receiveConfirmed(input, "owner-b", { ...payment, owner: "owner-b" }));
  const [a, replay, b] = await Promise.all([
    receive(payment),
    receive({ ...payment, event: "event-b" }),
    receiveConfirmed(connect("receipts_b"), "owner-b", { ...payment, owner: "owner-b" }),
  ]);
  assert.equal(a, replay);
  assert.notEqual(a, b);
  assert.equal(await receive(payment), a);
  await assert.rejects(receive({ ...payment, occurred: "2026-12-19T14:02:00Z" }), {
    code: "P0001",
  });
  await assert.rejects(receive({ ...payment, event: "event-c", order: "order-other" }), {
    code: "P0002",
  });
  await assert.rejects(receive({ ...payment, amountUSD: "2.000000" }));
  await assert.rejects(
    receive({ ...payment, payment: "payment-c", order: "order-c", operation: "buy-c" }),
  );
  assert.equal(await count(root, "receipts"), 3);
  assert.equal(await count(account, "invoices"), 1);
  assert.equal(await count(other, "invoices"), 1);
  assert.equal(await count(worker, "outbox"), 1);
  const before = await legacy(worker);
  await assert.rejects(migrate("002-expand", true), /simulated interruption/);
  await assert.rejects(root`select contract from pilot.outbox`);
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
  assert.equal(
    (
      await root`select count(*) as n from pg_proc where pronamespace='pilot'::regnamespace and prosecdef and not (proconfig @> array['search_path=pg_catalog, pilot, pg_temp'])`
    )[0]?.n,
    "0",
  );
  const job = (await legacy(worker)).event;
  await assert.rejects(deliver(account, job));
  await assert.rejects(deliver(connect("worker_b"), job));
  await root`update pilot.authority set active=false where principal='worker_a'`;
  await assert.rejects(deliver(worker, job));
  await root`update pilot.authority set active=true where principal='worker_a'`;
  await assert.rejects(
    worker.begin(async (tx) => {
      await tx`select pilot.deliver(${job})`;
      throw Error("interrupted delivery");
    }),
    /interrupted delivery/,
  );
  assert.equal(await count(worker, "delivered"), 0);
  assert.equal(await count(account, "postings"), 0);
  const minute = Date.UTC(2026, 11, 19);
  const blocked = Promise.withResolvers<never>();
  let waiting = false;
  let now = minute;
  const exporter = observed(() => now, {
    environment: rehearsal.environment,
    accept: (_, signal) => {
      waiting = true;
      signal.addEventListener("abort", () => {
        waiting = false;
      });
      return blocked.promise;
    },
  });
  const gauges = { reservationAgeMs: 0, paymentLagMs: 0, releaseDrift: false };
  await exporter.pulse(gauges);
  await exporter.lab.provider({ parts: 1, result: "complete" }).bytes();
  now += 60000;
  assert.ok((await exporter.pulse(gauges))?.queued);
  const pending = exporter.tick().finally(() => {
    waiting = false;
  });
  await Promise.resolve();
  assert.ok(waiting);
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
  assert.ok(waiting, "funding must finish while send is outstanding");
  blocked.reject(Error("synthetic"));
  await pending;
  const use = (id: string, lot: string, op: string, amount: number) =>
    gateway`select pilot.consume(${id},${lot},${op},'attempt-a','price-a',${amount}) as id`;
  await assert.rejects(use(foreign, a, "other", 1));
  await assert.rejects(use(device, b, "other", 1));
  await assert.rejects(
    gateway.begin(
      "isolation level repeatable read",
      (tx) => tx`select pilot.consume(${device},${a},'other','attempt-a','price-a',1)`,
    ),
  );
  const race = await Promise.allSettled(["op-a", "op-b"].map((op) => use(device, a, op, 1000000)));
  assert.equal(race.filter((x) => x.status === "fulfilled").length, 1);
  const usage = (
    await account`select posting,operation from pilot.postings where purpose='usage'`
  )[0];
  const op = z.string().parse(usage?.operation);
  const posting = uuid.parse(usage?.posting);
  assert.equal((await use(device, a, op, 1000000))[0]?.id, posting);
  await assert.rejects(use(device, a, op, 1), { code: "P0001" });
  const second = uuid.parse(
    (
      await root`insert into pilot.devices(scope) select scope from pilot.devices where device=${device} returning device`
    )[0]?.device,
  );
  await assert.rejects(use(second, a, op, 1000000), { code: "P0001" });
  assert.equal(await balance(account), "0");
  const correct = (db: postgres.Sql, n: number) =>
    db`select pilot.correct(${posting},'fix-a',${n},'wrong-rate') as id`;
  await assert.rejects(correct(account, 1));
  await assert.rejects(correct(connect("correct_b"), 1));
  await assert.rejects(correct(staff, 1000001));
  await assert.rejects(
    staff.begin(async (tx) => {
      await tx`select pilot.correct(${posting},'rolled-back',1,'wrong-rate')`;
      throw Error("rolled back");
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
  await migrate("003-audit");
  assert.equal(await count(root, "correction_audit"), 1);
  const correction = corrections[0][0]?.id;
  assert.equal(corrections[1][0]?.id, correction);
  assert.ok(correction);
  assert.equal((await correct(staff, 125000))[0]?.id, correction);
  await assert.rejects(correct(staff, 1));
  for (const db of [staff, account, other, worker, gateway, input]) {
    await assert.rejects(db`select * from pilot.correction_audit`, { code: "42501" });
    await assert.rejects(db`delete from pilot.correction_audit`, { code: "42501" });
  }
  await assert.rejects(staff`delete from pilot.postings`);
  await assert.rejects(account`update pilot.postings set micro_usd=0`);
  await root`update pilot.devices set active=false where scope=(select scope from pilot.devices where device=${device})`;
  await assert.rejects(use(device, a, "op-c", 1));
  await account.begin("isolation level repeatable read", async (tx) => {
    assert.equal((await tx`select count(*) as n from pilot.invoices`)[0]?.n, "0");
    await root`update pilot.authority set active=false where principal='account_a'`;
    assert.equal((await tx`select count(*) as n from pilot.invoices`)[0]?.n, "0");
  });
  assert.equal(await count(account, "invoices"), 0);
  await root`update pilot.authority set active=true where principal='account_a'`;
}
async function check() {
  assert.equal(await count(root, "correction_audit"), 1);
  const trail =
    await root`select a.* from pilot.correction_audit a join pilot.postings p on a.scope=p.scope and a.target=p.posting join pilot.postings c on a.scope=c.scope and a.result=c.posting where p.purpose='usage' and c.original=p.posting and a.actor='correct_a' and a.operation='fix-a' and a.action='correction' and a.outcome='posted' and a.reason='wrong-rate' and a.posted_at=c.posted_at`;
  assert.equal(trail.length, 1);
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
  const pending = connect("worker_b");
  assert.equal(await count(pending, "delivered"), 0);
  assert.equal(
    await deliver(pending, uuid.parse((await pending`select event from pilot.outbox`)[0]?.event)),
    true,
  );
  assert.equal(await balance(other), "1000000");
  assert.equal(await balance(account), "125000");
}
try {
  if (process.argv[2] === "seed") await setup();
  else if (process.argv[2] === "restore") await check();
  else assert.fail();
  console.log("Storage rehearsal passed", process.argv[2]);
} finally {
  await Promise.all(connections.map((c) => c.end()));
}
