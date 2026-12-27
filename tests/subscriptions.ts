import assert from "node:assert/strict";
import { day } from "../apps/api/src/ledger/model.ts";
import { anniversary, windows } from "../apps/api/src/ledger/windows.ts";
import { scheduleSubscriptions, serviceDue } from "../apps/worker/src/subscriptions.ts";
import { type Subscription, transfer } from "../packages/contracts/src/checkout.ts";
import { fixture, type Setup } from "./checkout.ts";
import { request } from "./fixtures/ledger.ts";

async function unattended(l: Lab) {
  await l.pay(plus);
  const end = anniversary(l.clock(), 1);
  await l.submit({ kind: "cancel", end });
  l.advance(end - l.clock());
  const result = await serviceDue(l.scope, l.service);
  assert.equal(result.order, undefined);
  assert.equal(result.reminded, false);
  assert.equal(result.delivered, 1);
  assert.equal((await l.usage.inspect(l.scope)).term?.plan, "Free");
}
function examples() {
  const b = {
    value: 2000,
    months: 1,
    future: 0,
    seconds: 15,
    duration: 30,
    usage: 80000000,
  } as const;
  const due = (v: Partial<Parameters<typeof transfer>[0]>, price = 5000) =>
    transfer({ ...b, ...v }, price, 0).total;
  assert.equal(due({}), 4000);
  assert.equal(due({ usage: 20000000 }), 4600);
  assert.equal(due({ seconds: 24, usage: 0 }), 5000);
  assert.equal(due({ seconds: 30, usage: 100000000 }), 3000);
  assert.equal(due({ usage: 20000000, months: 12, future: 6, value: 20000 }, 50000), 39667);
  assert.equal(due({ value: 1600 }), 4200);
  assert.equal(due({ seconds: 30, usage: 100000000, value: 4200 + 800 }, 10000), 5000);
  assert.equal(due({ value: 10000 }), 0);
  assert.equal(due({ value: 20000, months: 12, future: 11 }), 0);
  assert.equal(due({ value: 1 }), 5000);
  assert.equal(due({ value: 3 }), 4998);
  assert.equal(due({ seconds: 24, usage: 90000000 }), 3400);
  assert.equal(due({ seconds: 23, usage: 90000000 }), 3467);
  assert.equal(due({ seconds: 24, usage: 70000000 }), 3600);
  assert.equal(
    due({ value: 20000, months: 12, future: 11, seconds: 24, usage: 90000000 }, 50000),
    30333,
  );
}
const plus = { kind: "subscription", plan: "Plus", months: 1 } as const;
const pro = { ...plus, plan: "Pro" } as const;
type Lab = Awaited<ReturnType<typeof fixture>>;
async function change(l: Lab, item: Subscription) {
  const { preview } = await l.submit({ kind: "change", item });
  assert.ok(preview?.cycle?.kind === "change");
  return preview;
}
const pay = (l: Lab, order: string) => l.submit({ kind: "confirm", consent: "pay-usd", order });
async function transfers(l: Lab, setup: Setup) {
  const { clock, scope, usage, service, rail } = l;
  await l.pay({ kind: "manual", cents: 1000 });
  await l.pay(plus);
  l.advance(14 * day);
  const before = await usage.inspect(scope);
  const first = await change(l, pro);
  assert.equal(first.total, 4000);
  assert.deepEqual(await usage.inspect(scope), before);
  l.rates.taxBps = 20;
  await assert.rejects(pay(l, first.id));
  l.rates.taxBps = 0;
  const [row] =
    await setup.root`select device from identity.connection where principal='switcher' limit 1`;
  const r = request(String(row?.device), "transfer", 1, clock());
  const q = await change(l, pro);
  await usage.repair(scope);
  await usage.record(scope, "hold", r);
  await assert.rejects(pay(l, q.id));
  await usage.record(scope, "release", {
    type: "cancel",
    operation: r.operation,
    attempt: r.attempt,
  });
  const next = await change(l, pro);
  await pay(l, next.id);
  await assert.rejects(
    usage.record(scope, "late", request(String(row?.device), "late", 1, clock())),
  );
  rail.event(next.id, "declined", clock());
  assert.equal(await service.poll(scope, next.id), "declined");
  assert.deepEqual((await usage.inspect(scope)).term, before.term);
  const again = await change(l, pro);
  await pay(l, again.id);
  rail.event(again.id, "paid", clock());
  await Promise.all([1, 2].map(() => service.poll(scope, again.id)));
  const after = await usage.inspect(scope);
  assert.equal(after.term?.plan, "Pro");
  assert.deepEqual(after.lots, before.lots);
  assert.equal(windows(after, clock()).monthly.used, 0);
  assert.equal((await change(l, { ...pro, plan: "Ultra" })).total, 5000);
  await assert.rejects(change(l, { ...plus, months: 12 }));
  const annual = await change(l, { ...pro, months: 12 });
  assert.equal(annual.total, 45000);
  await pay(l, annual.id);
  rail.event(annual.id, "paid", clock());
  await service.poll(scope, annual.id);
  await assert.rejects(change(l, { ...pro, plan: "Ultra" }));
  const end = anniversary(clock(), 12);
  await l.submit({ kind: "schedule", item: plus, end, consent: "renew-usd", total: 2000 });
  l.advance(end - clock() - 30 * day - 1000);
  assert.equal(await service.reminder(scope), false);
  l.advance(1000);
  assert.equal(await service.reminder(scope), true);
  assert.equal(await service.reminder(scope), false);
  assert.deepEqual([...rail.notices.values()].at(-1)?.renewal, {
    plan: "Plus",
    date: end,
    totalUSD: 2000,
  });
  await l.submit({ kind: "cancel", end });
  l.advance(23 * day);
  assert.equal(await service.reminder(scope), false);
  await l.submit({ kind: "resume", end, consent: "renew-usd", total: 2000 });
  assert.equal(await service.reminder(scope), true);
  const seven = [...rail.notices.values()].at(-1);
  assert.equal(seven?.recipient, scope);
  assert.equal(seven?.link, "https://portal.invalid/account#subscription");
  assert.deepEqual(seven?.renewal, { plan: "Plus", date: end, totalUSD: 2000 });
  l.advance(7 * day);
  const id = await service.renew(scope);
  assert(id);
  assert.equal(rail.sent.get(id)?.total, 2000);
  rail.event(id, "paid", clock());
  assert.equal(await service.poll(scope, id), "paid");
  assert.equal((await usage.inspect(scope)).term?.plan, "Plus");
}
async function recovery(l: Lab) {
  const { scope, service, clock, rail, submit, read } = l;
  await l.pay(plus);
  const backup = (await submit({ kind: "save" })).methods[1];
  assert(backup);
  await submit({ kind: "backup", method: backup });
  await submit({ kind: "recharge", taxBps: 0, rule: { threshold: 500, cap: 1000, cents: 500 } });
  l.advance(25 * day);
  assert((await serviceDue(scope, service)).reminded);
  l.advance(3 * day);
  const ids = await Promise.all([service.renew(scope), service.renew(scope)]);
  assert.equal(ids.filter(Boolean).length, 1);
  const first = ids.find(Boolean);
  assert(first);
  assert.equal((await read()).reason, "retry");
  assert.equal((await l.usage.inspect(scope)).term?.plan, "Free");
  rail.event(first, "unknown", clock());
  assert.equal(await service.poll(scope, first), "review");
  assert.equal(await service.renew(scope), undefined);
  rail.event(first, "declined", clock(), 2);
  assert.equal(await service.poll(scope, first), "declined");
  await service.deliver(scope);
  assert([...rail.notices.values()].some((n) => n.purpose === "renewal-failed"));
  const second = await service.renew(scope);
  assert(second);
  assert.equal(rail.sent.get(second)?.method, backup);
  await submit({ kind: "recharge", rule: null });
  l.advance(2 * day);
  const paid = clock();
  rail.event(second, "paid", paid);
  l.advance(60000);
  assert.equal(await service.poll(scope, second), "paid");
  assert.equal(await service.poll(scope, second), "paid");
  assert.equal((await read()).renewal, anniversary(paid, 1));
  assert.equal((await read()).recharge, null);
  assert.equal(await service.renew(scope), undefined);
  l.advance(anniversary(paid, 1) - clock());
  const ordinary = await service.renew(scope);
  assert(ordinary);
  rail.event(ordinary, "paid", clock());
  await service.poll(scope, ordinary);
  assert.equal((await read()).renewal, anniversary(paid, 2));
}
async function late(l: Lab) {
  const { scope, service, clock, rail, submit, read } = l;
  await l.pay(plus);
  const rule = { threshold: 500, cap: 1000, cents: 500 };
  await submit({ kind: "recharge", taxBps: 0, rule });
  l.advance(28 * day);
  const id = await service.renew(scope);
  assert(id);
  l.advance(2 * day);
  rail.event(id, "paid", clock());
  l.advance(2 * day);
  assert.equal(await service.poll(scope, id), "paid");
  assert.deepEqual((await read()).recharge, rule);
  const end = (await read()).renewal;
  assert(end);
  l.advance(end - clock());
  const second = await service.renew(scope);
  assert(second);
  rail.event(second, "declined", clock());
  await service.poll(scope, second);
  await submit({ kind: "cancel", end });
  l.advance(day);
  assert.equal(await service.renew(scope), undefined);
  assert.equal((await read()).recharge, null);
}
async function authorization(l: Lab) {
  const { clock, scope, service, rail, read, submit } = l;
  await l.pay(plus);
  const end = (await read()).renewal;
  assert(end);
  await submit({ kind: "cancel", end });
  const q = await change(l, pro);
  await pay(l, q.id);
  await submit({ kind: "save" });
  rail.event(q.id, "paid", clock());
  l.advance(day);
  assert.equal(await service.poll(scope, q.id), "paid");
  assert.equal((await read()).renewal, end);
  const annual = await change(l, { ...pro, months: 12 });
  await pay(l, annual.id);
  l.rates.taxBps = 300;
  await read();
  l.rates.taxBps = 0;
  rail.event(annual.id, "paid", clock());
  await service.poll(scope, annual.id);
  assert.equal((await read()).subscription?.active, false);
  l.advance(anniversary(clock(), 12) - clock());
  assert.equal(await service.renew(scope), undefined);
}
async function stopPending(l: Lab) {
  await l.pay(plus);
  const end = (await l.read()).renewal;
  assert(end);
  l.advance(end - l.clock());
  const id = await l.service.renew(l.scope);
  assert(id);
  l.advance(2 * day);
  l.rail.event(id, "paid", l.clock());
  l.advance(2 * day);
  await l.submit({ kind: "cancel", end });
  assert.equal(await l.service.poll(l.scope, id), "paid");
  assert.equal((await l.read()).subscription?.cancelled, true);
  l.advance(31 * day);
  assert.equal(await l.service.renew(l.scope), undefined);
}
async function deactivation(l: Lab, { root }: Setup) {
  const { scope, service, clock, rail } = l;
  const q = await l.order(plus);
  await root`update identity.member set active=false where scope=${scope}`;
  await root`update identity.member set active=true where scope=${scope}`;
  rail.event(q.id, "paid", clock());
  assert.equal(await service.poll(scope, q.id), "paid");
  const [row] =
    await root`select body from checkout.settings where scope=${scope} order by revision desc limit 1`;
  assert.equal(row?.body.contract.tax, null);
  l.advance(28 * day);
  assert.equal(await service.renew(scope), undefined);
}
async function filedChange(l: Lab) {
  const { rail, clock, service, scope, usage, submit } = l;
  l.rates.taxBps = 2000;
  const source = await l.pay(plus);
  const q = await change(l, pro);
  assert.equal(q.total, 3600);
  await pay(l, q.id);
  const claim = (await submit({ kind: "return", order: source.id })).request;
  assert.equal(claim?.amount, 2400);
  const filed = await submit({
    kind: "file",
    order: source.id,
    amount: claim.amount,
    sequence: claim.sequence,
    consent: "request-return",
  });
  assert.equal(filed.request?.state, "filed");
  assert.equal(filed.request.filed, clock());
  rail.event(q.id, "paid", clock());
  for (let i = 0; i < 2; i++) assert.equal(await service.poll(scope, q.id), "review");
  assert.equal((await usage.inspect(scope)).term?.plan, "Plus");
  const result = await l.read();
  assert.equal(result.pendingCase?.order, source.id);
  assert.equal(result.pendingCase?.filed, filed.request.filed);
  assert.equal(result.pendingCase?.amount, 2400);
  assert.equal(result.inFlight?.status, "review");
  await submit({
    kind: "withdraw",
    order: source.id,
    consent: "close-request",
    amount: claim.amount,
  });
  assert.equal(await service.poll(scope, q.id), "paid");
  assert.equal(await service.poll(scope, q.id), "paid");
  assert.equal(rail.sent.size, 2);
  assert.equal((await usage.inspect(scope)).term?.plan, "Pro");
  assert.equal((await l.read()).pendingCase, undefined);
}
async function interruptedUpgrade(l: Lab, { root }: Setup) {
  await l.pay(plus);
  const q = await change(l, pro);
  await root`create function checkout.stall_change() returns trigger language plpgsql as $$begin raise exception 'interrupt'; end$$`;
  await root`create trigger stall_change before update of claimed on checkout.orders for each row execute function checkout.stall_change()`;
  try {
    await assert.rejects(pay(l, q.id), /update checkout.orders set claimed/);
  } finally {
    await root`drop function checkout.stall_change() cascade`;
  }
  const [row] =
    await root`select device from identity.connection where principal='unsentchange' limit 1`;
  const reserve = (name: string) =>
    l.usage.record(l.scope, name, request(String(row?.device), name, 1, l.clock()));
  await l.usage.repair(l.scope);
  l.advance(299000);
  await assert.rejects(reserve("protected"), /insert into metering.journal/);
  l.advance(1000);
  assert.equal((await reserve("released")).fresh, true);
  assert.equal(l.rail.sent.has(q.id), false);
  assert.equal((await l.read()).history[0]?.status, "cancelled");
}
async function cancelledRenewal(l: Lab, { root }: Setup) {
  await l.pay(plus);
  l.advance(28 * day);
  const { service, scope, rail } = l;
  await root`create function checkout.stop_renewal() returns trigger language plpgsql as $$begin raise exception 'interrupt'; end$$`;
  await root`create trigger stop_renewal before update of claimed on checkout.orders for each row execute function checkout.stop_renewal()`;
  try {
    await assert.rejects(service.renew(scope), /update checkout.orders set claimed/);
  } finally {
    await root`drop function checkout.stop_renewal() cascade`;
  }
  assert.equal(rail.sent.size, 1);
  const [unsent] =
    await root`select id from checkout.orders where scope=${scope} and state='pending'`;
  assert(unsent);
  l.advance(300000);
  const sent = await service.renew(scope);
  assert(sent);
  rail.event(sent, "cancelled", l.clock());
  assert.equal(await service.poll(scope, sent), "cancelled");
  assert.equal(await service.notice(scope, `${scope}/${unsent.id}`), undefined);
  assert.equal((await service.notice(scope, `${scope}/${sent}`))?.purpose, "renewal-failed");
  assert.equal(await service.renew(scope), undefined);
  l.advance(day - 1000);
  assert.equal(await service.renew(scope), undefined);
  l.advance(1000);
  assert(await service.renew(scope));
  assert.equal(rail.sent.size, 3);
}
async function retryLimit(l: Lab) {
  await l.pay(plus);
  const { service, rail, scope } = l;
  l.advance(28 * day);
  for (let attempt = 0; attempt < 3; attempt++) {
    const id = await service.renew(scope);
    assert(id);
    rail.event(id, "declined", l.clock());
    assert.equal(await service.poll(scope, id), "declined");
    l.advance(day - 1000);
    assert.equal(await service.renew(scope), undefined);
    l.advance(1000);
  }
  assert.equal(await service.renew(scope), undefined);
  assert.equal(rail.sent.size, 4);
  assert.equal((await l.read()).retryUntil, null);
}
async function ticking(l: Lab) {
  const { service, scope, rail } = l;
  const q = await l.order(plus);
  rail.event(q.id, "paid", l.clock());
  const controller = new AbortController();
  const registry = new Map([
    [crypto.randomUUID(), service],
    [scope, service],
  ]);
  const host = scheduleSubscriptions(registry, controller.signal);
  await host.drained();
  controller.abort();
  assert.equal(host.failures(), 1);
  assert.equal((await l.usage.inspect(scope)).term?.plan, "Plus");
  assert.equal(rail.notices.get(`${scope}/${q.id}`)?.purpose, "receipt");
  l.advance(25 * day);
  const failed = await serviceDue(scope, {
    ...service,
    renew: async () => {
      throw new Error("interrupted");
    },
  });
  assert.deepEqual(failed.failures, ["renew"]);
  assert.equal(failed.reminded, true);
  assert.equal((await serviceDue(scope, service)).skipped, true);
  l.advance(30000);
  const token = await service.claimTick(scope);
  assert(token);
  assert.equal((await serviceDue(scope, service)).skipped, true);
  l.advance(60000);
  const recovered = await service.claimTick(scope);
  assert(recovered && recovered !== token);
  await service.finishTick(scope, token, false);
  assert.equal(await service.claimTick(scope), undefined);
  await service.finishTick(scope, recovered, false);
  l.advance(3 * day);
  const attempts = await Promise.all([serviceDue(scope, service), serviceDue(scope, service)]);
  assert.equal(attempts.filter((a) => a.order).length, 1);
  assert.equal(rail.sent.size, 2);
}
async function taxDrift(l: Lab) {
  await l.pay(plus);
  l.advance(25 * day);
  assert(await l.service.reminder(l.scope));
  const message = [...l.rail.notices.values()].at(-1);
  assert(message);
  l.rates.taxBps = 250;
  assert.equal(await l.service.notice(l.scope, message.key), undefined);
  l.rates.taxBps = 0;
  l.advance(3 * day);
  assert.equal(await l.service.renew(l.scope), undefined);
}
export async function subscriptions(setup: Setup) {
  examples();
  for (const [name, test] of [
    ["filedchange", filedChange],
    ["unsentchange", interruptedUpgrade],
    ["retrylimit", retryLimit],
    ["cancelledrenewal", cancelledRenewal],
    ["clockhost", ticking],
    ["taxnotice", taxDrift],
    ["absent", unattended],
    ["switcher", transfers],
    ["retrying", recovery],
    ["delayedlookup", late],
    ["reentry", deactivation],
    ["stoppending", stopPending],
    ["authoritycheck", authorization],
  ] as const) {
    const l = await fixture(setup, name);
    try {
      await test(l, setup);
    } finally {
      await l.close();
    }
  }
  console.log("Transfer, cancellation, reminders and renewal recovery passed");
}
