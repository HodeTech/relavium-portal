import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { environment } from "./environment.ts";

const proofFile = () => join(environment().socket, "merchant-fixture");

import type postgres from "postgres";
import type { Merchant } from "../apps/api/src/checkout/merchant.ts";
import { billingImpact } from "../apps/api/src/checkout/period.ts";
import { charge } from "../apps/api/src/checkout/policy.ts";
import { checkout } from "../apps/api/src/checkout/service.ts";
import { day } from "../apps/api/src/ledger/model.ts";
import { type Mirror, meter } from "../apps/api/src/ledger/store.ts";
import { anniversary, windows } from "../apps/api/src/ledger/windows.ts";
import {
  type CheckoutAction,
  type Item,
  prices,
  type Quote,
  quote as readQuote,
  shortcuts,
} from "../packages/contracts/src/checkout.ts";
import { campaign } from "./fixtures/campaigns.ts";
import { DodoFixture } from "./fixtures/dodo.ts";
import { dispatch, enable, request, settle, term } from "./fixtures/ledger.ts";
import { fixturePrices, Rail } from "./fixtures/rail.ts";

export type Setup = {
  root: postgres.Sql;
  connect: (name: string) => postgres.Sql;
  seed: (name: string) => Promise<string>;
  cache: Mirror;
};
const business = { kind: "business", recipient: "Sample Shop", country: "DE" } as const;
const rule = { cents: 500, threshold: 900, cap: 500 };
const manual = { kind: "manual", cents: 1000 } as const;
async function session(db: postgres.Sql, name: string, sid: string) {
  await db`insert into identity.session(id,"userId",token,"expiresAt","createdAt","updatedAt") values(${sid},${name},${sid},now()+interval '1 hour',now(),now())`;
}
export async function fixture(
  { root, connect, seed, cache }: Setup,
  name: string,
  routed?: "saved" | "hosted" | ((scope: string) => Merchant),
  start = Date.UTC(2026, 0, 31, 9),
) {
  let now = start;
  const clock = () => now;
  const scope = await seed(name),
    sid = `${name}-web`;
  await session(root, name, sid);
  const account = connect(`${name}_account`),
    receipts = connect(`${name}_receipts`),
    gateway = connect(`${name}_gateway`);
  const merchant = new DodoFixture(scope, clock, routed === "hosted");
  const rail = new Rail(),
    rates = fixturePrices(),
    service = checkout(
      account,
      receipts,
      routed
        ? {
            merchant: typeof routed === "function" ? routed(scope) : merchant.adapter(),
            capture: rail.capture.bind(rail),
          }
        : rail,
      () => rates,
      clock,
    );
  const plans = meter(account, cache, clock),
    funds = meter(receipts, cache, clock),
    usage = meter(gateway, cache, clock);
  await plans.record(scope, "opening", term("Free", now));
  function action(command: CheckoutAction["command"], expected = 1): CheckoutAction {
    return {
      action: "checkout",
      version: "checkout-1",
      scope,
      command,
      revision: 3,
      expected,
      operation: crypto.randomUUID(),
    };
  }
  const read = () => service.customer(sid, action({ kind: "read" }));
  const submit = async (command: CheckoutAction["command"]) =>
    service.customer(sid, action(command, (await read()).revision));
  await assert.rejects(service.customer(name, action({ kind: "read" })));
  await submit({ kind: "profile", profile: business });
  const saved = await submit({ kind: "save" });
  assert.equal(saved.currency, "EUR");
  const preview = async (item: Item) => {
    const q = (await submit({ kind: "preview", item })).preview;
    assert.ok(q);
    return q;
  };
  const order = async (item: Item) => {
    const q = await preview(item);
    await submit({ kind: "confirm", order: q.id, consent: "pay-usd" });
    return q;
  };
  const pay = async (item: Item) => {
    const q = await order(item);
    rail.event(q.id, "paid", now);
    assert.equal(await service.poll(scope, q.id), "paid");
    return q;
  };
  return {
    scope,
    rail,
    merchant,
    receipts,
    service,
    usage,
    plans,
    account,
    funds,
    sid,
    action,
    submit,
    read,
    preview,
    order,
    pay,
    clock,
    rates,
    advance: (ms: number) => {
      now += ms;
    },
    close: () => Promise.all([account.end(), receipts.end(), gateway.end()]),
  };
}
type Lab = Awaited<ReturnType<typeof fixture>>;
async function outcomes(l: Lab, root: postgres.Sql) {
  const { scope, service, submit, preview, read, rail, sid, clock, usage } = l;
  for (const cents of [499, 20001, 500.1]) await assert.rejects(preview({ ...manual, cents }));
  const expired = await preview(manual);
  l.advance(300000);
  await assert.rejects(submit({ kind: "confirm", order: expired.id, consent: "pay-usd" }));
  const q = await preview(manual);
  l.rates.taxBps = 5;
  await assert.rejects(submit({ kind: "confirm", order: q.id, consent: "pay-usd" }));
  l.rates.taxBps = 0;
  l.advance(1000);
  const pay = l.action({ kind: "confirm", order: q.id, consent: "pay-usd" }, q.revision);
  rail.interrupted = true;
  await assert.rejects(service.customer(sid, pay), /lost acknowledgement/);
  rail.interrupted = false;
  assert.equal((await service.customer(sid, pay)).inFlight?.order, q.id);
  assert.equal(rail.sent.size, 1);
  await assert.rejects(service.customer(sid, { ...pay, command: { kind: "save" } }));
  await assert.rejects(preview(manual));
  assert.equal(await service.poll(scope, q.id), "pending");
  assert.equal((await usage.inspect(scope)).lots.size, 0);
  rail.event(q.id, "paid", q.created);
  await assert.rejects(service.poll(scope, q.id), /time/);
  rail.event(q.id, "unknown", clock(), 2);
  assert.equal(await service.poll(scope, q.id), "review");
  l.advance(1000);
  rail.event(q.id, "paid", clock() - 1000, 1);
  assert.equal(await service.poll(scope, q.id), "review");
  const success = rail.event(q.id, "paid", clock(), 3);
  for (const change of [
    { total: 0 },
    { total: 500 },
    { purpose: { kind: "subscription", plan: "One", months: 1 } },
    { order: crypto.randomUUID() },
    { payment: crypto.randomUUID() },
    { scope: crypto.randomUUID() },
    { currency: "EUR" },
    { environment: "production" },
  ]) {
    rail.records.set(q.id, { ...success, intent: { ...success.intent, ...change } });
    await assert.rejects(service.poll(scope, q.id));
  }
  rail.records.set(q.id, success);
  l.advance(5000);
  // Fail after the journal append. All dependent rows must roll back.
  await root`alter table checkout.notices add constraint interrupt check(false) not valid`;
  try {
    await assert.rejects(service.poll(scope, q.id));
  } finally {
    await root`alter table checkout.notices drop constraint interrupt`;
  }
  assert.equal((await usage.inspect(scope)).lots.size, 0);
  await Promise.all([service.poll(scope, q.id), service.poll(scope, q.id)]);
  rail.event(q.id, "paid", success.captured ?? 0, 4);
  assert.equal(await service.poll(scope, q.id), "paid");
  const book = await usage.inspect(scope);
  assert.equal(book.lots.size, 1);
  assert.equal(book.lots.get(`paid-${q.id}`)?.issued, success.captured);
  assert.equal(book.term?.plan, "Free");
  assert.equal(book.policy.extra, false);
  assert.equal((await read()).recharge, null);
  const doc = { kind: "document", order: q.id } as const;
  await submit({
    kind: "profile",
    profile: { kind: "personal", recipient: "Example", country: "TR" },
  });
  assert.deepEqual((await submit(doc)).document?.quote.profile, business);
  const payout = {
    currency: "USD",
    payment: success.intent.payment,
    gross: 1000,
    fees: 50,
    refunds: 0,
    chargebacks: 0,
    transfers: 0,
    payout: 950,
  };
  for (let i = 0; i < 2; i++) assert(await service.payout(scope, q.id, payout));
  assert.equal(await service.payout(scope, q.id, { ...payout, payout: 1000 }), false);
  rail.interrupted = true;
  await assert.rejects(service.deliver(scope));
  rail.interrupted = false;
  await service.deliver(scope.toUpperCase());
  assert.equal(rail.notices.size, 1);
  assert.equal(
    rail.notices.get(`${scope}/${q.id}`)?.link,
    `https://portal.invalid/account#receipt=${q.id}`,
  );
  return q.id;
}
// Replay the full offer matrix at the protocol boundary with a synthetic
// tax rate. No second ledger effect is submitted for the original quote.
async function checkDodoOffer(original: Quote) {
  const quote = { ...original, ...charge(original.item, 2000) };
  const { scope, created, profile, item } = quote;
  const f = new DodoFixture(scope, () => created);
  if (profile.kind === "personal")
    f.config.recipient = { name: profile.recipient, country: profile.country, zipcode: "00000" };
  const m = f.adapter();
  const p = {
    quote,
    authorized: created,
    payment: crypto.randomUUID(),
    customer: m.customer,
    product: m.product(quote),
    method: m.method(0),
    links: {},
  };
  if (item.kind === "subscription") {
    const period = item.months === 1 ? "month" : "year";
    assert.equal(p.product, `pdt_${item.plan}_${period}`);
  } else assert.equal(p.product, "pdt_funds");
  f.tax = original.principal / 5;
  await m.prepare(p);
  const links = await m.start(p);
  assert.equal(f.creates, 1);
  assert.equal(f.result.total_amount, original.principal + f.tax);
  const proof = m.verify(f.event(), created);
  assert.equal(proof.correlation, p.payment);
  const purchase = { ...p, links };
  assert.equal((await m.read(purchase, proof.signal)).state, "paid");
  f.result.currency = "EUR";
  assert.equal((await m.read(purchase, proof.signal)).state, "review");
  f.result.currency = "USD";
  f.result.tax = f.tax + 1;
  assert.equal((await m.read(purchase, proof.signal)).state, "review");
}
async function paymentPosts(root: postgres.Sql, scope: string, order: string) {
  const key = `paid-${order}`;
  const posts =
    await root`select from metering.journal where scope=${scope} and body::jsonb->>'id'=${key}`;
  return posts.length;
}

function campaignQuote(original: Quote) {
  const discount = {
    kind: "discount",
    plan: "Plus",
    id: crypto.randomUUID(),
    revision: 1,
    cents: 399,
    days: null,
  } as const;
  const promoted = (cents: number) => {
    const b = { ...discount, cents };
    return readQuote.parse({ ...original, benefits: [b], ...charge(original.item, 5000, b) });
  };
  // A 50% synthetic tax on 1601 and 1599 cents rounds opposite half-cent ties to even.
  const high = promoted(399),
    low = promoted(401);
  assert.deepEqual([high.total, high.rounding, low.total, low.rounding], [2402, 5000, 2398, -5000]);
  assert(!readQuote.safeParse({ ...high, benefits: undefined }).success);
  assert(!readQuote.safeParse({ ...high, benefits: [discount, discount] }).success);
  assert(!readQuote.safeParse({ ...high, cycle: undefined }).success);
  assert(!readQuote.safeParse({ ...high, item: { ...original.item, months: 12 } }).success);
  assert(!readQuote.safeParse({ ...high, principal: 2000 }).success);
  const merchant = new DodoFixture(original.scope, () => original.created).adapter();
  assert.throws(() => merchant.product(high), /merchant/);
}

async function checkPlan(
  l: Lab,
  root: postgres.Sql,
  foreign: string,
  plan: keyof typeof prices,
  months: 1 | 12,
  n: number,
) {
  const { scope, read, service, usage, submit } = l;
  await assert.rejects(submit({ kind: "document", order: foreign }));
  const item = { kind: "subscription", plan, months } as const;
  if (n === 1) {
    const aborted = await l.order(item);
    l.rail.event(aborted.id, "declined", l.clock());
    await service.poll(scope, aborted.id);
    assert.equal((await usage.inspect(scope)).term?.plan, "Free");
  }
  const q = n === 1 ? await blockedCapture(l, root, item) : await l.pay(item);
  if (plan === "Plus" && months === 1) campaignQuote(q);
  assert.equal(
    q.total,
    Number([1000, 2000, 5000, 10000, 20000][Math.floor((n - 1) / 2)]) * (months === 1 ? 1 : 10),
  );
  await checkDodoOffer(q);
  const book = await usage.inspect(scope);
  assert.equal(book.term?.plan, plan);
  assert.equal(book.term?.months, months);
  assert.equal(book.free?.id, "start");
  for (let i = 0; i < months; i++) {
    const month = windows(book, anniversary(l.clock(), i)).monthly;
    assert.equal(month.reset, anniversary(l.clock(), i + 1));
    assert.equal(month.used, 0);
  }
  assert.equal(
    windows(book, l.clock()).monthly.limit,
    [5000000, 10000000, 25000000, 50000000, 100000000][Math.floor((n - 1) / 2)],
  );
  await assert.rejects(l.preview(item));
  const second = await submit({ kind: "save" });
  const backup = second.methods[1];
  assert(backup && second.primary);
  await submit({ kind: "backup", method: backup });
  await submit({ kind: "recharge", taxBps: 0, rule });
  const end = (await read()).renewal;
  assert(end);
  assert.equal(end, months === 1 ? Date.UTC(2026, 1, 28, 9) : Date.UTC(2027, 0, 31, 9));
  if (n === 1) {
    assert.equal(book.operations.get("active")?.plan, "Free");
    assert.equal(book.operations.get("active")?.actual?.provider, 1);
    assert.equal(windows(book, l.clock()).monthly.used, 0);
  }
  if (n === 1) await service.cancellation(scope, `paid-${q.id}`);
  l.advance(end - l.clock());
  if (n <= 2)
    await l.plans.record(scope, "return", { ...term("Free", l.clock()), term: "returned" });
  const state = await read();
  if (n === 1) assert.equal(state.recharge, null);
  else {
    assert.equal(state.reason, "retry");
    assert.equal(
      await service.simulatedBackup(
        scope,
        `paid-${q.id}`,
        second.primary,
        "unknown",
        state.revision,
      ),
      null,
    );
    assert.equal(
      await service.simulatedBackup(
        scope,
        `paid-${q.id}`,
        second.primary,
        "declined",
        state.revision,
      ),
      backup,
    );
    if (n === 2) await submit({ kind: "recharge", taxBps: 0, rule: null });
    l.advance(3 * day);
    assert.equal((await read()).recharge, null);
  }
}
async function planMatrix(setup: Setup, foreign: string) {
  let n = 0;
  for (const plan of Object.keys(prices) as (keyof typeof prices)[]) {
    for (const months of [1, 12] as const) {
      const l = await fixture(setup, `plan${n++}`);
      try {
        await checkPlan(l, setup.root, foreign, plan, months, n);
      } finally {
        await l.close();
      }
    }
  }
}
async function automatic(l: Lab, root: postgres.Sql) {
  const { scope, usage, plans, submit, service, rail, clock, read } = l;
  const [row] = await root`select device from identity.connection where principal='buyer' limit 1`;
  assert(row);
  const second = await submit({ kind: "save" });
  const backup = second.methods[1];
  assert(backup && second.primary);
  await submit({ kind: "backup", method: backup });
  l.rates.taxBps = 2000;
  await assert.rejects(submit({ kind: "recharge", taxBps: 2000, rule }));
  const taxable = { ...rule, cap: 600 };
  await submit({ kind: "recharge", taxBps: 2000, rule: taxable });
  l.rates.taxBps = 2100;
  assert.equal((await read()).reason, "tax");
  l.rates.taxBps = 2000;
  assert.equal((await read()).reason, "tax");
  await submit({ kind: "recharge", taxBps: 2000, rule: taxable });
  assert.deepEqual((await submit({ kind: "default", method: backup })).recharge, taxable);
  await submit({ kind: "default", method: second.primary });
  await submit({ kind: "backup", method: backup });
  await plans.record(scope, "enable", enable);
  await usage.repair(scope);
  const r = request(String(row.device), "consume", 500000, clock(), "manual", 2);
  await usage.record(scope, "reserve", r);
  assert.equal(await service.trigger(scope), undefined);
  await usage.record(scope, "dispatch", dispatch(r));
  await usage.record(scope, "settle", settle(r));
  assert.equal(
    (await submit({ kind: "recharge", taxBps: 2000, rule: { ...taxable, cap: 700 } })).armed,
    true,
  );
  await submit({ kind: "recharge", taxBps: 2000, rule: taxable });
  const orders = (await Promise.all([service.trigger(scope), service.trigger(scope)])).filter(
    Boolean,
  );
  assert.equal(orders.length, 1);
  const id = orders[0];
  assert(id);
  assert.equal(rail.sent.get(id)?.method, second.primary);
  assert.equal((await read()).pending, 600);
  l.advance(day);
  assert.equal((await read()).remaining, 0);
  await submit({ kind: "recharge", taxBps: 0, rule: null });
  rail.event(id, "paid", clock());
  await service.poll(scope, id);
  assert.equal((await read()).recharge, null);
  assert.equal((await usage.inspect(scope)).lots.get(`paid-${id}`)?.amount, 50000000);
  l.rates.taxBps = 0;
  const cap = await submit({ kind: "recharge", taxBps: 0, rule });
  assert.equal(cap.committed, 600);
  assert.equal(cap.reason, "cap");
  await l.pay({ ...manual, cents: 500 });
  assert.equal((await read()).committed, 600);
  await service.deliver(scope);
  assert.equal(rail.notices.get(`${scope}/${id}`)?.purpose, "recharge-paid");
  const lot = `paid-${id}`;
  await l.funds.record(scope, "file", { type: "file", lot, claim: "claim" });
  assert.equal((await read()).reason, "paused");
  assert.equal(await service.trigger(scope), undefined);
  await l.funds.record(scope, "refund", {
    type: "refund",
    lot,
    claim: "claim",
    reference: "reference",
  });
  const count = async () =>
    (await root`select count(*) from checkout.settings where scope=${scope}`)[0]?.count;
  const before = await count();
  for (let i = 0; i < 2; i++)
    assert(
      await service.payout(scope, id, {
        payment: rail.sent.get(id)?.payment,
        currency: "USD",
        gross: 600,
        refunds: 600,
        fees: 20,
        chargebacks: 0,
        transfers: 0,
        payout: -20,
      }),
    );
  assert.equal(await count(), before);
  const after = await read();
  assert.equal(after.history.find((x) => x.order === id)?.refunded, true);
  assert.equal(after.recharge, null);
  await submit({ kind: "remove", method: backup });
  assert.equal((await read()).backup, null);
  l.advance(32 * day);
  await submit({ kind: "recharge", taxBps: 0, rule: { ...rule, threshold: 1350 } });
  const first = rail.sent.get(id);
  assert(first);
  await l.funds.record(scope, "retry-refunded", {
    type: "purchase",
    source: "automatic",
    currency: "USD",
    purpose: "prepaid",
    amountUSD: "5.000000",
    lot,
    origin: `payment-${first.payment}`,
    issued: clock() - 32 * day,
  });
  assert((await read()).recharge);
  const next = request(String(row.device), "again", 500000, clock(), "manual", 2);
  await usage.record(scope, "another", next);
  await usage.record(scope, "send-again", dispatch(next));
  await usage.record(scope, "bill-again", settle(next));
  const failure = await service.trigger(scope);
  assert(failure);
  rail.event(failure, "declined", clock());
  assert.equal(await service.poll(scope, failure), "declined");
  assert.equal(await service.trigger(scope), undefined);
  await service.deliver(scope);
  assert.equal(rail.notices.get(`${scope}/${failure}`)?.purpose, "recharge-failed");
}
export async function buyOne(
  { root, connect }: Pick<Setup, "root" | "connect">,
  scope: string,
  name: string,
  clock: () => number,
) {
  const a = connect(`${name}_account`),
    r = connect(`${name}_receipts`);
  try {
    const sid = "checkout-browser";
    await session(root, name, sid);
    const rail = new Rail();
    const svc = checkout(a, r, rail, fixturePrices, clock);
    let expected = 1;
    const submit = async (command: CheckoutAction["command"]) => {
      const result = await svc.customer(sid, {
        action: "checkout",
        version: "checkout-1",
        scope,
        revision: 3,
        operation: crypto.randomUUID(),
        expected,
        command,
      });
      expected = result.revision;
      return result;
    };
    await submit({ kind: "profile", profile: business });
    await submit({ kind: "save" });
    const { preview: q } = await submit({
      kind: "preview",
      item: { kind: "subscription", months: 1, plan: "One" },
    });
    assert(q);
    await submit({ kind: "confirm", order: q.id, consent: "pay-usd" });
    rail.event(q.id, "paid", clock());
    assert.equal(await svc.poll(scope, q.id), "paid");
  } finally {
    await Promise.all([a.end(), r.end()]);
  }
}
async function reviewCases(setup: Setup) {
  const { root } = setup;
  const c = await fixture(setup, "collision");
  try {
    const { scope, clock, rail, service } = c;
    const q = await c.order(manual);
    const u = rail.event(q.id, "unknown", clock(), 2);
    assert.equal(await service.poll(scope, q.id), "review");
    const changed = rail.event(q.id, "paid", clock(), 3);
    rail.records.set(q.id, { ...changed, event: u.event });
    assert.equal(await service.poll(scope, q.id), "review");
    rail.event(q.id, "paid", clock(), 4);
    assert.equal(await service.poll(scope, q.id), "review");
    assert.equal((await c.usage.inspect(scope)).lots.size, 0);
    assert.equal(await service.deliver(scope), 0);
    await assert.rejects(c.preview(manual));
    await assert.rejects(root`update checkout.orders set disputed=false where scope=${scope}`);
    await assert.rejects(root`update checkout.evidence set body='{}' where scope=${scope}`);
    await assert.rejects(root`delete from checkout.conflicts where scope=${scope}`);
  } finally {
    await c.close();
  }

  for (const earlier of [false, true]) {
    const name = earlier ? "declinefirst" : "declinelast";
    const l = await fixture(setup, name);
    try {
      const { scope, rail, clock, usage, service } = l;
      const q = await l.order({ kind: "subscription", plan: "One", months: 1 });
      const [device] =
        await root`select device from identity.connection where principal=${name} limit 1`;
      const r = request(String(device?.device), "active", 1, clock());
      await usage.repair(scope);
      await usage.record(scope, "hold", r);
      const paid = rail.event(q.id, "paid", clock(), 3);
      assert.equal(await service.poll(scope, q.id), "review");
      for (const serial of earlier ? [4, 5] : [5, 4]) {
        rail.event(q.id, serial === 4 ? "declined" : "unknown", clock(), serial);
        assert.equal(await service.poll(scope, q.id), "review");
      }
      await usage.record(scope, "close", {
        type: "cancel",
        operation: r.operation,
        attempt: r.attempt,
      });
      rail.records.set(q.id, paid);
      assert.equal(await service.poll(scope, q.id), "review");
      assert.equal((await usage.inspect(scope)).term?.plan, "Free");
      assert((await l.read()).dispute);
    } finally {
      await l.close();
    }
  }
  const reused = await fixture(setup, "reused");
  try {
    const first = await reused.pay(manual);
    const previous = reused.rail.event(first.id, "paid", reused.clock(), 2);
    await reused.service.poll(reused.scope, first.id);
    const second = await reused.order(manual);
    const next = reused.rail.event(second.id, "paid", reused.clock());
    reused.rail.records.set(second.id, { ...next, event: previous.event });
    assert.equal(await reused.service.poll(reused.scope, second.id), "review");
    await assert.rejects(reused.submit({ kind: "document", order: first.id }), /document/);
    assert.equal(await reused.service.deliver(reused.scope), 0);
    assert.equal((await reused.usage.inspect(reused.scope)).lots.size, 1);
  } finally {
    await reused.close();
  }
  const wall = await fixture(setup, "wall");
  try {
    const { scope, clock, service, rail } = wall;
    // Kill the claim transaction after reservation, then wait for safe expiry.
    await root`create function checkout.stop_claim() returns trigger language plpgsql as $$begin raise exception 'stop claim'; end$$`;
    await root`create trigger stop_claim before update of claimed on checkout.orders for each row execute function checkout.stop_claim()`;
    try {
      await assert.rejects(wall.order(manual), /update checkout.orders set claimed/);
    } finally {
      await root`drop function checkout.stop_claim() cascade`;
    }
    assert((await wall.read()).inFlight);
    assert.equal(rail.sent.size, 0);
    wall.advance(300000);
    assert.equal((await wall.read()).history[0]?.status, "cancelled");
    const q = await wall.order(manual);
    wall.advance(day);
    assert.equal((await wall.read()).inFlight?.order, q.id);
    await assert.rejects(root`update checkout.orders set claimed=false where id=${q.id}`);
    await assert.rejects(
      root`update checkout.orders set state='paid',captured=authorized,observed=authorized where id=${q.id}`,
    );
    rail.event(q.id, "unknown", clock(), 2);
    assert.equal(await service.poll(scope, q.id), "review");
    rail.event(q.id, "paid", clock(), 2);
    assert.equal(await service.poll(scope, q.id), "paid");
    await assert.rejects(
      wall.receipts`update checkout.orders set state='pending',captured=null where id=${q.id}`,
    );
    await assert.rejects(
      wall.account`update checkout.orders set captured=captured+1,observed=observed+1 where id=${q.id}`,
    );
    rail.event(q.id, "declined", clock(), 3);
    assert.equal(await service.poll(scope, q.id), "review");
    await assert.rejects(wall.submit({ kind: "document", order: q.id }), /document/);
    assert.equal(await service.deliver(scope), 0);
  } finally {
    await wall.close();
  }

  const late = await fixture(setup, "revchange", "saved");
  try {
    late.merchant.beforeStart = async () => {
      await root`update identity.member set revision=revision+1,language='tr' where scope=${late.scope}`;
    };
    await late.order(manual);
    assert.equal(late.merchant.creates, 0);
    assert.equal((await late.read()).history[0]?.status, "cancelled");
  } finally {
    await late.close();
  }

  const hold = await fixture(setup, "underreview");
  try {
    const item = { kind: "subscription", plan: "One", months: 1 } as const;
    const { scope, plans, clock } = hold;
    const q = await hold.pay(item);
    const paid = `paid-${q.id}`;
    await hold.submit({ kind: "recharge", taxBps: 0, rule });
    await plans.record(scope, "pause", { type: "pause", term: paid, free: "review" });
    assert.equal((await hold.read()).termPaused, true);
    assert.equal((await hold.read()).reason, "paused");
    await assert.rejects(hold.preview(item));
    await hold.pay(manual);
    hold.advance(day);
    await plans.record(scope, "restore", { type: "restore", term: paid });
    hold.advance(Date.UTC(2026, 1, 28, 9) + day - clock());
    await plans.record(scope, "renew", { type: "renew", term: paid, months: 1 });
    hold.advance(Date.UTC(2026, 2, 31, 9) + day - clock());
    await plans.record(scope, "return", { ...term("Free", clock()), term: "returned" });
    assert.equal((await hold.read()).retryUntil, clock() + 3 * day);
    hold.advance(3 * day);
    assert.equal((await hold.read()).recharge, null);
    assert.equal((await hold.submit({ kind: "recharge", taxBps: 0, rule })).reason, "allowed");
    assert.deepEqual((await hold.read()).recharge, rule);
  } finally {
    await hold.close();
  }

  const clash = await fixture(setup, "deliveryclash", "saved");
  try {
    const { scope, clock, merchant: m, service } = clash;
    const q = await clash.order(manual);
    const flow = service.routed;
    assert(flow);
    m.unavailable = true;
    const event = m.event();
    const id = event.headers.get("webhook-id");
    assert(id);
    assert.equal(await flow.ingest(event, clock()), "pending");
    const changed = m.send(
      { ...m.result, payload_type: "Payment", currency: "EUR" },
      "payment.succeeded",
      id,
    );
    for (let i = 0; i < 2; i++) assert.equal(await flow.ingest(changed, clock()), "review");
    m.unavailable = false;
    assert.equal(await flow.ingest(event, clock()), "review");
    assert.equal(await service.poll(scope, q.id), "review");
    assert.equal((await clash.usage.inspect(scope)).lots.size, 0);
    assert.equal(
      (await root`select from checkout.delivery_conflicts where scope=${scope}`).length,
      1,
    );
    await assert.rejects(flow.inspect("not_a_delivery"), /case/);
  } finally {
    await clash.close();
  }
  const freeze = await fixture(setup, "frozen", "saved");
  try {
    const { scope, merchant, service, sid } = freeze;
    const other = (await freeze.submit({ kind: "save" })).methods[1];
    assert(other);
    await freeze.submit({ kind: "backup", method: other });
    await freeze.submit({ kind: "recharge", taxBps: 0, rule });
    const q = await freeze.order(manual);
    await root`update identity.member set active=false where scope=${scope}`;
    assert.equal(await service.routed?.ingest(merchant.event(), freeze.clock()), "review");
    await assert.rejects(service.poll(scope, q.id));
    await assert.rejects(service.customer(sid, freeze.action({ kind: "read" })));
    const [stored] = await root`select id from checkout.deliveries where scope=${scope}`;
    assert.equal(stored?.id, q.id);
    await root`update identity.member set active=true where scope=${scope}`;
    assert.equal(await service.poll(scope, q.id), "paid");
    await session(root, "frozen", "thawed");
    const view = await service.customer("thawed", freeze.action({ kind: "read" }));
    assert.equal(view.recharge, null);
    assert.equal(view.backup, null);
    assert.equal(view.methods.length, 2);
  } finally {
    await freeze.close();
  }

  const fix = await fixture(setup, "corrected");
  const adjust = setup.connect("corrected_correct");
  try {
    const { scope, clock, usage, service } = fix;
    const q = await fix.pay(manual);
    const devices =
      await root`select device from identity.connection where principal='corrected' order by session_id`;
    await fix.plans.record(scope, "enable", enable);
    await usage.repair(scope);
    const consume = async (i: number) => {
      const req = request(String(devices[i]?.device), `usage${i}`, 500000, clock(), "manual", 2);
      await usage.record(scope, `reserve${i}`, req);
      await usage.record(scope, `dispatch${i}`, dispatch(req));
      await usage.record(scope, `settle${i}`, settle(req));
      return req.attempt;
    };
    const attempt = await consume(0);
    const below = await fix.submit({ kind: "recharge", taxBps: 0, rule });
    assert.equal(below.armed, false);
    await meter(adjust, setup.cache, clock).record(scope, "adjust", {
      type: "correct",
      reason: "meter-error",
      attempt,
      lot: `paid-${q.id}`,
      verifiedOvercharge: "1.000000",
      amountUSD: "1.000000",
    });
    assert.equal(await service.trigger(scope), undefined);
    assert.equal((await fix.read()).armed, true);
    await consume(1);
    assert(await service.trigger(scope));
    assert.equal(await service.trigger(scope), undefined);
  } finally {
    await adjust.end();
    await fix.close();
  }
  const cold = await fixture(setup, "cold", "saved");
  try {
    const { merchant: m, scope } = cold;
    m.lost = true;
    const q = await cold.order(manual);
    assert.equal(m.creates, 1);
    m.unavailable = true;
    assert.equal(await cold.service.routed?.ingest(m.event(), cold.clock()), "pending");
    const { config, session, id, result, sub, submitted } = m;
    writeFileSync(
      `${proofFile()}-routed`,
      JSON.stringify({
        scope,
        order: q.id,
        at: cold.clock(),
        config,
        session,
        id,
        result,
        sub,
        submitted,
      }),
      { mode: 0o600 },
    );
  } finally {
    await cold.close();
  }
}

async function restoredMerchant(root: Setup["root"], connect: Setup["connect"]) {
  const { scope, order, at, config, ...remote } = JSON.parse(
    readFileSync(`${proofFile()}-routed`, "utf8"),
  );
  const clock = () => at + 1000;
  const m = new DodoFixture(scope, clock);
  Object.assign(m.config, config);
  Object.assign(m, remote);
  const a = connect("cold_account"),
    r = connect("cold_receipts");
  try {
    const service = checkout(
      a,
      r,
      { merchant: m.adapter(), capture: () => {} },
      fixturePrices,
      clock,
    );
    assert.equal(await service.poll(scope, order), "paid");
    assert.equal(await service.routed?.ingest(m.event(), clock()), "paid");
    assert(service.routed);
    await assert.rejects(service.routed.invoice("cold-web", order));
    await session(root, "cold", "cold-restored");
    assert((await service.routed.invoice("cold-restored", order)).length > 0);
    assert.equal(m.creates, 0);
    assert.equal(await paymentPosts(root, scope, order), 1);
  } finally {
    await Promise.all([a.end(), r.end()]);
  }
}

// Seed the exact pre-016 shape. Backfilling only the dispatch flag would allow
// a subsequent event to settle an order whose evidence ID was already reused.
export async function beforeCheckoutGuards({ root, seed, connect, cache }: Setup) {
  const stub = await seed("oldstub");
  await root`insert into checkout.merchants values (${stub},'prior_stub','old_customer','v1')`;
  const insertLegacy = (
    name: string,
  ) => root`insert into checkout.deliveries(scope,issuer,delivery,fingerprint,event,signal)
    values(${stub},'prior_stub',${name},'private',gen_random_uuid(),'{"kind":"paid","payment":"stub","at":1}')`;
  await insertLegacy("historical");
  const scope = await seed("priorreader");
  const a = connect("priorreader_account"),
    r = connect("priorreader_receipts");
  let at = Date.UTC(2026, 0, 31, 9);
  const clock = () => at;
  const plans = meter(a, cache, clock);
  await plans.record(scope, "open", { ...term("One", at), months: 1 });
  const end = anniversary(at, 1);
  at = end;
  await plans.record(scope, "expired", { ...term("Free", at), term: "returned" });
  at += 3600000;
  const rail = new Rail();
  const id = crypto.randomUUID(),
    payment = crypto.randomUUID(),
    method = crypto.randomUUID();
  const q: Quote = {
    id,
    scope,
    revision: 2,
    policy: "individual-1",
    term: "returned",
    method,
    item: manual,
    profile: business,
    created: at,
    expires: at + 300000,
    currency: "USD",
    ...charge(manual, 0),
  };
  rail.handoff({
    scope,
    order: id,
    payment,
    method,
    purpose: manual,
    total: q.total,
    currency: "USD",
    environment: "private",
  });
  const unknown = rail.event(id, "unknown", at, 1);
  const conflict = { ...rail.event(id, "paid", at, 2), event: unknown.event };
  await root`insert into checkout.orders(scope,id,sequence,payment,quote,state,authorized,observed,serial)
    values(${scope},${id},3,${payment},${root.json(q)},'review',${at},${at},2)`;
  // A new order defaults to pending and cannot coexist with this review.
  await assert.rejects(
    root`insert into checkout.orders(scope,id,sequence,payment,quote,authorized)
         values(${scope},gen_random_uuid(),4,gen_random_uuid(),${root.json(q)},${at})`,
    /checkout_open/,
  );
  await assert.rejects(
    root`update checkout.orders set state='invalid' where scope=${scope}`,
    /orders_state_check/,
  );
  await root`insert into checkout.evidence values(${scope},${unknown.event},${id},${root.json(unknown)})`;
  await root`insert into checkout.conflicts values(${scope},${unknown.event},${id},${root.json(conflict)},${at})`;
  await session(root, "priorreader", "priorreader-web");
  return async () => {
    try {
      const svc = checkout(a, r, rail, fixturePrices, clock);
      assert.equal(
        (await root`select fingerprint from checkout.deliveries where scope=${stub}`)[0]
          ?.fingerprint,
        "private",
      );
      await assert.rejects(insertLegacy("new_record"), /delivery_shape/);
      await assert.rejects(
        root`insert into checkout.delivery_conflicts(scope,issuer,delivery,fingerprint,signal,observed)
             values(${stub},'prior_stub','new_record','private','{}',1)`,
        /delivery_conflicts_fingerprint_check/,
      );
      const view = await svc.customer("priorreader-web", {
        scope,
        action: "checkout",
        version: "checkout-1",
        command: { kind: "read" },
        expected: 1,
        revision: 3,
        operation: crypto.randomUUID(),
      });
      assert.equal(view.retryUntil, end + 3 * day);
      assert.equal(view.dispute, true);
      rail.event(id, "paid", at, 3);
      assert.equal(await svc.poll(scope, id), "review");
      assert.equal(await paymentPosts(root, scope, id), 0);
    } finally {
      await Promise.all([a.end(), r.end()]);
    }
  };
}
// Hold a real transaction until PostgreSQL confirms that the competing reader
// has reached its lock. A scheduler delay alone is not evidence of contention.
export async function whileBlocked<T>(
  root: Setup["root"],
  lock: (tx: postgres.TransactionSql) => Promise<unknown>,
  start: () => Promise<T>,
  commit: (tx: postgres.TransactionSql) => Promise<unknown>,
) {
  let pending: Promise<T> | undefined;
  await root.begin(async (tx) => {
    await lock(tx);
    // Start lazy PostgreSQL queries before observing locks. Retain the original
    // rejection for the caller even if it happens during the lock probe.
    pending = Promise.resolve(start());
    void pending.catch(() => {});
    const deadline = performance.now() + 1500;
    do {
      const [row] = await tx`select exists (select from pg_locks l where not l.granted
        and pg_backend_pid()=any(pg_blocking_pids(l.pid))) as blocked`;
      if (row?.blocked) {
        await commit(tx);
        return;
      }
    } while (performance.now() < deadline);
    assert.fail("Competing transaction did not wait for the lock");
  });
  assert(pending);
  return pending;
}

export async function checkoutSuite(setup: Setup) {
  await reviewCases(setup);
  assert.deepEqual(charge(manual, 5), { principal: 1000, total: 1000, taxBps: 5, rounding: -5000 });
  assert.deepEqual(charge(manual, 15), {
    principal: 1000,
    total: 1002,
    taxBps: 15,
    rounding: 5000,
  });
  assert.deepEqual(shortcuts, [500, 1000, 2000, 5000, 10000, 20000]);
  assert.equal(billingImpact("delayed", true, 10), null);
  assert.equal(billingImpact("declined", true, 10), null);
  assert.equal(billingImpact("disrupted", false, 10), null);
  assert.deepEqual(billingImpact("disrupted", true, 10), {
    component: "billing",
    state: "disrupted",
    updated: 10,
  });
  await merchantSuite(setup);
  await otherSeller(setup);
  const lab = await fixture(setup, "buyer");
  try {
    const id = await outcomes(lab, setup.root);
    await automatic(lab, setup.root);
    await planMatrix(setup, id);
    const prior = await fixture(setup, "prior");
    try {
      await prior.plans.record(prior.scope, "previous", {
        ...term("Plus", prior.clock()),
        term: "previous",
        months: 1,
      });
      await prior.submit({ kind: "recharge", taxBps: 0, rule });
      await prior.service.cancellation(prior.scope, "previous");
      prior.advance(28 * day);
      await prior.plans.record(prior.scope, "returned", {
        ...term("Free", prior.clock()),
        term: "returned",
      });
      assert.equal((await prior.read()).recharge, null);
    } finally {
      await prior.close();
    }
    await revokedBeforeHandoff(setup);
    const check = await fixture(setup, "check");
    try {
      const { service, scope, rail, clock } = check;
      const first = await check.order(manual);
      const decline = rail.event(first.id, "declined", clock());
      assert.equal(await service.poll(scope, first.id), "declined");
      const changed = rail.event(first.id, "paid", clock(), 2);
      rail.records.set(first.id, { ...changed, event: decline.event });
      assert.equal(await service.poll(scope, first.id), "review");
      assert((await check.read()).dispute);
      rail.records.clear();
      assert.equal(await service.poll(scope, first.id), "review");
      assert.equal((await check.read()).history[0]?.status, "review");
      assert.equal(
        (await setup.root`select * from checkout.conflicts where scope=${scope}`).length,
        1,
      );
      await assert.rejects(check.preview(manual));
    } finally {
      await check.close();
    }
    for (const amount of shortcuts)
      await checkDodoOffer(await lab.pay({ ...manual, cents: amount }));
    const first = await lab.read();
    assert.equal(first.history.length, 8);
    assert(first.next);
    const tail = await lab.submit({ kind: "read", before: first.next });
    assert(
      tail.history.length &&
        tail.history.every((r) => first.history.every((old) => old.order !== r.order)),
    );
    const q = await lab.order({ ...manual, cents: 20000 });
    // Rehearse the earlier settings shape with an already submitted payment.
    await setup.root`insert into checkout.settings(scope,revision,body,actor)
    select scope,revision+1,jsonb_set(body-'approvedTax','{revision}',to_jsonb(revision+1)),actor
    from checkout.settings where scope=${lab.scope} order by revision desc limit 1`;
    const priorShape = await lab.read();
    assert.equal(priorShape.inFlight?.order, q.id);
    assert.equal(priorShape.reason, "pending");
    writeFileSync(proofFile(), JSON.stringify(lab.rail.event(q.id, "paid", lab.clock())), {
      flag: "wx",
      mode: 0o600,
    });
  } finally {
    await lab.close();
  }
  console.log("Private checkout matrix, replay, recharge, consent and documents passed");
}
export async function restoredCheckout({ root, connect }: Pick<Setup, "root" | "connect">) {
  await restoredMerchant(root, connect);
  const [row] =
    await root`select scope,id,payment,quote from checkout.orders where state='pending' and scope=(select scope from identity.member where principal='buyer')`;
  assert(row);
  const scope = String(row.scope),
    id = String(row.id),
    q = row.quote;
  const rail = new Rail(),
    a = connect("buyer_account"),
    r = connect("buyer_receipts");
  const service = checkout(a, r, rail, fixturePrices, () => q.created + 1000);
  const read = {
    action: "checkout",
    version: "checkout-1",
    scope,
    command: { kind: "read" },
    operation: crypto.randomUUID(),
    expected: 1,
    revision: 3,
  };
  try {
    await assert.rejects(service.customer("buyer-web", read));
    await session(root, "buyer", "new-browser");
    assert.equal((await service.customer("new-browser", read)).inFlight?.order, id);
    await root`update identity.member set active=false where scope=${scope}`;
    await assert.rejects(service.poll(scope, id));
    await assert.rejects(service.deliver(scope));
    await root`update identity.member set active=true where scope=${scope}`;
    await assert.rejects(service.customer("new-browser", read));
    await session(root, "buyer", "restored-browser");
    rail.records.set(id, JSON.parse(readFileSync(proofFile(), "utf8")));
    for (let i = 0; i < 2; i++) {
      assert.equal(await service.poll(scope, id), "paid");
      await service.deliver(scope);
    }
    const doc = await service.customer("restored-browser", {
      ...read,
      command: { kind: "document", order: id },
    });
    assert.equal(doc.document?.quote.total, 20000);
    assert.equal(doc.subscription, undefined);
    assert.equal(doc.reason, "disabled");
    assert.equal(await paymentPosts(root, scope, id), 1);
    assert(rail.notices.has(`${scope}/${id}`));
    await assert.rejects(r`update checkout.notices set delivered=true where scope=${scope}`);
    await assert.rejects(r`insert into checkout.orders select * from checkout.orders limit 0`);
    assert.equal(rail.sent.size, 0);
  } finally {
    await Promise.all([a.end(), r.end()]);
  }
}
async function blockedCapture(l: Lab, root: postgres.Sql, item: Item) {
  const { scope, usage, rail, clock, service } = l;
  const first = await campaign(root, "FIRSTONLY", {
    distribution: "email",
    audience: { kind: "never" },
  });
  const listed = async () => (await l.read()).campaigns?.offers.some((o) => o.id === first);
  await l.submit({ kind: "optIn", enabled: true });
  assert.equal(await listed(), true);
  const q = await l.order(item);
  await assert.rejects(l.submit({ kind: "remove", method: q.method }));
  const [row] = await root`select device from identity.connection where principal='plan0' limit 1`;
  assert(row);
  const r = request(String(row.device), "active", 1, clock());
  await usage.repair(scope);
  const paidOnly = request(String(row.device), "larger", 18751, clock());
  await assert.rejects(usage.record(scope, "too-large", paidOnly));
  await usage.record(scope, "hold", r);
  const paid = rail.event(q.id, "paid", clock(), 3);
  assert.equal(await service.poll(scope, q.id), "review");
  // A verified capture waiting on usage is no longer a never-paid account.
  assert.equal(await listed(), false);
  assert.equal(await service.captureCampaign(scope, first), false);
  rail.event(q.id, "declined", clock(), 2);
  assert.equal(await service.poll(scope, q.id), "review");
  rail.event(q.id, "unknown", clock(), 4);
  assert.equal(await service.poll(scope, q.id), "review");
  await assert.rejects(l.preview(item));
  await usage.record(scope, "send", dispatch(r));
  await usage.record(scope, "bill", settle(r));
  rail.records.set(q.id, paid);
  assert.equal(await service.poll(scope, q.id), "paid");
  await usage.record(scope, "after-payment", paidOnly);
  assert.equal((await usage.inspect(scope)).operations.get("larger")?.plan, "One");
  await usage.record(scope, "close-hold", {
    type: "cancel",
    operation: paidOnly.operation,
    attempt: paidOnly.attempt,
  });
  return q;
}
async function revokedBeforeHandoff(setup: Setup) {
  const l = await fixture(setup, "signout");
  const { scope, service, rail, clock, usage, sid } = l;
  const root = setup.root;
  try {
    const q = await l.preview(manual);
    const [row] =
      await root`select device from identity.connection where principal='signout' limit 1`;
    assert(row);
    const r = request(String(row.device), "queued", 1, clock());
    await usage.repair(scope);
    await usage.record(scope, "hold", r);
    const pay = l.action({ kind: "confirm", order: q.id, consent: "pay-usd" }, q.revision);
    await assert.rejects(service.customer(sid, pay), /stale/);
    await usage.record(scope, "cancel", {
      type: "cancel",
      operation: r.operation,
      attempt: r.attempt,
    });
    await assert.rejects(service.customer(sid, pay), /stale/);
    await assert.rejects(service.customer(sid, { ...pay, command: { kind: "save" } }), /operation/);
    await root`create function checkout.expire_test_session() returns trigger language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
 begin delete from identity.session where id='signout-web';return new;end $$`;
    await root`create trigger expire_test_session after insert on checkout.orders for each row execute function checkout.expire_test_session()`;
    await assert.rejects(
      service.customer(sid, { ...pay, operation: crypto.randomUUID() }),
      /session/,
    );
    await root`drop function checkout.expire_test_session() cascade`;
    assert.equal(rail.sent.size, 0);
    await session(root, "signout", "fresh-checkout");
    const result = await service.customer("fresh-checkout", l.action({ kind: "read" }));
    assert.equal(result.inFlight, null);
    assert.equal(result.history[0]?.status, "cancelled");
    assert(
      (
        await service.customer(
          "fresh-checkout",
          l.action({ kind: "preview", item: manual }, result.revision),
        )
      ).preview,
    );
  } finally {
    await l.close();
  }
}

async function merchantSuite(setup: Setup) {
  const { dodoChecks } = await import("./dodo.ts");
  await dodoChecks();
  const l = await fixture(setup, "routed", "saved");
  const { service, merchant: m, scope, clock, sid, usage, order, submit, read } = l;
  const routed = service.routed;
  assert(routed);
  try {
    m.wrongPreview = true;
    await order(manual);
    assert.equal(m.creates, 0);
    assert.equal((await read()).history[0]?.status, "cancelled");
    m.wrongPreview = false;
    m.lost = true;
    const q = await order(manual);
    assert.equal(m.creates, 1);
    assert.equal((await read()).inFlight?.order, q.id);
    const paid = m.event();
    const invalid = Buffer.from(paid.body);
    invalid[0] = 33;
    await assert.rejects(routed.ingest({ ...paid, body: invalid }, clock()), /signature/);
    await assert.rejects(routed.ingest(paid, clock() + 301000), /signature/);
    assert.equal(await service.poll(scope, q.id), "pending");
    const [discovered] =
      await setup.root`select reference from checkout.links where scope=${scope} and id=${q.id} and kind='payment'`;
    assert.equal(discovered?.reference, m.id);
    assert.equal(m.result.status, "succeeded");
    assert.equal((await usage.inspect(scope)).lots.size, 0);
    assert.equal(await service.deliver(scope), 0);
    await assert.rejects(l.preview(manual), /pending/);
    assert.equal(m.creates, 1);
    const alt = new DodoFixture(scope, clock);
    await assert.rejects(
      checkout(
        l.account,
        l.receipts,
        { merchant: alt.adapter(), capture: () => {} },
        fixturePrices,
        clock,
      ).poll(scope, q.id),
      /merchant/,
    );
    await assert.rejects(
      checkout(l.account, l.receipts, l.rail, fixturePrices, clock).poll(scope, q.id),
      /merchant/,
    );
    assert.equal(alt.calls.length, 0);
    m.unavailable = true;
    assert.equal(await routed.ingest(paid, clock()), "pending");
    assert.equal((await usage.inspect(scope)).lots.size, 0);
    m.unavailable = false;
    const restart = checkout(
      l.account,
      l.receipts,
      { merchant: m.adapter(), capture: () => {} },
      fixturePrices,
      clock,
    );
    assert.equal(await restart.poll(scope, q.id), "paid");
    await Promise.all([
      routed.ingest(paid, clock()),
      routed.ingest(m.event(), clock()),
      service.poll(scope, q.id),
    ]);
    assert.equal((await usage.inspect(scope)).lots.size, 1);
    assert.equal((await usage.inspect(scope)).lots.get(`paid-${q.id}`)?.amount, 100000000);
    assert.equal(m.creates, 1);
    assert.equal(await service.deliver(scope), 1);
    assert.equal(l.rail.notices.get(`${scope}/${q.id}`)?.purpose, "receipt");
    assert.equal(await service.deliver(scope), 0);
    const batch = {
      business: m.config.business,
      brand: m.config.brand,
      count: 2,
      currency: "USD",
      payout: "batch",
      total: 950,
      fees: 50,
    };
    assert(await routed.compare(q.id, batch));
    assert(!(await routed.compare(q.id, { ...batch, total: 949 })));
    assert(!(await routed.compare(q.id, { ...batch, fees: 49 })));
    m.unknownEntry = true;
    assert(!(await routed.compare(q.id, { ...batch, total: 850 })));
    m.unknownEntry = false;
    await assert.rejects(routed.invoice("routed", q.id));
    const other = await fixture(setup, "otherinvoice");
    try {
      await assert.rejects(routed.invoice(other.sid, q.id), /session/);
    } finally {
      await other.close();
    }
    assert((await routed.invoice(sid, q.id)).length > 0);
    const [device] =
      await setup.root`select device from identity.connection where principal='routed' limit 1`;
    assert(device);
    await submit({ kind: "recharge", taxBps: 0, rule: { ...rule, threshold: 999 } });
    const another = (await submit({ kind: "save" })).methods[1];
    assert(another);
    const switched = await submit({ kind: "default", method: another });
    assert.equal(switched.recharge?.threshold, 999);
    await l.plans.record(scope, "enable", enable);
    await usage.repair(scope);
    const op = request(String(device.device), "trigger", 500000, clock(), "manual", 2);
    await usage.record(scope, "reserve", op);
    await usage.record(scope, "submit", dispatch(op));
    await usage.record(scope, "settle", settle(op));
    m.lost = false;
    const automatic = await Promise.all([service.trigger(scope), service.trigger(scope)]);
    assert.equal(automatic.filter(Boolean).length, 1);
    assert.equal(m.creates, 2);
    assert.equal(m.result.payment_method_id, m.config.grants[1]);
    assert.equal(await routed.ingest(m.event(), clock()), "paid");
    assert.equal((await read()).committed, 500);
    await submit({ kind: "recharge", rule: { ...rule, threshold: 1350, cap: 1500 }, taxBps: 0 });
    const repeat = request(String(device.device), "again", 500000, clock(), "manual", 2);
    await usage.record(scope, "reserve2", repeat);
    await usage.record(scope, "submit2", dispatch(repeat));
    await usage.record(scope, "settle2", settle(repeat));
    m.beforeStart = async () => {
      await submit({ kind: "backup", method: null });
    };
    const edited = await service.trigger(scope);
    assert(edited);
    assert.equal((await read()).reason, "reapprove");
    assert.equal(await service.trigger(scope), undefined);
    assert.equal(m.creates, 2);
    delete m.beforeStart;
    await submit({ kind: "recharge", rule: { ...rule, threshold: 1350, cap: 1500 }, taxBps: 0 });
    m.method = false;
    const unsent = await service.trigger(scope);
    assert(unsent);
    assert.equal(m.creates, 2);
    assert.equal((await read()).reason, "reapprove");
    assert.equal((await read()).armed, true);
    await service.deliver(scope);
    assert.equal(l.rail.notices.get(`${scope}/${unsent}`)?.purpose, "recharge-failed");
    assert.equal(await service.trigger(scope), undefined);
    await submit({ kind: "recharge", rule: null, taxBps: 0 });
    m.method = false;
    const item = { kind: "subscription", months: 12, plan: "Plus" } as const;
    await order(item);
    assert.equal(m.creates, 2);
    m.method = true;
    m.wrongCadence = true;
    await order(item);
    assert.equal(m.creates, 2);
    m.wrongCadence = false;
    const annual = await order(item);
    assert.equal(m.creates, 3);
    assert.equal(m.result.total_amount, 20000);
    await assert.rejects(
      routed.ingest(
        m.send({
          ...m.result,
          payload_type: "Payment",
          charge_type: "renewal",
          status: "succeeded",
        }),
        clock(),
      ),
    );
    const active = m.event();
    m.sub.cancel_at_next_billing_date = true;
    assert.equal(await routed.ingest(active, clock()), "paid");
    assert.equal((await read()).renewal, Date.UTC(2027, 0, 31, 9));
    const originalTerm = (await usage.inspect(scope)).term;
    const originalCapture = (await read()).history[0]?.captured;
    assert(originalCapture);
    assert.equal(await routed.ingest(m.event(), clock()), "paid");
    assert.deepEqual((await usage.inspect(scope)).term, originalTerm);
    assert.equal((await read()).history[0]?.captured, originalCapture);
    assert(!(await read()).dispute);
    const invoice = await routed.invoice(sid, annual.id);
    assert(invoice.length);
    assert.equal(
      await routed.ingest(
        m.send(
          { payload_type: "Dispute", dispute_id: "dis_test", payment_id: m.id },
          "dispute.opened",
          "msg_case",
        ),
        clock(),
      ),
      "review",
    );
    assert.deepEqual(await routed.inspect("msg_case"), {
      kind: "dispute",
      id: "dis_test",
      reportedAmount: "200.00",
      state: "dispute_opened",
    });
    await routed.ingest(
      m.send(
        { payload_type: "Refund", payment_id: m.id, refund_id: "ref_test" },
        "refund.succeeded",
        "msg_refund",
      ),
      clock(),
    );
    assert.deepEqual(await routed.inspect("msg_refund"), {
      kind: "refund",
      id: "ref_test",
      cents: 500,
      state: "succeeded",
    });
    assert((await read()).dispute);
    await assert.rejects(l.preview(manual));
    await assert.rejects(routed.invoice(sid, annual.id), /document/);
    await assert.rejects(submit({ kind: "document", order: annual.id }), /document/);
  } finally {
    await l.close();
  }
  const h = await fixture(setup, "hosted", "hosted");
  try {
    const flow = h.service.routed;
    assert(flow);
    await assert.rejects(h.submit({ kind: "recharge", rule, taxBps: 0 }));
    const q = await h.order(manual);
    const original = (await h.read()).continuation;
    assert(original);
    const again = checkout(
      h.account,
      h.receipts,
      { merchant: h.merchant.adapter(), capture: () => {} },
      fixturePrices,
      h.clock,
    );
    assert.equal((await again.customer(h.sid, h.action({ kind: "read" }))).continuation, original);
    assert.equal(await h.service.poll(h.scope, q.id), "pending");
    h.merchant.submitted = true;
    const full = h.merchant.result;
    h.merchant.result = { payment_id: h.merchant.id, status: "processing" };
    assert.equal(await h.service.poll(h.scope, q.id), "pending");
    assert(!(await h.read()).continuation);
    assert(!(await again.customer(h.sid, h.action({ kind: "read" }))).continuation);
    h.merchant.result = full;
    h.advance(16 * 60000);
    assert.equal((await h.read()).continuation, undefined);
    h.merchant.result.invoice_id = null;
    const earlier = h.merchant.event();
    h.advance(1000);
    assert.equal(await flow.ingest(h.merchant.event(), h.clock()), "paid");
    assert.equal(await flow.ingest(earlier, h.clock()), "paid");
    assert(!(await h.read()).dispute);
    await assert.rejects(flow.invoice(h.sid, q.id), /document/);
    h.merchant.result.invoice_id = "inv_late";
    assert((await flow.invoice(h.sid, q.id)).length);
    h.merchant.afterInvoice = async () => {
      await setup.root`delete from identity.session where id=${h.sid}`;
    };
    await assert.rejects(flow.invoice(h.sid, q.id), /session/);
  } finally {
    await h.close();
  }
  const expiry = await fixture(setup, "expirytest", "hosted");
  try {
    const q = await expiry.order(manual);
    expiry.advance(15 * 60000 - 1);
    assert((await expiry.read()).continuation);
    expiry.advance(1);
    assert.equal((await expiry.read()).continuation, undefined);
    assert.equal(await expiry.service.poll(expiry.scope, q.id), "pending");
    assert.equal(expiry.merchant.creates, 1);
  } finally {
    await expiry.close();
  }
  const hostedPlan = await fixture(setup, "hostedplan", "hosted");
  try {
    const { merchant: m, service, sid, clock } = hostedPlan;
    const routed = service.routed;
    assert(routed);
    const q = await hostedPlan.order({ kind: "subscription", months: 1, plan: "One" });
    assert.equal(await routed.ingest(m.event(), clock()), "paid");
    const invoice = await routed.invoice(sid, q.id);
    const second = await hostedPlan.order(manual);
    assert.equal(await routed.ingest(m.event(), clock()), "paid");
    assert.notDeepEqual(await routed.invoice(sid, second.id), invoice);
    assert.deepEqual(await routed.invoice(sid, q.id), invoice);
  } finally {
    await hostedPlan.close();
  }
  const missing = await fixture(setup, "missingmetadata", "hosted");
  try {
    const q = await missing.order(manual);
    const flow = missing.service.routed,
      m = missing.merchant;
    assert(flow);
    m.result.status = "succeeded";
    const message = m.send({ ...m.result, payload_type: "Payment", metadata: undefined });
    assert.equal(await flow.ingest(message, missing.clock()), "review");
    assert.equal(await missing.service.poll(missing.scope, q.id), "paid");
    assert.equal((await missing.usage.inspect(missing.scope)).lots.size, 1);
    const delivery = message.headers.get("webhook-id");
    assert(delivery);
    const other = await fixture(setup, "otherdelivery", "hosted");
    try {
      const next = await other.order(manual),
        second = other.merchant;
      second.result.status = "succeeded";
      const orphan = second.send(
        { ...second.result, payload_type: "Payment", metadata: undefined },
        "payment.succeeded",
        delivery,
      );
      assert.equal(await other.service.routed?.ingest(orphan, other.clock()), "review");
      assert.equal(await other.service.routed?.ingest(second.event(), other.clock()), "review");
      assert.equal((await other.usage.inspect(other.scope)).lots.size, 0);
      assert.equal(await other.service.poll(other.scope, next.id), "review");
      assert.equal((await missing.read()).dispute, false);
    } finally {
      await other.close();
    }
    const collision = m.send(
      { ...m.result, payment_id: "pay_later", payload_type: "Payment", metadata: undefined },
      "payment.succeeded",
      delivery,
    );
    assert.equal(await flow.ingest(collision, missing.clock()), "review");
    assert.equal((await missing.read()).dispute, true);
    await assert.rejects(flow.invoice(missing.sid, q.id), /document/);
    assert.equal(await missing.service.deliver(missing.scope), 0);
  } finally {
    await missing.close();
  }
  const refund = await fixture(setup, "missingpayer", "hosted");
  try {
    const q = await refund.order(manual);
    const m = refund.merchant,
      flow = refund.service.routed;
    assert(flow);
    const message = m.send(
      { payload_type: "Refund", refund_id: "ref_test", payment_id: m.id },
      "refund.succeeded",
      "msg_prior",
    );
    assert.equal(await flow.ingest(message, refund.clock()), "review");
    m.result.status = "succeeded";
    m.result.refunds = [{ refund_id: "ref_test" }];
    assert.equal(await refund.service.poll(refund.scope, q.id), "review");
    const restart = checkout(
      refund.account,
      refund.receipts,
      { merchant: m.adapter(), capture: () => {} },
      fixturePrices,
      refund.clock,
    );
    assert.equal((await restart.routed?.inspect("msg_prior"))?.id, "ref_test");
    assert.equal((await refund.usage.inspect(refund.scope)).lots.size, 0);
    await assert.rejects(refund.preview(manual));
  } finally {
    await refund.close();
  }
  const early = await fixture(setup, "early", "hosted");
  try {
    const flow = early.service.routed;
    assert(flow);
    await early.order(manual);
    const m = early.merchant;
    const envelope = m.send(
      {
        payload_type: "Refund",
        refund_id: "ref_test",
        payment_id: m.id,
        customer: m.result.customer,
      },
      "refund.succeeded",
      "msg_early",
    );
    assert.equal(await flow.ingest(envelope, early.clock()), "review");
    assert.equal(await flow.ingest(m.event(), early.clock()), "review");
    assert.equal((await early.usage.inspect(early.scope)).lots.size, 0);
    assert((await early.read()).dispute);
    assert.equal((await flow.inspect("msg_early")).id, "ref_test");
  } finally {
    await early.close();
  }
  const rows = [
    { currency: "EUR" },
    { total_amount: 1001 },
    { tax: 1 },
    { customer: { customer_id: "cus_other" } },
    { metadata: {} },
    { product_cart: [{ product_id: "pdt_wrong", quantity: 1 }] },
    { product_cart: [{ product_id: "pdt_funds", quantity: 1, amount: 2000 }] },
    { brand_id: "other" },
    { refunds: [{}] },
    { charge_type: "plan_change" },
    { checkout_session_id: "cks_wrong" },
  ];
  for (const [index, changes] of rows.entries()) {
    const test = await fixture(setup, `mismatch${index}`, "saved");
    try {
      const flow = test.service.routed;
      assert(flow);
      await test.order(manual);
      const envelope = test.merchant.event();
      Object.assign(test.merchant.result, changes);
      assert.equal(await flow.ingest(envelope, test.clock()), "review");
      assert.equal((await test.usage.inspect(test.scope)).lots.size, 0);
      assert(!(await test.read()).renewal);
      await test.service.deliver(test.scope);
      assert.equal(test.rail.notices.size, 0);
    } finally {
      await test.close();
    }
  }
  for (const [i, changes] of [
    { currency: "EUR" },
    { total_amount: 999 },
    { billing: { country: "TR" } },
    { refunds: [{ refund_id: "ref_test" }] },
    { retry_attempt: 1 },
    { subscription_ids: ["sub_wrong"] },
    { charge_type: "new" },
    { checkout_session_id: "cks_wrong" },
  ].entries()) {
    const test = await fixture(setup, `signedmismatch${i}`, "saved");
    try {
      const m = test.merchant,
        flow = test.service.routed;
      assert(flow);
      await test.order(manual);
      m.result.status = "succeeded";
      const message = m.send({ ...m.result, ...changes, payload_type: "Payment" });
      assert.equal(await flow.ingest(message, test.clock()), "review");
      assert.equal((await test.usage.inspect(test.scope)).lots.size, 0);
      assert(!(await test.read()).renewal);
      await test.service.deliver(test.scope);
      assert.equal(test.rail.notices.size, 0);
    } finally {
      await test.close();
    }
  }
  for (const issue of ["future", "different", "contradictory"]) {
    const lab = await fixture(setup, issue, "hosted");
    try {
      const m = lab.merchant,
        flow = lab.service.routed;
      assert(flow);
      await lab.order({ kind: "subscription", months: 1, plan: "Plus" });
      m.result.payment_method_id = "pm_first";
      m.sub.payment_method_id = issue === "different" ? "pm_other" : "pm_first";
      if (issue === "future") {
        const end = "2027-02-28T09:00:00.000Z";
        m.result.service_periods = [
          {
            subscription_id: m.sub.subscription_id,
            starts_at: "2027-01-31T09:00:00.000Z",
            ends_at: end,
            proration_factor: "1",
          },
        ];
        m.sub.next_billing_date = end;
      }
      if (issue === "contradictory") {
        m.result.service_periods = [];
        m.result.subscription_ids = ["sub_other"];
      }
      assert.equal(
        await flow.ingest(m.event(issue === "contradictory" ? "failed" : "succeeded"), lab.clock()),
        "review",
      );
      assert(!(await lab.read()).renewal);
    } finally {
      await lab.close();
    }
  }
  const reversed = await fixture(setup, "reversed", "saved");
  try {
    const flow = reversed.service.routed;
    assert(flow);
    const q = await reversed.order(manual);
    assert.equal(await flow.ingest(reversed.merchant.event(), reversed.clock()), "paid");
    const lot = `paid-${q.id}`;
    await reversed.funds.record(reversed.scope, "file", { type: "file", lot, claim: "claim" });
    await reversed.funds.record(reversed.scope, "refund", {
      type: "refund",
      lot,
      claim: "claim",
      reference: "ref",
    });
    assert(
      !(await flow.compare(q.id, {
        business: reversed.merchant.config.business,
        brand: reversed.merchant.config.brand,
        count: 2,
        currency: "USD",
        payout: "batch",
        total: 950,
        fees: 50,
      })),
    );
  } finally {
    await reversed.close();
  }
  const race = await fixture(setup, "prepared", "saved");
  try {
    race.merchant.beforeStart = async () => {
      await setup.root`delete from identity.session where id=${race.sid}`;
    };
    await assert.rejects(race.order(manual), /session/);
    assert.equal(race.merchant.creates, 0);
  } finally {
    await race.close();
  }
  console.log(
    "Isolated merchant binding, Dodo checkout, signed recovery, receipt and scope checks passed",
  );
}

function unsupported(): never {
  throw new Error("unsupported");
}

// Minimal second issuer to prove the posting path needs no Dodo data types.
// This fixture only sells one item. There is no merchant switch in customer input.
async function otherSeller(setup: Setup) {
  const sent = new Set<string>();
  const desk = await fixture(setup, "alternative", (scope) => ({
    scope,
    issuer: "other_private",
    version: "v1",
    customer: "account",
    method: () => "instrument",
    product: () => "credits",
    async prepare(p) {
      assert.equal(p.quote.item.kind, "manual");
      assert.equal(p.quote.total, 1000);
    },
    async start(p) {
      sent.add(p.payment);
      return { payment: "other_ref" };
    },
    async read(p, proof) {
      assert(sent.has(p.payment));
      return {
        state: proof ? "paid" : "pending",
        links: { payment: "other_ref", invoice: "document" },
      };
    },
    verify(body, now) {
      assert.equal(body.body[0], 1);
      return {
        delivery: "example",
        fingerprint: "0".repeat(64),
        signal: { kind: "paid", payment: "other_ref", at: now },
      };
    },
    continuation: () => undefined,
    invoice: unsupported,
    compare: unsupported,
    inspect: unsupported,
  }));
  try {
    const flow = desk.service.routed;
    assert(flow);
    const q = await desk.order(manual);
    const switched = checkout(
      desk.account,
      desk.receipts,
      { merchant: desk.merchant.adapter(), capture: () => {} },
      fixturePrices,
      desk.clock,
    );
    await assert.rejects(switched.poll(desk.scope, q.id), /merchant/);
    assert.equal(desk.merchant.calls.length, 0);
    assert.equal(
      await flow.ingest({ body: new Uint8Array([1]), headers: new Headers() }, desk.clock()),
      "paid",
    );
    assert.equal(
      (await desk.usage.inspect(desk.scope)).lots.get(`paid-${q.id}`)?.amount,
      100000000,
    );
    assert.equal(sent.size, 1);
  } finally {
    await desk.close();
  }
}
