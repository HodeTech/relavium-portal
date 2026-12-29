import assert from "node:assert/strict";
import type { ReturnInstruction } from "../apps/api/src/checkout/finance.ts";
import { billingImpact } from "../apps/api/src/checkout/period.ts";
import { Denied, day } from "../apps/api/src/ledger/model.ts";
import { windows } from "../apps/api/src/ledger/windows.ts";
import { activityView } from "../packages/contracts/src/activity.ts";
import type { ReturnView } from "../packages/contracts/src/checkout.ts";
import { type Finance, staffAction, timelineReply } from "../packages/contracts/src/staff.ts";
import { fixture, type Setup, whileBlocked } from "./checkout.ts";
import { lab as customerLab, sessionCookie } from "./fixtures/identity.ts";
import { dispatch, enable, request, settle, target } from "./fixtures/ledger.ts";
import { directory } from "./fixtures/staff.ts";

async function prepared(setup: Setup, name: string) {
  const l = await fixture(setup, name);
  return { ...l, finance: (task: Finance["task"]) => financeCommand(setup, l.scope, task) };
}
type Lab = Awaited<ReturnType<typeof prepared>>;
const plus = { kind: "subscription", months: 1, plan: "Plus" } as const;
const pro = { ...plus, plan: "Pro" } as const;
const uuid = () => crypto.randomUUID();
const file = ({ order, amount, sequence }: ReturnView) =>
  ({ kind: "file", order, amount, sequence, consent: "request-return" }) as const;
const withdraw = ({ order, amount }: ReturnView) =>
  ({ kind: "withdraw", order, amount, consent: "close-request" }) as const;
async function review(l: Lab, order: string, support = true) {
  const b = await l.read();
  const fromHistory = b.history.find((x) => x.order === order)?.claim;
  const link = (await l.submit({ kind: "return", order })).request;
  assert.deepEqual(link, fromHistory);
  assert.deepEqual(await l.read(), b);
  const v = support ? link : fromHistory;
  assert(v);
  return v;
}
function input(task: Finance["task"]): Finance {
  return {
    action: "finance",
    why: "case-review",
    actor: "owner",
    revision: 1,
    resource: uuid(),
    decisionId: uuid(),
    task,
  };
}
export async function financeCommand({ root }: Setup, scope: string, task: Finance["task"]) {
  const c = input(task),
    staffSession = uuid();
  await root`insert into workforce.session(id,"userId",token,"expiresAt","createdAt","updatedAt")
  values(${staffSession},'owner',${uuid()},now()+interval '1 hour',now(),now())`;
  await root`insert into workforce.resource(id,scope,label) values(${c.resource},${scope},${c.resource})`;
  const [policy] = await root`select revision from workforce.policy`;
  return { ...c, revision: Number(policy?.revision), staffSession };
}
async function decide(l: Lab, v: ReturnView, reason: "eligible" | "ineligible") {
  const expected = (await l.read()).revision;
  const command = await l.finance({
    kind: "refund",
    order: v.order,
    amount: v.amount,
    expected,
    reason,
  });
  const run = () => l.service.finance?.(l.scope, command);
  assert.deepEqual(await run(), { recorded: true });
  assert.deepEqual(await run(), { recorded: true });
}
async function device({ root }: Setup, name: string) {
  const [r] = await root`select device from identity.connection where principal=${name} limit 1`;
  return String(r?.device);
}
async function payout(l: Lab, order: string, suspended = false) {
  const sends: ReturnInstruction[] = [];
  let record: unknown;
  const rail = {
    send(i: ReturnInstruction) {
      sends.push(i);
      throw new Error("lost");
    },
    lookup() {
      return record;
    },
  };
  const run = () => l.service.releaseRefund?.(l.scope, order, rail) ?? Promise.reject();
  await assert.rejects(run(), /lost/);
  assert.equal(await run(), "pending");
  const instruction = sends[0];
  assert(instruction);
  const reference = uuid();
  record = {
    instruction: { ...instruction, method: uuid() },
    reference,
    posted: l.clock(),
    state: "posted",
  };
  await assert.rejects(run());
  record = { instruction, reference, state: "failed" };
  assert.equal(await run(), "failed");
  record = { instruction, reference, posted: l.clock(), state: "posted" };
  assert.deepEqual(await Promise.all([run(), run()]), ["posted", "posted"]);
  assert.equal(sends.length, 1);
  assert.equal(instruction.method, l.rail.sent.get(order)?.method);
  if (suspended) await assert.rejects(l.read());
  else assert.equal((await review(l, order)).state, "posted");
  return { ...instruction, reference };
}
function expectedTransfer(annual: boolean, requests: number) {
  if (annual) return { refund: 19667, price: 30333 };
  return requests === 4 ? { refund: 1400, price: 3600 } : { refund: 1600, price: 3400 };
}
async function f14(l: Lab, source: string, result: string, support: boolean) {
  const { usage, scope, submit, clock } = l;
  l.advance(Date.UTC(2026, 3, 1) - clock());
  const annual = result === "annual";
  const order = (await l.pay({ ...plus, months: annual ? 12 : 1 })).id;
  const end = (await l.read()).renewal;
  assert(end);
  await submit({ kind: "schedule", end, item: pro, total: 5000, consent: "renew-usd" });
  await submit({ kind: "recharge", rule: { threshold: 500, cap: 1000, cents: 500 }, taxBps: 0 });
  await usage.repair(scope);
  const run = async (n: number, amount: number) => {
    const r = request(source, `call-${n}`, amount, clock());
    await usage.record(scope, r.operation, r);
    await usage.record(scope, `send-${n}`, dispatch(r));
    await usage.record(scope, `settle-${n}`, settle(r));
  };
  const count = result === "usage" ? 4 : 2;
  for (let n = 1; n < count; n++) {
    await run(n, count === 4 ? 750000 : 500000);
    l.advance(day);
  }
  l.advance(6 * day - (count - 1) * day - 3 * 3600000);
  await run(count, count === 4 ? 750000 : 500000);
  l.advance(3 * 3600000);
  const v = await review(l, order, support);
  assert.equal(v.amount, expectedTransfer(annual, count).refund);
  const cmd = l.action(file(v), (await l.read()).revision);
  await l.service.customer(l.sid, cmd);
  await l.service.customer(l.sid, cmd);
  assert.equal((await l.read()).reason, "paused");
  assert.equal((await usage.inspect(scope)).term?.plan, "Free");
  await assert.rejects(l.preview(pro));
  await assert.rejects(submit({ kind: "change", item: pro }));
  assert.equal(await l.service.trigger(scope), undefined);
  assert.equal(await l.service.reminder(scope), false);
  await submit({ kind: "recharge", rule: null });
  l.advance(2 * day);
  if (result === "approve") {
    await decide(l, v, "eligible");
    await assert.rejects(submit(withdraw(v)));
    assert.equal((await usage.inspect(scope)).term?.plan, "Free");
    const next = await l.order(pro);
    assert.equal(next.total, 5000);
    assert.equal((await payout(l, order)).amount, v.amount);
    l.rail.event(next.id, "paid", clock());
    assert.equal(await l.service.poll(scope, next.id), "paid");
    assert.equal((await l.read()).subscription?.item.plan, "Pro");
    return;
  }
  if (result === "deny") await decide(l, v, "ineligible");
  else {
    const c = l.action(withdraw(v), (await l.read()).revision);
    await l.service.customer(l.sid, c);
    await l.service.customer(l.sid, c);
  }
  await assert.rejects(decide(l, v, "eligible"));
  await assert.rejects(submit(file(v)));
  const b = await l.read();
  assert.equal(b.recharge, null);
  assert.equal(b.renewal, end + 2 * day);
  assert.equal(b.subscription?.next?.plan, "Pro");
  const w = windows(await usage.inspect(scope), clock());
  assert.equal(w.monthly.remaining, count === 4 ? 7000000 : 9000000);
  assert.equal(w.five?.reset, clock() + 2 * 3600000);
  assert.equal(w.weekly?.reset, clock() + day);
  const change = () => submit({ kind: "change", item: { ...pro, months: annual ? 12 : 1 } });
  const q = (await change()).preview;
  assert(q);
  assert.equal(q.total, expectedTransfer(annual, count).price);
  if (result === "later") {
    l.advance(day);
    await assert.rejects(submit({ kind: "confirm", order: q.id, consent: "pay-usd" }));
    assert.equal((await change()).preview?.total, 3467);
    return;
  }
  await submit({ kind: "confirm", order: q.id, consent: "pay-usd" });
  l.rail.event(q.id, "declined", clock());
  assert.equal(await l.service.poll(scope, q.id), "declined");
  assert.equal((await usage.inspect(scope)).term?.plan, "Plus");
  assert.equal((await change()).preview?.total, q.total);
}

async function delayed(l: Lab, source: string) {
  const { usage, scope, clock } = l;
  const order = (await l.pay(plus)).id;
  l.advance(7 * day - 1000);
  const before = await review(l, order);
  const r = request(source, "slow", 10, clock());
  await usage.repair(scope);
  await usage.record(scope, "reserve", r);
  await usage.record(scope, "send", dispatch(r));
  const v = await review(l, order);
  assert(v.waiting);
  await l.submit(file(before));
  l.advance(day);
  assert.equal((await usage.inspect(scope)).term?.plan, "Plus");
  await usage.record(scope, "done", settle(r));
  const fresh = await review(l, order);
  assert.equal(fresh.state, "filed");
  assert.equal(fresh.filed, clock() - day);
  await l.submit(file(fresh));
  assert.equal((await l.read()).termPaused, true);
  assert.equal((await review(l, order)).filed, fresh.filed);
}
async function lots(l: Lab, source: string) {
  const { usage, scope, clock } = l;
  const order = (await l.pay({ kind: "manual", cents: 2000 })).id;
  await l.plans.record(scope, "enable", enable);
  const r = request(source, "cash", 3333333, clock(), "manual", 2);
  await usage.repair(scope);
  await usage.record(scope, "reserve", r);
  await usage.record(scope, "send", dispatch(r));
  const v = await review(l, order);
  assert.equal(v.amount, 2000);
  assert(v.waiting);
  await l.submit(file(v));
  await assert.rejects(decide(l, v, "eligible"));
  await assert.rejects(decide(l, v, "ineligible"));
  await assert.rejects(
    usage.record(scope, "again", request(source, "other", 1, clock(), "manual", 2)),
  );
  l.advance(8 * day);
  await usage.record(scope, "void", { type: "void", ...target(r), proof: "never-ran" });
  await decide(l, v, "eligible");
  assert.equal((await payout(l, order)).amount, 2000);
}

export async function returnsSuite(setup: Setup) {
  await officeTest(setup);
  let i = 0;
  for (const support of [true, false])
    for (const result of ["approve", "deny", "withdraw", "annual", "usage", "later"]) {
      const name = `returns${++i}`,
        l = await prepared(setup, name);
      try {
        await f14(l, await device(setup, name), result, support);
      } finally {
        await l.close();
      }
    }
  for (const test of [
    tracing,
    suspended,
    delayed,
    lots,
    statement,
    race,
    expiredFiling,
    automatic,
    taxReview,
    continuous,
    missed,
    cutoff,
    lateEvidence,
    dismissal,
    taxed,
    exactDeadline,
    tiny,
    references,
  ]) {
    const l = await prepared(setup, test.name.toLowerCase());
    try {
      await test(l, await device(setup, test.name.toLowerCase()), setup);
    } finally {
      await l.close();
    }
  }
  console.log("Voluntary claims, F14, top-up protection and payment returns passed");
}
async function officeTest(setup: Setup) {
  const name = "remedies";
  const { root, connect } = setup,
    l = await prepared(setup, name),
    { usage, scope, clock } = l;
  const staff = connect("p_staff"),
    correct = connect(`${name}_correct`),
    worker = connect(`${name}_worker`);
  const reference = uuid();
  try {
    const order = (await l.pay({ kind: "manual", cents: 2000 })).id;
    const other = (await l.pay({ kind: "manual", cents: 500 })).id;
    await l.plans.record(scope, "enable", enable);
    const r = request(await device(setup, name), "balance", 1000000, clock(), "manual", 2);
    await usage.repair(scope);
    await usage.record(scope, "reserve", r);
    await usage.record(scope, "send", dispatch(r));
    const v = await review(l, order);
    await l.submit(file(v));
    await usage.record(scope, "done", settle(r));
    await assert.rejects(decide(l, v, "eligible"));
    assert.equal((await review(l, order)).state, "consumed");
    const lot = `paid-${order}`;
    let unavailable = false;
    const office = directory(
      staff,
      undefined,
      false,
      async (target, c) => {
        if (unavailable) throw new Error("service unavailable");
        assert.equal(target, scope);
        return l.service.finance?.(scope, c, {
          correct,
          worker,
          verified: (s, id) =>
            s === scope && id === reference
              ? { attempt: r.attempt, lot, verifiedOvercharge: "2.0000000" }
              : undefined,
        });
      },
      undefined,
      l.service.financeStatus,
    );
    const resource = uuid(),
      role = uuid();
    await root`insert into workforce.resource(id,scope,label) values(${resource},${scope},'Billing lab')`;
    await root`insert into workforce.role(id,label,permissions) values(${role},'Refund desk','["refund"]')`;
    await root`insert into workforce.assignment(role,staff,resource) values(${role},'staff',${resource})`;
    const sign = async (who: string) => {
      office.verify(who);
      return sessionCookie(await office.request({ action: "signin" }), "staff");
    };
    const a = await sign("owner"),
      b = await sign("staff");
    const { revision } = await (await office.request({ action: "view" }, a)).json();
    const send = (task: Finance["task"], actor = "staff", decisionId = uuid()) =>
      office.request(
        { ...input(task), actor, resource, decisionId, revision },
        actor === "owner" ? a : b,
      );
    const lookup = {
      action: "timeline",
      actor: "staff",
      resource,
      reason: "case-review",
      revision,
      offset: 0,
    };
    assert.equal((await office.request(lookup, b)).status, 403);
    const error = {
      kind: "correction",
      reason: "meter-error",
      reference,
      amountUSD: "2.000000",
    } as const;
    const gift = {
      kind: "goodwill",
      reason: "service-recovery",
      reference: uuid(),
      amountUSD: "5.000000",
    } as const;
    assert.equal((await send(gift)).status, 403);
    assert.equal((await send(error)).status, 403);
    const id = uuid();
    const status = {
      action: "finance-status",
      actor: "owner",
      resource,
      kind: "correction",
      decisionId: id,
      revision,
    };
    const receipt = { actor: "owner", resource, kind: "correction", decisionId: id };
    assert.deepEqual(await (await office.request(status, a)).json(), {
      ...receipt,
      state: "unknown",
    });
    assert.equal((await office.request(status, b)).status, 403);
    assert.equal((await office.request({ ...status, actor: "staff" }, b)).status, 403);
    assert.equal((await office.request({ ...status, revision: revision + 1 }, a)).status, 403);
    assert.equal((await office.request({ ...status, resource: uuid() }, a)).status, 403);
    assert.equal((await office.request({ ...status, task: error }, a)).status, 400);
    const refused = uuid();
    assert.equal((await send({ ...error, amountUSD: "2.000001" }, "owner", refused)).status, 409);
    assert.deepEqual(await (await office.request({ ...status, decisionId: refused }, a)).json(), {
      ...receipt,
      decisionId: refused,
      state: "refused",
    });
    for (let n = 0; n < 2; n++) assert.equal((await send(error, "owner", id)).status, 200);
    assert.deepEqual(await (await office.request(status, a)).json(), {
      ...receipt,
      state: "recorded",
    });
    assert.deepEqual(await (await office.request({ ...status, kind: "goodwill" }, a)).json(), {
      ...receipt,
      kind: "goodwill",
      state: "unknown",
    });
    assert.equal((await send(error, "owner")).status, 409);
    const data = timelineReply.parse(
      await (await office.request({ ...lookup, actor: "owner" }, a)).json(),
    );
    assert.equal(data.report?.models[0]?.corrected, 20000000);
    assert.equal(data.report?.models[0]?.purchased, 4000000);
    assert.equal(data.report?.prepaid, 246000000);
    const extraRole = uuid();
    await root`insert into workforce.role values(${extraRole},'Read only','["report"]')`;
    await root`insert into workforce.assignment values(${extraRole},'staff',${resource})`;
    const reporting = timelineReply.parse(await (await office.request(lookup, b)).json());
    assert.equal(reporting.payments, null);
    assert.deepEqual(reporting.report, data.report);
    await root`update workforce.role set permissions='["payment.read"]' where id=${extraRole}`;
    const payments = timelineReply.parse(await (await office.request(lookup, b)).json());
    assert.equal(payments.report, null);
    assert.equal(payments.payments?.length, 2);
    assert.deepEqual(payments.payments, data.payments);
    await root`delete from workforce.assignment where role=${extraRole}`;
    const exercise = (operation: string) =>
      office.request(
        {
          action: "exercise",
          actor: "owner",
          resource,
          revision,
          permission: "refund",
          reason: "case-review",
          operation,
        },
        a,
      );
    assert.equal((await exercise(id)).status, 409);
    const used = uuid();
    assert.equal((await exercise(used)).status, 200);
    assert.equal((await send(gift, "owner", used)).status, 409);
    const shared = uuid();
    const pair = await Promise.all([
      exercise(shared),
      send({ ...gift, reference: uuid() }, "owner", shared),
    ]);
    assert.deepEqual(pair.map((x) => x.status).sort(), [200, 409]);
    assert.equal((await send(gift, "owner")).status, 200);
    l.advance(day);
    const next = uuid();
    assert.equal((await send({ ...gift, reference: next, validDays: 7 }, "owner")).status, 200);
    const book = await usage.inspect(scope);
    assert.equal(book.lots.get(lot)?.restored, 20000000);
    assert.equal(book.lots.get(lot)?.expires, null);
    assert.equal(book.lots.get(`case-${gift.reference}`)?.expires, clock() + 29 * day);
    assert.equal(book.lots.get(`case-${next}`)?.expires, clock() + 7 * day);
    const q = await review(l, other);
    await l.submit(file(q));
    const inspectId = uuid();
    const inspect = () => send({ kind: "inspect", order: other }, "staff", inspectId);
    unavailable = true;
    assert.equal((await inspect()).status, 503);
    unavailable = false;
    const snapshot = await inspect();
    assert.equal((await send({ kind: "inspect", order: uuid() })).status, 409);
    const [denial] =
      await root`select count(*)::integer as count from workforce.finance_refusals where actor='staff' and reason='evidence' and kind='inspect'`;
    assert.equal(denial?.count, 1);
    await assert.rejects(
      l.account`insert into metering.decisions(scope,actor,decision,intent,effective,response)
     values(${scope},'owner',${uuid()},'{}',1,'{}')`,
      { code: "42501" },
    );
    assert.equal(
      (
        await office.request(
          {
            action: "exercise",
            operation: inspectId,
            resource,
            actor: "staff",
            revision,
            permission: "refund",
            reason: "case-review",
          },
          b,
        )
      ).status,
      409,
    );
    assert.equal(snapshot.status, 200);
    const inspected = await snapshot.json();
    assert.equal(inspected.plan, "Free");
    assert.equal(inspected.subscription, false);
    const { expected, amount } = inspected;
    const approve = { kind: "refund", order: other, expected, amount, reason: "eligible" } as const;
    await root`delete from workforce.assignment where role=${role}`;
    assert.equal((await send(approve)).status, 403);
    await root`insert into workforce.assignment(role,staff,resource) values(${role},'staff',${resource})`;
    assert.equal((await send(approve)).status, 200);
    assert.deepEqual(await (await inspect()).json(), inspected);
    assert.equal((await send({ kind: "inspect", order }, "staff", inspectId)).status, 409);
    assert.equal((await send({ kind: "inspect", order })).status, 200);
    const consumed = await review(l, order);
    await decide(l, consumed, "ineligible");
    const remaining = (await usage.inspect(scope)).lots.get(lot);
    assert(
      remaining &&
        !remaining.claim &&
        remaining.amount - remaining.spent + remaining.restored === 196000000,
    );
    assert.equal((await payout(l, other)).amount, 500);
    await root`update workforce.policy set revision=revision+1`;
    assert.equal((await send(error, "owner", id)).status, 200);
    assert.equal((await send(gift, "owner")).status, 403);
  } finally {
    await Promise.all([l.close(), staff.end(), correct.end(), worker.end()]);
  }
}

async function suspended(l: Lab, _source: string, { root, connect }: Setup) {
  const { scope, service } = l;
  const subscription = await l.pay(plus);
  const manual = await l.pay({ kind: "manual", cents: 500 });
  const cases = [await review(l, manual.id), await review(l, subscription.id)];
  for (const v of cases) await l.submit(file(await review(l, v.order)));
  const staff = connect("p_staff");
  const resource = uuid();
  await root`insert into workforce.resource(id,scope,label) values(${resource},${scope},'Suspended payer')`;
  const desk = directory(staff, undefined, false, service.finance);
  try {
    desk.verify("owner");
    const cookie = sessionCookie(await desk.request({ action: "signin" }), "staff");
    const { revision } = await (await desk.request({ action: "view" }, cookie)).json();
    const [member] = await root`select revision from identity.member where scope=${scope}`;
    const decision = {
      actor: "owner",
      resource,
      revision,
      decisionId: uuid(),
      reason: "case-review",
    };
    assert.equal(
      (
        await desk.request(
          { ...decision, action: "manage", task: { kind: "suspend", member: member?.revision } },
          cookie,
        )
      ).status,
      200,
    );
    await assert.rejects(l.read());
    await assert.rejects(l.plans.record(scope, "unrelated", enable));
    await assert.rejects(
      l.funds.record(scope, "unrelated", {
        type: "refund",
        lot: `paid-${manual.id}`,
        claim: `case-${manual.id}`,
        reference: "unrelated",
      }),
    );
    const [prior] =
      await root`select max(revision) as revision from checkout.settings where scope=${scope}`;
    assert(prior);
    for (const v of cases) {
      const send = (task: Finance["task"], decisionId = uuid()) =>
        desk.request({ ...input(task), resource, revision, decisionId }, cookie);
      const inspect = async () => send({ kind: "inspect", order: v.order });
      const inspection =
        v.order === manual.id
          ? await whileBlocked(
              root,
              (tx) => tx`select from identity.member where scope=${scope} for update`,
              inspect,
              (tx) => tx`insert into checkout.settings(scope,revision,body,actor)
            select scope,revision+1,jsonb_set(body,'{revision}',to_jsonb(revision+1)),actor
            from checkout.settings where scope=${scope} order by revision desc limit 1`,
            )
          : await inspect();
      assert.equal(inspection.status, 200);
      const { expected, amount } = await inspection.json();
      if (v.order === manual.id) assert.equal(expected, Number(prior.revision) + 1);
      const id = uuid();
      const approve = v.order === manual.id;
      const refund: Finance["task"] = {
        kind: "refund",
        order: v.order,
        reason: approve ? "eligible" : "ineligible",
        amount,
        expected,
      };
      assert.equal((await send(refund, id)).status, 200);
      assert.equal((await send(refund, id)).status, 200);
      if (approve) assert.equal((await payout(l, v.order, true)).amount, v.amount);
    }
    const book = await l.usage.inspect(scope);
    assert.equal(book.term?.plan, "Plus");
    assert(book.lots.get(`paid-${manual.id}`)?.refunded);
    await assert.rejects(l.read());
  } finally {
    await staff.end();
  }
}

async function customerHistory(l: Lab, setup: Setup, name: string) {
  const db = setup.connect("p_identity");
  try {
    const portal = customerLab(db);
    portal.services.ledger = true;
    const options = { email: `${name}@example.invalid`, language: "en", recovery: false };
    assert.equal((await portal.request({ ...options, action: "send" })).status, 200);
    const browser = sessionCookie(
      await portal.request({ ...options, action: "verify", otp: portal.messages.at(-1)?.code }),
      "customer",
    );
    const [member] = await setup.root`select revision from identity.member where scope=${l.scope}`;
    const book = await l.usage.inspect(l.scope);
    const at = l.clock();
    const query = {
      action: "activity",
      scope: l.scope,
      revision: member?.revision,
      sequence: book.seq,
      edges: [at - 86400000, at, at + 86400000],
      offset: 0,
    };
    const read = (changes: object = {}) => portal.request({ ...query, ...changes }, browser);
    const response = await read();
    assert.equal(response.status, 200);
    const raw = await response.json();
    assert.doesNotMatch(JSON.stringify(raw), /provider|rate|margin|receipt|deployment|profile|@/i);
    const view = activityView.parse(raw);
    assert.equal(view.rows.find((r) => r.operation === "before-upgrade")?.plan, "Free");
    assert.equal(view.rows.find((r) => r.operation === "after-upgrade")?.plan, "Plus");
    assert.equal(view.totals.corrected, 20000000);
    assert.equal(view.totals.purchased, 4000000);
    assert.equal((await read({ sequence: book.seq + 1 })).status, 409);
    assert.equal((await read({ detail: "absent" })).status, 409);
    for (const edges of [
      [at, at],
      [at, at - 1],
      [at, at + 2 * 86400000 + 1],
      Array.from({ length: 33 }, (_, i) => at + i),
    ]) {
      assert.equal((await read({ edges })).status, 400);
    }
    for (const offset of [-1, 2147483648]) assert.equal((await read({ offset })).status, 400);
  } finally {
    await db.end();
  }
}
async function tracing(l: Lab, source: string, setup: Setup) {
  const { root, connect } = setup;
  const { scope, clock, usage } = l;
  const resource = uuid();
  await root`insert into workforce.resource(id,scope,label) values(${resource},${scope},'History example')`;
  const staff = connect("p_staff");
  try {
    const office = directory(staff, undefined, false);
    office.verify("owner");
    const cookie = sessionCookie(await office.request({ action: "signin" }), "staff");
    const { revision } = await (await office.request({ action: "view" }, cookie)).json();
    const read = async (offset = 0, snapshot?: string) => {
      const response = await office.request(
        {
          action: "timeline",
          actor: "owner",
          revision,
          resource,
          offset,
          snapshot,
          reason: "case-review",
        },
        cookie,
      );
      assert.equal(response.status, 200);
      return timelineReply.parse(await response.json());
    };
    await usage.repair(scope);
    const r = request(source, "before-upgrade", 1, clock());
    await usage.record(scope, "free-reserve", r);
    await usage.record(scope, "free-send", dispatch(r));
    assert.equal((await read()).report?.open, 1);
    await usage.record(scope, "free-settle", settle(r));
    const deposit = await l.pay({ kind: "manual", cents: 500 });
    await l.plans.record(scope, "enable", enable);
    const charged = request(source, "purchased-free", 1000000, clock(), "manual", 2);
    await usage.repair(scope);
    await usage.record(scope, "paid-reserve", charged);
    await usage.record(scope, "paid-send", dispatch(charged));
    await usage.record(scope, "paid-settle", settle(charged));
    l.rates.taxBps = 2000;
    const q = await l.pay(plus);
    assert.equal(q.total, 2400);
    const paid = await read();
    assert.equal(paid.report?.lastPlan, "Plus");
    assert.equal(paid.report?.calls[0]?.plan, "Free");
    assert.equal(paid.report?.models[0]?.providerMicroUSD, 1000001);
    assert.equal(paid.report?.models[0]?.contribution, 13999990);
    assert.equal(paid.report?.plans.find((p) => p.plan === "Plus")?.salesCents, 2000);
    const included = request(source, "after-upgrade", 1, clock(), "eligible", 2);
    await usage.repair(scope);
    await usage.record(scope, "included-reserve", included);
    await usage.record(scope, "included-send", dispatch(included));
    await usage.record(scope, "included-settle", settle(included));
    const correct = connect("tracing_correct");
    try {
      const action = await l.finance({
        kind: "correction",
        reference: uuid(),
        reason: "meter-error",
        amountUSD: "2.000000",
      });
      await l.service.finance?.(scope, action, {
        correct,
        worker: correct,
        verified: () => ({
          attempt: charged.attempt,
          lot: `paid-${deposit.id}`,
          verifiedOvercharge: "2.000000",
        }),
      });
    } finally {
      await correct.end();
    }
    const v = await review(l, q.id);
    await l.submit(file(v));
    assert.equal((await read()).report?.plans.find((p) => p.plan === "Plus")?.salesCents, null);
    await decide(l, v, "eligible");
    await payout(l, q.id);
    const result = await read();
    assert.equal(result.payments?.find((r) => r.order === q.id)?.claim, "posted");
    await customerHistory(l, setup, "tracing");
    assert.equal(result.report?.lastPlan, "Free");
    assert.equal(result.report?.plans.find((p) => p.plan === "Plus")?.salesCents, 0);
    assert.equal(result.report?.calls.length, 3);
    assert.equal(result.more, false);
    assert.deepEqual((await read(10, result.snapshot)).payments, []);
    assert.equal(
      (
        await office.request(
          {
            action: "timeline",
            actor: "owner",
            revision,
            resource,
            offset: 10,
            reason: "case-review",
            snapshot: paid.snapshot,
          },
          cookie,
        )
      ).status,
      409,
    );
    l.advance(Date.UTC(2026, 3, 1) - clock());
    const second = await l.pay(plus);
    l.advance(6 * day);
    const partial = await review(l, second.id);
    assert.equal(partial.amount, 1920);
    await l.submit(file(partial));
    await decide(l, partial, "eligible");
    await payout(l, second.id);
    assert.equal((await read()).report?.plans.find((p) => p.plan === "Plus")?.salesCents, 400);
    const topup = await l.pay({ kind: "manual", cents: 500 });
    const lot = `paid-${topup.id}`;
    await l.funds.record(scope, "open-return", { type: "file", lot, claim: "return" });
    await l.funds.record(scope, "refund-lot", {
      type: "refund",
      lot,
      claim: "return",
      reference: "payment-return",
    });
    const reversed = await read();
    assert.equal(reversed.payments?.[0]?.amount, null);
    assert.equal(reversed.payments?.[0]?.claim, null);
    assert.equal(reversed.payments?.[0]?.unmatched, true);
    assert.equal(reversed.report?.prepaid, 46000000);
    assert.doesNotMatch(JSON.stringify(reversed), /profile|method|receipt|@|device|deployment/i);
  } finally {
    await staff.end();
  }
}
async function statement(l: Lab) {
  const { clock, service, scope, rail, advance, submit } = l,
    start = clock();
  const first = await l.pay(plus);
  const v = await review(l, first.id);
  await submit(file(v));
  await decide(l, v, "ineligible");
  advance(28 * day);
  const failed = await service.renew(scope);
  assert(failed);
  rail.event(failed, "declined", clock());
  assert.equal(await service.poll(scope, failed), "declined");
  advance(day);
  const resumed = await service.renew(scope);
  assert(resumed);
  const before = await l.read();
  assert.equal(before.history.find((row) => row.order === failed)?.status, "declined");
  assert.equal(before.inFlight?.order, resumed);
  assert.equal(await service.poll(scope, resumed), "pending");
  assert.equal((await l.usage.inspect(scope)).term?.plan, "Free");
  assert.equal(billingImpact("delayed", true, clock()), null);
  assert.deepEqual(Object.keys(billingImpact("disrupted", true, clock()) ?? {}), [
    "component",
    "state",
    "updated",
  ]);
  assert.deepEqual(await l.read(), before);
  const paid = clock();
  rail.event(resumed, "paid", paid);
  for (let n = 0; n < 2; n++) assert.equal(await service.poll(scope, resumed), "paid");
  assert.equal((await l.read()).inFlight, null);
  assert.equal((await l.usage.inspect(scope)).term?.plan, "Plus");
  const renewal = await review(l, resumed);
  assert.equal(renewal.amount, 2000);
  const q = (await submit({ kind: "change", item: pro })).preview;
  assert(q);
  assert.equal(q.total, 3000);
  await submit({ kind: "confirm", order: q.id, consent: "pay-usd" });
  rail.event(q.id, "paid", clock());
  await service.poll(scope, q.id);
  await assert.rejects(review(l, q.id));
  await assert.rejects(review(l, resumed));
  const topup = await l.pay({ kind: "manual", cents: 500 });
  const cash = await review(l, topup.id);
  await submit(file(cash));
  await decide(l, cash, "eligible");
  const credit = await payout(l, topup.id);
  const reference = (await l.usage.inspect(scope)).lots.get(`paid-${topup.id}`)?.refunded;
  assert(reference);
  const lines = [],
    documents = [];
  for (const order of [first.id, resumed, q.id, topup.id]) {
    const p = rail.sent.get(order);
    assert(p);
    const gross = p.total,
      refunds = order === topup.id ? 500 : 0;
    const invoice = (await submit({ kind: "document", order })).document;
    assert(invoice);
    documents.push({
      order,
      total: gross,
      principal: gross,
      captured: order === first.id ? start : paid,
    });
    assert.equal(invoice.quote.id, order);
    lines.push({
      order,
      payment: p.payment,
      gross,
      refunds,
      fees: 10,
      chargebacks: 0,
      transfers: order === q.id ? 2000 : 0,
      payout: gross - refunds - 10,
      reference: refunds ? credit.reference : null,
    });
  }
  const funds = [
    {
      lot: `paid-${topup.id}`,
      source: "purchased",
      heldTenths: 0,
      availableTenths: 0,
      restoredTenths: 0,
      spentTenths: 0,
      expires: null,
    },
  ];
  advance(1000);
  const batch = {
    start,
    asOf: clock(),
    scope,
    currency: "USD",
    bank: 6960,
    lines,
    documents,
    funds,
    usage: [],
  };
  const compare = (patch: object = {}) => service.comparePeriod(scope, { ...batch, ...patch });
  const clean = await compare();
  assert.deepEqual(clean.exceptions, []);
  assert(clean.canClose);
  advance(1000);
  assert.deepEqual(await compare(), clean);
  assert.equal(
    (await compare({ start: batch.asOf, asOf: clock(), bank: 0, lines: [], documents: [] }))
      .canClose,
    true,
  );
  for (const [reason, change] of [
    ["bank", { bank: 7000 }],
    ["balance", { funds: [] }],
    ["document", { documents: documents.slice(1) }],
    ["missing", { lines: lines.slice(1) }],
    ["remedy", { lines: lines.map((l) => ({ ...l, chargebacks: 1 })) }],
    ["collection", { lines: lines.map((l) => ({ ...l, gross: l.gross + 1 })) }],
    ["payout", { lines: lines.map((l) => ({ ...l, payout: l.payout + 1 })) }],
    [
      "unexpected",
      { lines: [...lines, { ...lines[0], order: uuid(), payment: uuid(), reference: null }] },
    ],
    ["extra-document", { documents: [...documents, { ...documents[0], order: uuid() }] }],
  ] as const) {
    const changed = await compare(change);
    assert.equal(changed.canClose, false);
    assert(changed.exceptions.some((e) => e.reason === reason && e.owner === "billing"));
  }
  await assert.rejects(compare({ lines: [...lines, ...lines] }), /duplicate/);
  for (const kind of ["mandatory", "provider", "duplicate", "chargeback"]) {
    const event = {
      order: topup.id,
      reference: uuid(),
      amount: 500,
      currency: "USD",
      payment: credit.payment,
      kind,
    };
    assert.equal(await service.external(scope, event), "review");
    assert.equal(await service.external(scope, event), "duplicate");
    assert.equal(await service.external(scope, { ...event, amount: 499 }), "conflict");
  }
  assert.deepEqual(await compare(), clean);
  advance(1000);
  assert.equal((await compare({ asOf: clock() })).canClose, false);
  assert((await l.read()).dispute);
  await assert.rejects(l.preview({ kind: "manual", cents: 500 }));
}

async function race(l: Lab, source: string) {
  const order = (await l.pay(plus)).id;
  const v = await review(l, order);
  const other = await l.order({ kind: "manual", cents: 500 });
  assert.equal((await l.submit(file(v))).pendingCase?.state, "filed");
  l.rail.event(other.id, "declined", l.clock());
  await l.service.poll(l.scope, other.id);
  await l.submit(file(v));
  await l.pay({ kind: "manual", cents: 500 });
  const r = request(source, "free-use", 50, l.clock());
  await l.usage.repair(l.scope);
  await l.usage.record(l.scope, "free", r);
  await l.usage.record(l.scope, "free-send", dispatch(r));
  await l.usage.record(l.scope, "free-final", settle(r));
  const revision = (await l.read()).revision;
  const c = await l.finance({
    kind: "refund",
    order,
    expected: revision,
    amount: v.amount,
    reason: "eligible",
  });
  const results = await Promise.allSettled([
    l.service.customer(l.sid, l.action(withdraw(v), revision)),
    l.service.finance?.(l.scope, c),
  ]);
  assert.equal(results.filter((x) => x.status === "fulfilled").length, 1);
  const withdrew = results[0].status === "fulfilled";
  const loser = withdrew ? results[1] : results[0];
  assert(loser.status === "rejected" && loser.reason instanceof Denied);
  assert.match(loser.reason.message, /^(stale|conflict)$/);
  const closed = withdrew ? "withdrawn" : "approved";
  assert.equal((await review(l, order)).state, closed);
  const inspect = await l.finance({ kind: "inspect", order, includeClosed: true });
  assert.deepEqual(await l.service.finance?.(l.scope, inspect), { order, closed });
  assert.deepEqual(await l.service.finance?.(l.scope, inspect), { order, closed });
  const legacy = await l.finance({ kind: "inspect", order });
  await assert.rejects(l.service.finance?.(l.scope, legacy) ?? Promise.resolve(), Denied);
  const b = await l.read();
  assert(!b.termPaused);
  const book = await l.usage.inspect(l.scope);
  assert.equal(book.term?.plan, withdrew ? "Plus" : "Free");
  assert.equal(Boolean(b.subscription), withdrew);
  assert.equal(book.lots.size, 1);
  if (b.subscription) assert.equal(windows(book, l.clock()).five?.reset, null);
  l.rail.event(other.id, "paid", l.clock(), 2);
  assert.equal(await l.service.poll(l.scope, other.id), "review");
  assert.equal((await l.usage.inspect(l.scope)).lots.size, 1);
}

async function expiredFiling(l: Lab, source: string) {
  const order = (await l.pay(plus)).id;
  const r = request(source, "latehold", 1, l.clock());
  await l.usage.repair(l.scope);
  await l.usage.record(l.scope, "hold", r);
  await l.usage.record(l.scope, "send", dispatch(r));
  await l.submit(file(await review(l, order)));
  l.advance(33 * day);
  await l.usage.record(l.scope, "done", settle(r));
  assert.equal((await l.read()).pendingCase?.order, order);
  const v = await review(l, order);
  assert.equal(v.amount, 0);
  await assert.rejects(decide(l, v, "eligible"));
  await decide(l, v, "ineligible");
  assert.equal((await review(l, order)).state, "denied");
  assert.equal((await l.usage.inspect(l.scope)).term?.plan, "Free");
}
async function taxReview(l: Lab) {
  const order = (await l.pay({ kind: "manual", cents: 1000 })).id;
  await l.submit({ kind: "recharge", taxBps: 0, rule: { threshold: 900, cap: 500, cents: 500 } });
  await l.submit(file(await review(l, order)));
  l.rates.taxBps = 2000;
  const finance = l.service.finance;
  assert(finance);
  const snapshot = await finance(l.scope, await l.finance({ kind: "inspect", order }));
  assert("expected" in snapshot);
  const task = {
    kind: "refund",
    order,
    amount: snapshot.amount,
    reason: "ineligible",
    expected: snapshot.expected,
  } as const;
  const stale = await l.finance({ ...task, expected: snapshot.expected - 1 });
  await assert.rejects(finance(l.scope, stale), Denied);
  const valid = await l.finance(task);
  assert.deepEqual(await finance(l.scope, valid), { recorded: true });
  assert.equal((await review(l, order)).state, "denied");
}

async function automatic(l: Lab, source: string) {
  const { plans, usage, scope, clock, submit, service } = l;
  await l.pay({ kind: "manual", cents: 1000 });
  await submit({ kind: "recharge", taxBps: 0, rule: { threshold: 900, cap: 500, cents: 500 } });
  await plans.record(scope, "enable", enable);
  const r = request(source, "cross", 500000, clock(), "manual", 2);
  await usage.repair(scope);
  await usage.record(scope, "hold", r);
  await usage.record(scope, "send", dispatch(r));
  await usage.record(scope, "done", settle(r));
  const order = await service.trigger(scope);
  assert(order);
  l.rail.event(order, "paid", clock());
  await service.poll(scope, order);
  const v = await review(l, order);
  await submit(file(v));
  await decide(l, v, "eligible");
  assert.equal((await l.read()).recharge, null);
  await payout(l, order);
}

async function continuous(l: Lab, source: string) {
  const { usage, service, rail, scope, clock, submit } = l;
  const initial = await l.pay(plus);
  l.advance(28 * day);
  const order = await service.renew(scope);
  assert(order);
  rail.event(order, "paid", clock());
  await service.poll(scope, order);
  assert.equal((await usage.inspect(scope)).term?.id, `paid-${initial.id}`);
  const r = request(source, "renewed", 500000, clock());
  await usage.repair(scope);
  await usage.record(scope, "reserve", r);
  await usage.record(scope, "send", dispatch(r));
  const v = await review(l, order);
  assert(v.waiting);
  await submit(file(v));
  assert.equal((await l.read()).termPaused, false);
  await assert.rejects(decide(l, v, "eligible"));
  await usage.record(scope, "void", { type: "void", ...target(r), proof: "never-ran" });
  const next = await review(l, order);
  assert.equal(next.amount, 2000);
  await assert.rejects(submit(withdraw(v)), /stale/);
  assert.deepEqual(await review(l, order), next);
  await submit(file(next));
  await submit(withdraw(next));
  assert.equal((await usage.inspect(scope)).term?.plan, "Plus");
}

async function missed(l: Lab, source: string) {
  const { usage, scope, clock, submit, service } = l;
  await l.pay({ kind: "manual", cents: 1000 });
  const order = (await l.pay(plus)).id;
  await submit({ kind: "recharge", taxBps: 0, rule: { threshold: 900, cap: 500, cents: 500 } });
  await l.plans.record(scope, "enable", enable);
  const v = await review(l, order);
  await submit(file(v));
  const r = request(source, "cross", 500000, clock(), "manual", 2);
  await usage.repair(scope);
  await usage.record(scope, "hold", r);
  await usage.record(scope, "send", dispatch(r));
  await usage.record(scope, "done", settle(r));
  assert.equal(await service.trigger(scope), undefined);
  await submit(withdraw(v));
  assert((await l.read()).recharge);
  assert.equal(await service.trigger(scope), undefined);
  const balances = await usage.inspect(scope);
  assert.equal(balances.lots.values().next().value?.spent, 12000000);
}

async function cutoff(l: Lab) {
  const { scope, clock, service, rail } = l;
  const start = clock(),
    q = await l.order(plus);
  l.advance(1000);
  const batch = {
    scope,
    start,
    asOf: clock(),
    currency: "USD",
    lines: [],
    bank: 0,
    funds: [],
    usage: [],
    documents: [],
  };
  const open = await service.comparePeriod(scope, batch);
  assert.deepEqual(
    open.exceptions.map((x) => x.reason),
    ["payment"],
  );
  const { payment } = rail.sent.get(q.id) ?? {};
  rail.event(q.id, "paid", clock());
  await service.poll(scope, q.id);
  assert.deepEqual(await service.comparePeriod(scope, batch), open);
  const v = await review(l, q.id);
  await l.submit(file(v));
  l.advance(1000);
  const closed = {
    ...batch,
    asOf: clock(),
    bank: 2000,
    lines: [
      {
        order: q.id,
        payment,
        gross: 2000,
        fees: 0,
        refunds: 0,
        chargebacks: 0,
        transfers: 0,
        payout: 2000,
        reference: null,
      },
    ],
    documents: [{ order: q.id, captured: batch.asOf, total: 2000, principal: 2000 }],
  };
  const pending = await service.comparePeriod(scope, closed);
  assert.deepEqual(
    pending.exceptions.map((x) => x.reason),
    ["return"],
  );
  await decide(l, v, "eligible");
  await payout(l, q.id);
  assert.deepEqual(await service.comparePeriod(scope, closed), pending);
  assert.deepEqual(await service.comparePeriod(scope, batch), open);
}

async function tiny(l: Lab, source: string, setup: Setup) {
  const { scope, clock, service, usage } = l;
  const sale = await l.pay({ kind: "manual", cents: 1000 });
  const lot = `paid-${sale.id}`;
  l.advance(1000);
  const start = clock();
  await l.plans.record(scope, "enable", enable);
  const r = request(source, "small", 1, clock(), "manual", 2);
  await usage.repair(scope);
  await usage.record(scope, "hold", r);
  await usage.record(scope, "send", dispatch(r));
  l.advance(1000);
  const settledAt = clock();
  await usage.record(scope, "done", settle(r));
  const correct = setup.connect("tiny_correct"),
    worker = setup.connect("tiny_worker");
  const cmd = await l.finance({
    kind: "correction",
    reason: "meter-error",
    amountUSD: "0.0000024",
    reference: uuid(),
  });
  const verified = () => ({ attempt: r.attempt, lot, verifiedOvercharge: "0.0000024" });
  try {
    for (let i = 0; i < 2; i++) await service.finance?.(scope, cmd, { correct, worker, verified });
    assert.equal((await usage.inspect(scope)).lots.get(lot)?.restored, 24);
    const { staffSession: _, ...wire } = cmd;
    assert(staffAction.safeParse(wire).success);
    assert(!staffAction.safeParse(cmd).success);
    const gift = uuid();
    await service.finance?.(
      scope,
      await l.finance({
        kind: "goodwill",
        amountUSD: "5.000000",
        reference: gift,
        reason: "service-recovery",
      }),
      { correct, worker, verified },
    );
    l.advance(1000);
    const funds = [
      {
        lot,
        source: "purchased",
        availableTenths: 100000000,
        heldTenths: 0,
        spentTenths: 24,
        restoredTenths: 24,
        expires: null,
      },
      {
        lot: `case-${gift}`,
        source: "goodwill",
        availableTenths: 50000000,
        heldTenths: 0,
        spentTenths: 0,
        restoredTenths: 0,
        expires: settledAt + 30 * day,
      },
    ];
    const b = {
      scope,
      currency: "USD",
      start,
      asOf: clock(),
      lines: [],
      documents: [],
      bank: 0,
      funds,
      usage: [{ attempt: r.attempt, providerMicroUSD: 1, customerTenths: 24 }],
    };
    assert((await service.comparePeriod(scope, b)).canClose);
    assert((await service.comparePeriod(scope, { ...b, start: settledAt })).canClose);
    await usage.record(scope, "same-settlement", settle(r));
    l.advance(1000);
    assert(
      (await service.comparePeriod(scope, { ...b, start: b.asOf, asOf: clock(), usage: [] }))
        .canClose,
    );
    for (const patch of [{ funds: funds.slice(0, 1) }, { usage: [] }]) {
      assert.equal((await service.comparePeriod(scope, { ...b, ...patch })).canClose, false);
    }
  } finally {
    await Promise.all([correct.end(), worker.end()]);
  }
}

async function references(l: Lab) {
  const first = await l.pay({ kind: "manual", cents: 1000 });
  const second = await l.pay({ kind: "manual", cents: 1000 });
  for (const id of [first.id, second.id]) {
    const v = await review(l, id);
    await l.submit(file(v));
    await decide(l, v, "eligible");
  }
  const posted = await payout(l, first.id);
  const release = l.service.releaseRefund;
  assert(release);
  const rail = {
    send() {},
    lookup(instruction: ReturnInstruction) {
      return {
        instruction,
        state: "posted",
        reference: posted.reference.toUpperCase(),
        posted: l.clock(),
      };
    },
  };
  await assert.rejects(release(l.scope, second.id, rail));
  assert.equal((await review(l, second.id)).state, "submitted");
  const event = {
    kind: "provider",
    order: first.id,
    payment: posted.payment,
    amount: 1000,
    currency: "USD",
    reference: uuid(),
  };
  await l.service.external(l.scope, event);
  assert.equal(
    await l.service.external(l.scope, {
      ...event,
      order: second.id,
      payment: l.rail.sent.get(second.id)?.payment,
    }),
    "conflict",
  );
  await assert.rejects(release(l.scope, second.id, rail));
}

async function lateEvidence(l: Lab, _source: string, { root }: Setup) {
  const { scope, clock, service, rail, advance } = l;
  const start = clock(),
    q = await l.order(plus);
  const {
    intent: { payment },
  } = rail.event(q.id, "paid", start);
  const empty = { scope, currency: "USD", bank: 0, lines: [], funds: [], usage: [], documents: [] };
  advance(1000);
  const first = { ...empty, start, asOf: clock() };
  const compare = (patch: object) => service.comparePeriod(scope, { ...empty, ...patch });
  const firstResult = await compare(first);
  assert.deepEqual(
    firstResult.exceptions.map((x) => x.reason),
    ["payment"],
  );
  assert.equal(await service.poll(scope, q.id), "paid");
  assert.deepEqual(await compare(first), firstResult);
  advance(1000);
  const line = {
    order: q.id,
    payment,
    gross: 2000,
    fees: 0,
    transfers: 0,
    refunds: 0,
    chargebacks: 0,
    payout: 2000,
    reference: null,
  };
  const collection = {
    start: first.asOf,
    asOf: clock(),
    bank: 2000,
    lines: [line],
    documents: [{ order: q.id, captured: start, total: 2000, principal: 2000 }],
  };
  const sale = await compare(collection);
  assert.deepEqual(sale.exceptions, []);
  const v = await review(l, q.id);
  await l.submit(file(v));
  await decide(l, v, "eligible");
  const send = service.releaseRefund;
  assert(send);
  let sends = 0,
    confirmed = false;
  const posted = clock(),
    reference = uuid();
  const processor = {
    send() {
      sends++;
    },
    lookup(instruction: ReturnInstruction) {
      return confirmed ? { state: "posted", posted, reference, instruction } : undefined;
    },
  };
  assert.equal(await send(scope, q.id, processor), "pending");
  advance(1000);
  const waiting = { start: collection.asOf, asOf: clock() };
  const pending = await compare(waiting);
  assert.deepEqual(
    pending.exceptions.map((x) => x.reason),
    ["return"],
  );
  // An obligation already submitted to the original method survives deactivation.
  await root`update identity.member set active=false where scope=${scope}`;
  confirmed = true;
  assert.equal(await send(scope, q.id, processor), "posted");
  assert.equal(sends, 1);
  assert.deepEqual(await compare(waiting), pending);
  assert.deepEqual(await compare(collection), sale);
  assert.deepEqual(await compare(first), firstResult);
  advance(1000);
  const refund = {
    start: waiting.asOf,
    asOf: clock(),
    bank: -v.amount,
    lines: [{ ...line, gross: 0, refunds: v.amount, payout: -v.amount, reference }],
  };
  assert.deepEqual((await compare(refund)).exceptions, []);
  advance(1000);
  assert((await compare({ start: refund.asOf, asOf: clock() })).canClose);
  await root`update identity.member set active=true where scope=${scope}`;
}

async function dismissal(l: Lab, _source: string, setup: Setup) {
  const { scope, service, rail, clock } = l;
  const q = await l.pay(plus);
  const event = {
    order: q.id,
    payment: rail.sent.get(q.id)?.payment,
    kind: "provider",
    amount: q.total,
    reference: uuid(),
    currency: "USD",
  };
  const correct = setup.connect("dismissal_correct"),
    worker = setup.connect("dismissal_worker");
  const evidence = uuid();
  const task = {
    kind: "dismiss",
    reference: event.reference,
    evidence,
    order: q.id,
    reason: "not-effective",
  } as const;
  assert(service.finance);
  const decide = service.finance;
  const command = await l.finance(task);
  try {
    const trusted = {
      correct,
      worker,
      verified: () => undefined,
      dismissed: (owner: string, id: string) =>
        owner === scope && id === evidence ? event : undefined,
    };
    l.advance(1000);
    const start = clock();
    assert.equal(await service.external(scope, event), "review");
    assert((await l.read()).dispute);
    await assert.rejects(decide(scope, command), Denied);
    await assert.rejects(decide(scope, { ...command, staffSession: uuid() }, trusted), Denied);
    await assert.rejects(
      decide(scope, { ...command, task: { ...task, evidence: uuid() } }, trusted),
      Denied,
    );
    assert((await l.read()).dispute);
    l.advance(1000);
    const closed = {
      scope,
      start,
      asOf: clock(),
      currency: "USD",
      lines: [],
      funds: [],
      usage: [],
      documents: [],
      bank: 0,
    };
    const denied = await service.comparePeriod(scope, closed);
    assert.deepEqual(
      denied.exceptions.map((e) => e.reason),
      ["dispute"],
    );
    for (let i = 0; i < 2; i++)
      assert.deepEqual(await decide(scope, command, trusted), { recorded: true });
    assert.equal(await service.external(scope, event), "duplicate");
    assert.equal((await l.read()).dispute, false);
    l.advance(1000);
    assert.deepEqual(await service.comparePeriod(scope, closed), denied);
    assert((await service.comparePeriod(scope, { ...closed, asOf: clock() })).canClose);
    assert.equal(await service.external(scope, { ...event, amount: event.amount - 1 }), "conflict");
    assert((await l.read()).dispute);
    await assert.rejects(decide(scope, await l.finance(task), trusted), Denied);
  } finally {
    await Promise.all([correct.end(), worker.end()]);
  }
}

async function taxed(l: Lab) {
  l.advance(Date.UTC(2026, 3, 1) - l.clock());
  l.rates.taxBps = 2000;
  const sale = await l.pay(plus);
  assert.equal(sale.total, 2400);
  l.advance(6 * day);
  const v = await review(l, sale.id);
  assert.equal(v.amount, 1920);
  await l.submit(file(v));
  await l.submit(withdraw(v));
  const change = (await l.submit({ kind: "change", item: pro })).preview;
  assert.equal(change?.principal, 3400);
  assert.equal(change?.total, 4080);
}

async function exactDeadline(l: Lab) {
  const order = (await l.pay(plus)).id;
  l.advance(7 * day - 1);
  const v = await review(l, order);
  l.advance(1);
  await assert.rejects(l.submit(file(v)), /stale/);
  assert.equal((await l.read()).history.find((r) => r.order === order)?.claim, undefined);
}
