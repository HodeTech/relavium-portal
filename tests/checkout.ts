import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { environment } from "./environment.ts";

const proofFile = () => join(environment().socket, "merchant-fixture");

import type postgres from "postgres";
import type { Merchant } from "../apps/api/src/checkout/merchant.ts";
import { charge } from "../apps/api/src/checkout/policy.ts";
import { checkout } from "../apps/api/src/checkout/service.ts";
import { day } from "../apps/api/src/ledger/model.ts";
import { type Mirror, meter } from "../apps/api/src/ledger/store.ts";
import { windows } from "../apps/api/src/ledger/windows.ts";
import {
  type CheckoutAction,
  type Item,
  prices,
  type Quote,
  shortcuts,
} from "../packages/contracts/src/checkout.ts";
import { DodoFixture } from "./fixtures/dodo.ts";
import { dispatch, enable, request, settle, term } from "./fixtures/ledger.ts";
import { billingImpact, fixturePrices, Rail } from "./fixtures/rail.ts";

type Setup = {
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
async function fixture(
  { root, connect, seed, cache }: Setup,
  name: string,
  routed?: "saved" | "hosted" | ((scope: string) => Merchant),
) {
  let now = Date.UTC(2026, 0, 31, 9);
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
  const unknown = rail.event(q.id, "unknown", clock(), 2);
  assert.equal(await service.poll(scope, q.id), "review");
  const paid = rail.event(q.id, "paid", clock(), 1);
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
  rail.records.set(q.id, { ...success, event: unknown.event, serial: 2 });
  assert.equal(await service.poll(scope, q.id), "review");
  rail.event(q.id, "paid", clock(), 2);
  for (let i = 0; i < 2; i++) assert.equal(await service.poll(scope, q.id), "review");
  rail.records.set(q.id, success);
  l.advance(5000);
  // Fail after the journal append. All dependent rows must roll back.
  await root`alter table checkout.notices add constraint interrupt check(false) not valid`;
  await assert.rejects(service.poll(scope, q.id));
  await root`alter table checkout.notices drop constraint interrupt`;
  assert.equal((await usage.inspect(scope)).lots.size, 0);
  await Promise.all([service.poll(scope, q.id), service.poll(scope, q.id)]);
  rail.event(q.id, "paid", paid.captured ?? 0, 4);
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
  assert.equal(
    p.product,
    item.kind === "subscription"
      ? `pdt_${item.plan}_${item.months === 1 ? "month" : "year"}`
      : "pdt_funds",
  );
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
async function planMatrix(setup: Setup, foreign: string) {
  let n = 0;
  for (const plan of Object.keys(prices) as (keyof typeof prices)[]) {
    for (const months of [1, 12] as const) {
      const l = await fixture(setup, `plan${n++}`);
      try {
        const { scope, read, service, usage, submit } = l;
        await assert.rejects(submit({ kind: "document", order: foreign }));
        const item = { kind: "subscription", plan, months } as const;
        if (n === 1) {
          const aborted = await l.order(item);
          l.rail.event(aborted.id, "declined", l.clock());
          await service.poll(scope, aborted.id);
          assert.equal((await usage.inspect(scope)).term?.plan, "Free");
        }
        const q = n === 1 ? await blockedCapture(l, setup.root, item) : await l.pay(item);
        assert.equal(
          q.total,
          Number([1000, 2000, 5000, 10000, 20000][Math.floor((n - 1) / 2)]) *
            (months === 1 ? 1 : 10),
        );
        await checkDodoOffer(q);
        const book = await usage.inspect(scope);
        assert.equal(book.term?.plan, plan);
        assert.equal(book.term?.months, months);
        assert.equal(book.free?.id, "start");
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
            await service.backup(scope, `paid-${q.id}`, second.primary, "unknown", state.revision),
            null,
          );
          assert.equal(
            await service.backup(scope, `paid-${q.id}`, second.primary, "declined", state.revision),
            backup,
          );
          if (n === 2) await submit({ kind: "recharge", taxBps: 0, rule: null });
          l.advance(3 * day);
          assert.equal((await read()).recharge, null);
        }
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
export async function checkoutSuite(setup: Setup) {
  assert.equal(charge(manual, 5).total, 1000);
  assert.equal(charge(manual, 15).total, 1002);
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
    await setup.root`update checkout.settings set body=body-'approvedTax' where scope=${lab.scope}`;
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
    assert.equal(doc.reason, "tax");
    const postings =
      await root`select from metering.journal where scope=${scope} and body::jsonb->>'id'=${`paid-${id}`}`;
    assert.equal(postings.length, 1);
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
  rail.event(q.id, "declined", clock(), 2);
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
    const batch = { currency: "USD", payout: "batch", total: 950, fees: 50 };
    assert(await routed.compare(q.id, batch));
    assert(!(await routed.compare(q.id, { ...batch, total: 949 })));
    assert(!(await routed.compare(q.id, { ...batch, fees: 49 })));
    m.unknownEntry = true;
    assert(!(await routed.compare(q.id, { ...batch, total: 850 })));
    m.unknownEntry = false;
    await assert.rejects(routed.invoice("routed", q.id));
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
    m.method = false;
    const unsent = await service.trigger(scope);
    assert(unsent);
    assert.equal(m.creates, 2);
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
    assert.equal(await routed.ingest(m.event(), clock()), "paid");
    assert.equal((await read()).renewal, Date.UTC(2027, 0, 31, 9));
    m.sub.cancel_at_next_billing_date = true;
    assert.equal(await routed.ingest(m.event(), clock()), "paid");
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
    await assert.rejects(routed.invoice(sid, annual.id));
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
    assert(!(await flow.compare(q.id, { currency: "USD", payout: "batch", total: 950, fees: 50 })));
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

// Minimal second issuer to prove the posting path needs no Dodo data types.
// This fixture only sells one item. There is no merchant switch in customer input.
async function otherSeller(setup: Setup) {
  const sent = new Set<string>();
  function unsupported(): never {
    throw new Error("unsupported");
  }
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
        fingerprint: "private",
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
