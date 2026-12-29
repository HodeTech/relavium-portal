import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { activity } from "../apps/api/src/ledger/activity.ts";
import { personal, spending } from "../apps/api/src/ledger/desks.ts";
import { apply, event, replay } from "../apps/api/src/ledger/journal.ts";
import { meter } from "../apps/api/src/ledger/store.ts";
import { periods, windows } from "../apps/api/src/ledger/windows.ts";
import { staffView } from "../packages/contracts/src/staff.ts";
import { campaignReportChecks } from "./campaign-report.ts";
import { campaignSuite, restoredCampaign } from "./campaigns.ts";
import { beforeCheckoutGuards, checkoutSuite, restoredCheckout } from "./checkout.ts";
import { environment } from "./environment.ts";
import { sessionCookie } from "./fixtures/identity.ts";
import {
  dispatch,
  enable,
  epoch,
  grant,
  purchase,
  request,
  seedMember,
  settle,
  target,
  term,
} from "./fixtures/ledger.ts";
import { mirror } from "./fixtures/mirror.ts";
import { verifyOwners, verifySnapshot } from "./fixtures/owners.ts";
import { directory } from "./fixtures/staff.ts";
import { gatewaySuite, paidCapacity, restoredGateway } from "./gateway.ts";
import { afterMailRestore, mailSuite } from "./hodeconnect.ts";
import { individualSuite } from "./individual.ts";
import { limitsSuite } from "./limits.ts";
import { summaryChecks } from "./mail-transport.ts";
import { managementSuite } from "./management.ts";
import { examples } from "./money.ts";
import { resumeSupport } from "./resume-support.ts";
import { returnsSuite } from "./returns.ts";
import { subscriptions } from "./subscriptions.ts";
import { supportSuite } from "./support.ts";

const { socket } = environment();
const redis = process.argv.slice(3).find((x) => x !== "--portfolio");
const cache = await mirror(redis);
const connect = (username: string) =>
  postgres({ host: socket, database: "postgres", username, max: 8, onnotice() {} });
const root = connect("pilot"),
  db = connect("left_gateway"),
  peer = connect("left_gateway");
const pools = [db, peer];
function service(person: string, role: string, offline = false) {
  const pool = connect(`${person}_${role}`);
  pools.push(pool);
  const unavailable = () => Promise.reject(new Error("mirror offline"));
  return meter(
    pool,
    offline ? { get: unavailable, set: unavailable, replace: unavailable } : cache,
    () => now,
  );
}
let now = epoch;
const a = meter(db, cache, () => now),
  b = meter(peer, cache, () => now);
function previousReader() {
  const { rows, extended } = JSON.parse(readFileSync("tests/fixtures/ledger-p04.json", "utf8"));
  assert.equal(replay(rows).book.operations.get("test")?.actual?.provider, 7);
  const held = apply(replay(rows.slice(0, 1)).book, event.parse(extended));
  assert(held && "maximum" in held && held.maximum === 10);
  const changed = { ...rows[1], body: JSON.stringify(event.parse(extended)) };
  assert.throws(() => replay([rows[0], changed], crypto.randomUUID()), /scope/);
}
async function requiresGatewayReader() {
  const [row] = await root`select exists (
    select from metering.journal
    where (body::jsonb -> 'input') ?| array['gateway','safeFailure','delivery']
  ) as required`;
  return row?.required;
}
const seed = (person: string) => seedMember(root, person);
async function devices(person: string) {
  const [first, next] =
    await root`select device from identity.connection where principal=${person} order by session_id`;
  assert.ok(first && next);
  return [String(first.device), String(next.device)] as const;
}
async function races() {
  const owner = await seed("left"),
    other = await seed("right");
  const [one, two] = await devices("left");
  for (const [s, person] of [
    [owner, "left"],
    [other, "right"],
  ] as const) {
    const account = service(person, "account");
    await account.record(s, "start", term());
    await service(person, "receipts").record(s, "fund", purchase());
    await account.record(s, "consent", enable);
    await service(person, "gateway").repair(s);
  }
  const r = request(one, "order", 5000000, now, "manual", 2),
    q = request(two, "other", 5000000, now, "manual", 2);
  await assert.rejects(a.record(other, "reserve", r), /owner/);
  await assert.rejects(a.record(owner, "purpose", purchase("bad")));
  await assert.rejects(a.inspect(other));
  assert.equal((await db`select * from metering.journal where scope=${other}`).length, 0);
  await root`update pilot.authority set active=false where principal='left_gateway'`;
  await assert.rejects(a.inspect(owner));
  await root`update pilot.authority set active=true where principal='left_gateway'`;
  await assert.rejects(db`delete from metering.journal`);
  const race = await Promise.allSettled([
    a.record(owner, "first", r),
    b.record(owner, "second", q),
  ]);
  assert.equal(race.filter((x) => x.status === "fulfilled").length, 1);
  const win = race[0]?.status === "fulfilled" ? r : q;
  const failed = meter(
    db,
    {
      ...cache,
      get: async () => {
        throw new Error("lost ack");
      },
    },
    () => now,
  );
  await assert.rejects(failed.record(owner, "send", dispatch(win)), /lost ack/);
  assert.equal((await a.inspect(owner)).attempts.get(win.attempt)?.status, "reserved");
  await assert.rejects(a.record(owner, "send", dispatch(win)), /cache/);
  await a.repair(owner);
  const sends = await Promise.all([
    a.record(owner, "send", dispatch(win)),
    b.record(owner, "send", dispatch(win)),
  ]);
  assert.equal(sends.filter((x) => x.send).length, 1);
  await assert.rejects(b.record(owner, "again", dispatch(win)));
  assert.equal(windows(await a.inspect(owner), now).five?.reset, null);
  cache.clear();
  await assert.rejects(
    a.record(owner, "cold", request(two, "cold", 100, now, "eligible", 2)),
    /cache/,
  );
  await b.repair(owner);
  await assert.rejects(a.record(owner, "double", q));
  await assert.rejects(b.record(owner, "stop", { type: "cancel", ...target(win) }));
  await assert.rejects(
    a.record(owner, "another", { ...win, attempt: "new", replaces: win.attempt }),
  );
  await a.record(owner, "proof", { type: "void", ...target(win), proof: "never-ran" });
  const second = { ...win, attempt: "replace", replaces: win.attempt };
  await a.record(owner, "new", second);
  assert.ok((await a.record(owner, "submit", dispatch(second))).send);
  await assert.rejects(a.record(owner, "over", settle(second, 5000001)), /overrun/);
  await cache.set(`private:ledger-1:${owner}`, "wrong");
  const bills = await Promise.all([
    a.record(owner, "bill", settle(second, 2500000)),
    b.record(owner, "bill", settle(second, 2500000)),
  ]);
  assert.equal(bills.filter((x) => x.fresh).length, 1);
  const repeat = await a.record(owner, "redelivery", settle(second, 2500000));
  assert.equal(repeat.fresh, false);
  assert.equal(repeat.settlement?.customer, 60000000);
  const replaced = await a.inspect(owner);
  assert.equal(replaced.attempts.get(win.attempt)?.status, "void");
  const history = activity(replaced, {
    action: "activity",
    scope: owner,
    revision: 1,
    sequence: replaced.seq,
    offset: 0,
    edges: [now - 1, now + 1],
    detail: win.operation,
  });
  assert.equal(history.totals.attempts, 1);
  assert.deepEqual(
    history.detail?.attempts.map((row) => row.index),
    [2],
  );
  const correct = service("left", "correct");
  const change = {
    type: "correct",
    reason: "meter-error",
    lot: "cash",
    attempt: second.attempt,
    verifiedOvercharge: "4.000000",
    amountUSD: "2.000000",
  };
  const corrections = await Promise.all([
    correct.record(owner, "adjust", change),
    correct.record(owner, "repeat", change),
  ]);
  assert.equal(corrections.filter((x) => x.fresh).length, 1);
  assert.equal((await a.inspect(owner)).lots.get("cash")?.restored, 20000000);
  await assert.rejects(a.record(owner, "bill-different", settle(second)));
  assert.equal(periods(await a.inspect(owner), now).daily.paid, 60000000);
  assert.equal((await service("right", "gateway").inspect(other)).lots.get("cash")?.spent, 0);
  const expire = request(two, "expire", 1, now, "eligible", 2);
  await assert.rejects(a.record(owner, "expires", expire), /cache/);
  await b.repair(owner);
  await a.record(owner, "expires", expire);
  now = expire.expires;
  await assert.rejects(a.record(owner, "late", dispatch(expire)), /expired/);
  await b.record(owner, "release", { type: "cancel", ...target(expire) });
  const last = request(two, "pending", 18750, now, "eligible", 2);
  await a.record(owner, "last", last);
  await a.record(owner, "unknown", dispatch(last));
  const book = await a.inspect(owner);
  assert.ok(windows(book, now).uncertain);
  await assert.rejects(
    a.record(owner, "more", request(one, "more", 1, now, "eligible", 2)),
    /pending/,
  );
  const independent = request(one, "separate", 1, now, "manual", 2);
  await b.record(owner, "other-funds", independent);
  await b.record(owner, "send-other", dispatch(independent));
  await b.record(owner, "other-result", settle(independent, 0));
  assert.ok(windows(await a.inspect(owner), now).uncertain);
  // Replay a late cross-month settlement across all three non-included sources.
  const right = service("right", "gateway");
  const [device] = await devices("right");
  const credits = service("right", "worker");
  await credits.record(other, "gift", grant("gift", "goodwill", 1, "0.000002"));
  await credits.record(other, "promo", grant("promo", "promotion", 2, "0.000001"));
  await right.repair(other);
  const included = request(device, "limit", 18750, now, "eligible", 2);
  const split = request(device, "split", 2, now, "eligible", 2);
  for (const call of [included, split]) {
    await right.record(other, call.operation, call);
    await right.record(other, `dispatch-${call.operation}`, dispatch(call));
    if (call === split) now += 3 * 86400000;
    await right.record(other, `settle-${call.operation}`, settle(call));
  }
  await right.record(other, "split-retry", settle(split));
  const funded = await seed("funded");
  // Distinguish an earlier verified identity from membership activation.
  await root`update identity.principal set "createdAt"='2022-01-01' where id='funded'`;
  await service("funded", "worker").record(funded, "opening", grant("bonus", "promotion", 2));
  await service("funded", "receipts").record(funded, "early", purchase());
  const prior = await a.inspect(owner);
  await root.unsafe(readFileSync("packages/database/migrations/011-limits.sql", "utf8")).simple();
  const identity = connect("p_identity");
  pools.push(identity);
  const legacy = await seed("legacy");
  const anchor = epoch + 999;
  const opening = event.parse({
    version: "ledger-1",
    id: "opening",
    actor: "legacy",
    at: anchor,
    input: { ...term("Free", anchor), term: "personal", months: 1 },
  });
  const receipt = JSON.stringify({ id: "personal", plan: "Free", anchor, months: 1, paused: 0 });
  await identity`select metering.write_entry(${legacy},'legacy',1,${JSON.stringify(opening)},${receipt})`;
  await root
    .unsafe(readFileSync("packages/database/migrations/012-activation.sql", "utf8"))
    .simple();
  await root
    .unsafe(readFileSync("packages/database/migrations/013-journal-guards.sql", "utf8"))
    .simple();
  assert.deepEqual(await a.inspect(owner), prior);
  // The deterministic projection can be replayed without a second effect.
  await root`select metering.attribute(j) from metering.journal j where j.result::jsonb->>'status'='settled'`;
  const gap = JSON.stringify({
    ...opening,
    rules: "individual-1",
    guards: 2,
    id: "gap",
    input: { type: "adopt" },
  });
  await assert.rejects(
    identity`select metering.write_entry(${legacy},'legacy',3,${gap},'{"rules":"individual-1"}')`,
    { code: "23514" },
  );
  await assert.rejects(
    db`insert into metering.journal select scope,(select max(sequence)+1 from metering.journal where scope=${owner}),
  jsonb_set(jsonb_set(body::jsonb,'{id}','"duplicate"'),'{at}',to_jsonb(${now}::bigint))::text,result from metering.journal where scope=${owner} and result::jsonb->>'status'='settled'`,
    { code: "23505" },
  );
  const readOld = () =>
    drizzle(identity).transaction((db) => personal(db, "legacy", legacy, "legacy"));
  const [old, otherRead] = await Promise.all([readOld(), readOld()]);
  assert.equal(old.sequence, 2);
  assert.equal(otherRead.sequence, old.sequence);
  assert.equal(old.effectiveAt, anchor);
  const [unchanged] =
    await root`select body,result from metering.journal where scope=${legacy} and sequence=1`;
  assert.equal(unchanged?.body, JSON.stringify(opening));
  assert.equal(unchanged?.result, receipt);
  const again = JSON.stringify({
    ...opening,
    rules: "individual-1",
    id: "second",
    input: { type: "adopt" },
  });
  await assert.rejects(
    identity`select metering.write_entry(${legacy},'legacy',3,${again},'{"rules":"individual-1"}')`,
    { code: "42501" },
  );
  const firstRead = () =>
    drizzle(identity).transaction((db) => personal(db, "funded", funded, "funded"));
  await assert.rejects(identity`select metering.activation(${funded},'right')`, { code: "42501" });
  await assert.rejects(identity`select metering.enrolled_at(${funded},'funded')`, {
    code: "42501",
  });
  const [activation] =
    await root`select floor(extract(epoch from changed_at))::float8 * 1000 as anchor
    from identity.history where reason='enroll' and target=${funded}`;
  assert.ok(activation);
  const spoof = JSON.stringify({
    version: "ledger-1",
    rules: "individual-1",
    id: "wrong",
    actor: "funded",
    at: Date.now(),
    input: { ...term(), calendar: "utc-activation-1" },
  });
  await assert.rejects(
    identity`select metering.write_entry(${funded},'funded',3,${spoof},${JSON.stringify({ anchor: epoch })})`,
    { code: "42501" },
  );
  const [fundedView, concurrent] = await Promise.all([firstRead(), firstRead()]);
  assert.equal(concurrent.sequence, fundedView.sequence);
  assert.equal(fundedView.effectiveAt, activation.anchor);
  assert.equal(fundedView.windows.weekly?.reset, activation.anchor + 7 * 86400000);
  assert.equal(fundedView.windows.five?.state, "first");
  assert.equal(fundedView.plan, "Free");
  assert.equal(fundedView.balances.purchased, 120000000);
  assert.equal(fundedView.sequence, 3);
  assert.equal((await firstRead()).sequence, 3);
  const oldWriter = JSON.stringify({
    version: "ledger-1",
    id: "old",
    actor: "funded",
    at: Date.now(),
    input: { type: "choice" },
  });
  await assert.rejects(
    identity`select metering.write_entry(${funded},'funded',4,${oldWriter},'{}')`,
    { code: "42501" },
  );
  const beforeUpgrade = now;
  now = Date.now() + 2000;
  const account = service("funded", "account");
  await account.record(funded, "upgrade", { ...term("Plus", now), term: "paid" });
  now += 1000;
  await account.record(funded, "pause", { type: "pause", term: "paid", free: "back" });
  const returned = await service("funded", "gateway").inspect(funded);
  assert.equal(returned.term?.anchor, activation.anchor);
  assert.equal(returned.term?.plan, "Free");
  assert.equal(windows(returned, now).weekly?.reset, fundedView.windows.weekly?.reset);
  now = beforeUpgrade;
  await spendingRace(identity);
  await expireReservations();
  await tiedReservations();
  now = Date.now() - 86400000;
  const pro = await seed("pro");
  const [d, e] = await devices("pro");
  const aPro = service("pro", "gateway"),
    bPro = service("pro", "gateway");
  await service("pro", "account").record(pro, "plan", term("Pro", now));
  await aPro.repair(pro);
  const batch = Array.from({ length: 15 }, (_, i) =>
    request(i % 2 ? d : e, `burst-${i}`, 200000, now),
  );
  for (const r of batch) r.series = "unattended";
  await Promise.all(batch.map((r) => aPro.record(pro, r.operation, r)));
  const [lead, ...rest] = batch;
  assert.ok(lead);
  await aPro.record(pro, "first", dispatch(lead));
  await aPro.record(pro, "sent", { type: "sent", ...target(lead) });
  await Promise.all(
    rest.map(async (r) => {
      const gateway = r.device === d ? aPro : bPro;
      await gateway.record(pro, `submit-${r.operation}`, dispatch(r));
      await gateway.record(pro, `sent-${r.operation}`, { type: "sent", ...target(r) });
    }),
  );
  const group = windows(await aPro.inspect(pro), now);
  assert.equal(group.five?.held, 3000000);
  assert.equal(group.five?.reset, now - (now % 1000) + 18000000);
  await assert.rejects(aPro.record(pro, "excess", request(d, "overspend", 500001, now)), /smaller/);
  const alert = {
    type: "isolate",
    incident: crypto.randomUUID(),
    profile: "runaway-fixture-1",
    loop: "unattended",
    evidence: batch.slice(0, 3).map((x) => x.attempt),
  };
  await assert.rejects(aPro.record(pro, "watch", alert));
  await service("pro", "worker").record(pro, `resolve-${alert.incident}`, alert);
  await assert.rejects(aPro.record(pro, "normal", request(d, "normal", 1, now)), /review/);
  await root`insert into workforce.principal(id,name,email,owner,"emailVerified","createdAt","updatedAt")
 select x,x,x||'@staff.invalid',x='owner',true,now(),now() from unnest(array['owner','staff']) x`;
  const staff = connect("p_staff");
  pools.push(staff);
  const office = directory(staff, undefined, false);
  office.verify("staff");
  const cookie = sessionCookie(await office.request({ action: "signin" }), "staff");
  assert.equal(
    (
      await office.request(
        {
          action: "resolve",
          actor: "staff",
          revision: 1,
          decision: crypto.randomUUID(),
          scope: pro,
          incident: alert.incident,
          reason: "false-positive",
        },
        cookie,
      )
    ).status,
    403,
  );
  assert.equal((await root`select from workforce.interventions where outcome='denied'`).length, 1);
}
async function spendingRace(identity: postgres.Sql) {
  const scope = await seed("preview");
  const [device] = await devices("preview");
  const pool = connect("preview_gateway");
  pools.push(pool);
  const gateway = meter(pool, cache);
  const desk = drizzle(identity);
  const read = () => desk.transaction((db) => personal(db, "preview", scope, "preview"));
  await service("preview", "receipts").record(scope, "deposit", purchase());
  await service("preview", "account").record(scope, "consent", enable);
  const view = await read();
  const proposal = {
    version: "usage-1",
    scope,
    term: view.term,
    expected: view.revision,
    revision: 1,
    change: { control: "daily", capUSD: "1.000000" },
  } as const;
  const propose = async (sid: string) => {
    const operation = crypto.randomUUID();
    const sequence = (await read()).sequence;
    const result = await desk.transaction((db) =>
      spending(db, "preview", sid, 1, {
        ...proposal,
        operation,
        action: "preview-spending",
        sequence,
      }),
    );
    assert.ok(result.ok);
    return {
      projected: await result.json(),
      confirm: () =>
        desk.transaction((db) =>
          spending(db, "preview", sid, 1, {
            ...proposal,
            operation,
            action: "spending",
            consent: "change-control",
          }),
        ),
    };
  };
  const stale = await propose("preview");
  await gateway.repair(scope);
  const hold = request(device, "open", 1000000, Date.now(), "manual", 2);
  await gateway.record(scope, "reserve", hold);
  assert.equal((await stale.confirm()).status, 409);
  const [a, b] = await Promise.all([propose("preview"), propose("preview-other")]);
  assert.equal(a.projected.daily.pending, 24000000);
  assert.equal(a.projected.daily.remaining, 0);
  assert.equal((await read()).daily.limitUSD, null);
  const results = await Promise.all([a.confirm(), b.confirm()]);
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
  const saved = await read();
  assert.deepEqual(saved.daily, a.projected.daily);
  assert.equal(saved.balances.purchased, 96000000);
  await assert.rejects(gateway.record(scope, "submit", dispatch(hold)));
  await gateway.record(scope, "release", { type: "cancel", ...target(hold) });
}
async function expireReservations() {
  const scope = await seed("expired");
  const [device] = await devices("expired");
  const gateway = service("expired", "gateway"),
    account = service("expired", "account");
  await account.record(scope, "open", term("Free", now));
  await account.record(scope, "allow", enable);
  await service("expired", "receipts").record(scope, "cash", purchase());
  await gateway.repair(scope);
  const included = request(device, "hold", 18750, now, "eligible", 2);
  const cash = request(device, "cash-hold", 500, now, "manual", 2);
  const unknown = request(device, "unknown", 10, now, "manual", 2);
  for (const r of [included, cash, unknown]) await gateway.record(scope, r.operation, r);
  await gateway.record(scope, "send", dispatch(unknown));
  now = included.expires;
  const before = await gateway.inspect(scope);
  assert.equal(windows(before, now).available, 0);
  assert.equal(periods(before, now).daily.pending, 510 * 24);
  await gateway.repair(scope);
  await gateway.repair(scope);
  const after = await gateway.inspect(scope);
  assert.equal(after.seq, before.seq + 2);
  assert.equal(after.attempts.get(unknown.attempt)?.status, "unknown");
  assert.equal(windows(after, now).available, 18750);
  assert.equal(periods(after, now).daily.pending, 10 * 24);
  await gateway.record(scope, "void", { type: "void", ...target(unknown), proof: "no-send" });
  assert.equal(periods(await gateway.inspect(scope), now).daily.pending, 0);
}
async function tiedReservations() {
  const scope = await seed("tied");
  const [one, two] = await devices("tied");
  const account = service("tied", "account"),
    receipts = service("tied", "receipts"),
    gateway = service("tied", "gateway");
  await account.record(scope, "open", term("Free", now));
  await account.record(scope, "allow", enable);
  for (const lot of ["z", "a"]) await receipts.record(scope, lot, purchase(lot, "0.120000", now));
  await gateway.repair(scope);
  const requests = [
    request(one, "one", 50000, now, "manual", 2),
    request(two, "two", 50000, now, "manual", 2),
  ];
  await Promise.all(requests.map((r) => gateway.record(scope, r.operation, r)));
  const book = await gateway.inspect(scope);
  assert.deepEqual(
    Array.from(book.attempts.values(), (a) => a.parts[0]?.lot),
    ["z", "a"],
  );
  await assert.rejects(
    gateway.record(scope, "third", request(one, "extra", 1, now, "manual", 2)),
    /insufficient/,
  );
}
async function staffReview() {
  const staff = connect("p_staff");
  pools.push(staff);
  const office = directory(staff, undefined, false);
  async function session(who: string) {
    office.verify(who);
    return sessionCookie(await office.request({ action: "signin" }), "staff");
  }
  const owner = await session("owner"),
    other = await session("staff");
  const current = async () =>
    staffView.parse(await (await office.request({ action: "view" }, owner)).json());
  const view = await current(),
    alert = view.budget?.incidents[0];
  assert.ok(alert);
  assert.equal(alert.atRisk, 3000000);
  assert.equal(alert.pending, 3000000);
  assert.equal(alert.evidence.length, 3);
  const [sid] = await root`select id from workforce.session where "userId"='owner'`;
  assert.ok(sid);
  // Test the SQL boundary independently of the optional 2,500-account run.
  await assert.rejects(
    root.begin(async (tx) => {
      await tx`insert into metering.costs values
      (${alert.scope},1,${Date.UTC(2000, 0, 1)},9599999999,0,0,0,0),
      (${alert.scope},2,${Date.UTC(2000, 1, 1)},9600000000,0,0,0,0),
      (${alert.scope},3,${Date.UTC(2000, 2, 1)},30000000000,0,0,0,0)`;
      await tx`set local session authorization p_staff`;
      const [result] =
        await tx`select metering.report(${sid.id},${Date.UTC(2000, 3, 1)},${epoch}) as report`;
      assert.deepEqual(result?.report.previous, [
        { month: "2000-03", parts: 30000000000 },
        { month: "2000-02", parts: 9600000000 },
      ]);
      throw new Error("discard synthetic cost rows");
    }),
    /discard synthetic cost rows/,
  );
  const [item] =
    await staff`select metering.report(${sid.id},${epoch},${epoch + 86400000}) as report`;
  assert.deepEqual(item?.report.sums, {
    free: 900000,
    subscription: 0,
    purchased: 60000018,
    promotion: 10,
    goodwill: 20,
  });
  await assert.rejects(staff`select * from metering.costs`, { code: "42501" });
  await assert.rejects(db`select * from metering.costs`, { code: "42501" });
  await assert.rejects(root`delete from metering.costs`);
  const command = {
    action: "resolve",
    decision: crypto.randomUUID(),
    revision: view.revision,
    actor: "owner",
    scope: alert.scope,
    incident: alert.incident,
    reason: "false-positive",
  };
  const exercise = {
    action: "exercise",
    actor: "owner",
    reason: "case-review",
    resource: crypto.randomUUID(),
    revision: view.revision,
    permission: "support",
    operation: crypto.randomUUID(),
  };
  assert.equal((await office.request(exercise, owner)).status, 403);
  assert.equal(
    (await office.request({ ...command, decision: exercise.operation }, owner)).status,
    409,
  );
  assert.equal((await office.request(command, other)).status, 403);
  assert.equal(
    (
      await office.request(
        { ...command, decision: crypto.randomUUID(), incident: crypto.randomUUID() },
        owner,
      )
    ).status,
    409,
  );
  const gateway = service("pro", "gateway");
  now = Date.now();
  const [fresh] =
    await root`insert into identity.session(id,"userId",token,"expiresAt","createdAt","updatedAt") values('restored','pro','restored',now()+interval '1 hour',now(),now()) returning id`;
  assert.ok(fresh);
  const [link] =
    await root`insert into identity.connection(principal,label,challenge,proof,session_id) values('pro','pro',gen_random_uuid(),gen_random_uuid()::text::bytea,'restored') returning device`;
  assert.ok(link);
  const resume = request(String(link.device), "resume", 1, now);
  await gateway.repair(alert.scope);
  await assert.rejects(gateway.record(alert.scope, "resume", resume), /review/);
  assert.equal((await gateway.inspect(alert.scope)).incident, alert.incident);
  await assert.rejects(staff`select * from metering.entries(${alert.scope},${sid.id})`, {
    code: "42501",
  });
  const pending = await office.request(
    { ...command, decision: crypto.randomUUID(), reason: "loop-stopped" },
    owner,
  );
  assert.equal(pending.status, 409);
  assert.deepEqual(await pending.json(), { error: "pending-work" });
  await root`update identity.member set active=false where scope=${alert.scope}`;
  assert.ok((await office.request(command, owner)).ok);
  const [release] =
    await root`select body::jsonb->>'id' as id,active from metering.journal join identity.member using(scope) where scope=${alert.scope} and result::jsonb ? 'closed'`;
  assert.equal(release?.id, `resolve-${command.decision}`);
  assert.equal(release?.active, false);
  await root`update identity.member set active=true where scope=${alert.scope}`;
  await root`insert into identity.session(id,"userId",token,"expiresAt","createdAt","updatedAt") values('after-review','pro','after-review',now()+interval '1 hour',now(),now())`;
  const [live] =
    await root`insert into identity.connection(principal,label,challenge,proof,session_id) values('pro','pro',gen_random_uuid(),gen_random_uuid()::text::bytea,'after-review') returning device`;
  assert.ok(live);
  assert.ok((await office.request(command, owner)).ok);
  assert.equal(
    (await office.request({ ...exercise, operation: command.decision }, owner)).status,
    409,
  );
  assert.equal((await current()).budget?.incidents.length, 0);
  assert.equal((await gateway.inspect(alert.scope)).incident, null);
  now = Date.now();
  assert.equal(
    (await gateway.record(alert.scope, "resume", request(String(live.device), "resume", 1, now)))
      .fresh,
    true,
  );
  assert.equal((await root`select * from workforce.interventions`).length, 5);
  if (process.argv.includes("--portfolio")) {
    const identity = connect("p_identity");
    pools.push(identity);
    const { portfolioLoad } = await import("./portfolio.ts");
    await portfolioLoad(root, identity, current);
  }
}
async function evidenceUpgrade(migration: string) {
  const rollback = new Error("Rollback isolated mail upgrade");
  await assert.rejects(
    root.begin(async (tx) => {
      await tx`insert into mail.job
        (family,event,recipient,purpose,language,created,deadline,stop,late,attempts,
         receipt,message,submission,current_view)
        select 'device',id,gen_random_uuid(),'linked','en',1,2,stopped,stopped,1,
          '{}'::jsonb,id,id,'{"state":"dispatching","revision":2}'::jsonb
        from (values ('held',true),('active',false)) as jobs(id,stopped)`;
      await tx.unsafe(migration).simple();
      const rows = await tx`select event,evidence_due::int as due from mail.job
        where family='device' and event in ('active','held') order by event`;
      assert.deepEqual(
        [...rows],
        [
          { event: "active", due: null },
          { event: "held", due: 0 },
        ],
      );
      throw rollback;
    }),
    (error) => error === rollback,
  );
}

async function restore() {
  const [tied] = await root`select scope from identity.member where principal='tied'`;
  assert.ok(tied);
  const original = await service("tied", "gateway").inspect(String(tied.scope));
  assert.deepEqual(
    Array.from(original.attempts.values(), (a) => a.parts[0]?.lot),
    ["z", "a"],
  );
  const [row] = await root`select scope from identity.member where principal='left'`;
  assert.ok(row);
  const s = String(row.scope);
  now = epoch + 18000000 + 60000;
  const [, two] = await devices("left");
  const pending = (await b.inspect(s)).operations.get("pending")?.request;
  assert.ok(pending);
  await assert.rejects(b.record(s, "unknown", dispatch(pending)), /owner/);
  assert.equal((await a.inspect(s)).operations.get("pending")?.status, "unknown");
  assert.equal((await root`select from identity.session`).length, 0);
  await root`update identity.member set active=false where principal='left'`;
  await assert.rejects(b.record(s, "redelivery", settle(pending)), /conflict/);
  const result = await b.record(s, "paid", settle(pending));
  assert.equal(result.settlement?.provider, 18750);
  await root`update identity.member set active=true where principal='left'`;
  const book = await a.inspect(s);
  assert.equal(windows(book, now).monthly.used, 18750);
  assert.equal(windows(book, now).five?.reset, null);
  assert.equal(book.lots.get("cash")?.spent, 60000000);
  await root`insert into identity.session(id,"userId",token,"expiresAt","createdAt","updatedAt") values('fresh','left','fresh',now()+interval '1 hour',now(),now())`;
  const [newDevice] =
    await root`insert into identity.connection(principal,label,challenge,proof,session_id) values('left','new',gen_random_uuid(),gen_random_uuid()::text::bytea,'fresh') returning device`;
  assert.ok(newDevice);
  const fresh = request(String(newDevice.device), "fresh", 1, now, "eligible", 2);
  await assert.rejects(a.record(s, "new-device", fresh), /cache/);
  await a.repair(s);
  await a.record(s, "new-device", fresh);
  await assert.rejects(a.record(s, "after", request(two, "after", 1, now, "eligible", 2)), /owner/);
}
try {
  if (process.argv[2] === "seed") {
    previousReader();
    examples();
    limitsSuite();
    individualSuite();
    for (const file of readdirSync("packages/database/migrations").sort()) {
      if (file >= "011-") break;
      await root.unsafe(readFileSync(`packages/database/migrations/${file}`, "utf8")).simple();
    }
    await races();
    await Promise.all(pools.splice(0).map((p) => p.end()));
    const identity = connect("p_identity");
    pools.push(identity);
    now = Date.UTC(2026, 11, 22);
    assert.equal(await requiresGatewayReader(), false);
    const gateway: Parameters<typeof gatewaySuite>[0] = {
      root,
      connect,
      identity,
      seed,
      service,
      disconnect: async () => {
        await Promise.all(pools.splice(1).map((p) => p.end()));
      },
      time: () => now,
      advance: (ms) => {
        now += ms;
      },
    };
    await gatewaySuite(gateway);
    assert.equal(await requiresGatewayReader(), true);
    await root.begin(async (tx) => {
      // Older preferences stored only the currency. Keep the existing accounts for recovery.
      await tx`update identity.member set currency='EUR' where principal='left' and currency='USD'`;
      await tx
        .unsafe(readFileSync("packages/database/migrations/014-checkout.sql", "utf8"))
        .simple();
      const legacy = await tx`select principal,currency,chosen_currency from identity.member
        where principal in ('left','right') order by principal`;
      assert.deepEqual(
        legacy.map((r) => [r.principal, r.currency, r.chosen_currency]),
        [
          ["left", "EUR", true],
          ["right", "USD", false],
        ],
      );
      await tx`update identity.member set currency='USD',chosen_currency=false where principal='left'`;
    });
    await root
      .unsafe(readFileSync("packages/database/migrations/015-merchant.sql", "utf8"))
      .simple();
    const checkUpgrade = await beforeCheckoutGuards({ root, seed, connect, cache });
    await root
      .unsafe(readFileSync("packages/database/migrations/016-checkout-guards.sql", "utf8"))
      .simple();
    await root
      .unsafe(readFileSync("packages/database/migrations/017-subscriptions.sql", "utf8"))
      .simple();
    await root
      .unsafe(readFileSync("packages/database/migrations/018-finance.sql", "utf8"))
      .simple();
    await root
      .unsafe(readFileSync("packages/database/migrations/019-hodeconnect.sql", "utf8"))
      .simple();
    for (const file of [
      "020-operations",
      "021-management",
      "022-support",
      "023-support-mail",
      "024-mail-evidence",
      "025-mail-summary",
      "026-campaigns",
      "027-campaign-report",
      "028-campaign-guards",
      "029-campaign-report",
      "030-campaign-integrity",
      "031-plan-catalog",
      "032-campaign-pricing",
    ]) {
      const migration = readFileSync(`packages/database/migrations/${file}.sql`, "utf8");
      if (
        [
          "020-operations",
          "021-management",
          "024-mail-evidence",
          "025-mail-summary",
          "026-campaigns",
          "027-campaign-report",
          "028-campaign-guards",
          "029-campaign-report",
          "030-campaign-integrity",
          "031-plan-catalog",
          "032-campaign-pricing",
        ].includes(file)
      ) {
        // Simulate a custodian with table privileges but without BYPASSRLS.
        await assert.rejects(
          root.begin(async (tx) => {
            await tx`create role limited_custodian nologin nobypassrls`;
            await tx`grant usage on schema metering,checkout,mail to limited_custodian`;
            await tx`grant select on metering.journal,checkout.settings,mail.job to limited_custodian`;
            await tx`set local role limited_custodian`;
            await tx.unsafe(migration).simple();
          }),
          /row-level security/,
        );
      }
      if (file === "024-mail-evidence") await evidenceUpgrade(migration);
      await root.unsafe(migration).simple();
    }
    // Read the old fixture only after expanding all dependencies of the new reader.
    await checkUpgrade();
    await paidCapacity(gateway);
    await gateway.disconnect();
    await checkoutSuite({ root, seed, connect, cache });
    await subscriptions({ root, seed, connect, cache });
    await returnsSuite({ root, seed, connect, cache });
    await managementSuite({ root, seed, connect, cache });
    await campaignSuite({ root, seed, connect, cache });
    await campaignReportChecks({ root, seed, connect, cache });
    await supportSuite({ root, seed, connect, cache });
    await mailSuite({ root, seed, connect, cache });
    await summaryChecks({ root, connect });
    await verifySnapshot(root, true);
    await verifyOwners(root, true);
  } else {
    await restore();
    const previousTime = now;
    now = Date.UTC(2026, 11, 23);
    await restoredGateway(root, service);
    now = previousTime;
    await staffReview();
    await restoredCheckout({ root, connect });
    await restoredCampaign({ root, connect });
    await afterMailRestore({ root, connect });
    await resumeSupport({ root, connect });
  }
  console.log("Private usage journal passed", process.argv[2], redis ? "Redis" : "memory");
} finally {
  await Promise.all([...pools.map((p) => p.end()), root.end(), cache.close()]);
}
