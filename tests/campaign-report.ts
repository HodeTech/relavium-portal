import assert from "node:assert/strict";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import type { DB } from "../apps/api/src/access/common.ts";
import { campaignReport, contribution } from "../apps/api/src/checkout/campaign-report.ts";
import { instant } from "../apps/api/src/ledger/store.ts";
import { campaignReportSchema, estimate, terms } from "../packages/contracts/src/campaigns.ts";
import { fixture, type Setup } from "./checkout.ts";
import { campaign, discount as plusDiscount } from "./fixtures/campaigns.ts";
import { dispatch, request, settle } from "./fixtures/ledger.ts";
import { financeCommand } from "./returns.ts";

const due = Date.UTC(2027, 0, 28);
const payment = {
  fee: 100,
  principal: 1600,
  tax: 2000,
  due,
  cancelled: false,
  disputed: false,
  claim: null,
  successorClaims: [],
  basis: null,
  amount: null,
  renewed: false,
  unresolved: false,
};
const combined = {
  campaigns: 2,
  count: 5,
  budget: 2000,
  redemptions: 2,
  held: 1,
  used: 900,
  reserved: 400,
  accounts: 1,
  subscriptions: 1,
  conflict: false,
  dispatch: false,
  costParts: 144_000_000, // $6 realized, independently of $9 promised.
  expenses: 0,
  receipts: [payment],
};

function at(rows: object, selected: number, asOf: number) {
  return contribution({ ...rows, asOf }, selected);
}

// Only the fixture advances across months. Production reads its clock from
// the report statement, with no client-supplied cutoff.
async function fixtureReport(db: DB, ids: string[], asOf: number, sid: string) {
  const selection = sql.join(
    ids.map((id) => sql`${id}::uuid`),
    sql`,`,
  );
  const [row] = await db.execute<{ snapshot: Record<string, unknown> }>(
    sql`select campaigns.report(${sid},'owner',array[${selection}]) as snapshot`,
  );
  assert(row?.snapshot);
  return at(row.snapshot, ids.length, asOf);
}

function examples() {
  assert.throws(() => contribution(combined, 2), /asOf/);
  const before = at(combined, 2, due - 1);
  assert.deepEqual(before, {
    asOf: due - 1,
    count: 5,
    reasons: ["held"],
    refundedEarly: 0,
    redemptions: 2,
    accounts: 1,
    held: 1,
    remainingCount: 2,
    budget: 2000,
    used: 900,
    reserved: 400,
    remaining: 700,
    subscriptions: 1,
    renewed: 0,
    resolved: 0,
    pending: 0,
    future: 1,
    rateBps: null,
    collected: 1600,
    refunds: 0,
    fees: 100,
    costParts: 144_000_000,
    expenses: 0,
    beforeParts: 216_000_000,
    afterParts: 216_000_000,
    uncertain: true,
  });
  const posted = {
    ...payment,
    claim: "posted",
    amount: 240,
    basis: { value: 1600, months: 1, future: 0, seconds: 10, duration: 10, usage: 12_500_000 },
  };
  const after = at({ ...combined, receipts: [posted] }, 2, due);
  const early = at({ ...combined, receipts: [posted] }, 2, due - 1);
  assert.deepEqual(
    [early.refundedEarly, early.future, early.resolved, early.rateBps],
    [1, 0, 0, null],
  );
  assert.equal(after.refunds, 200);
  assert.equal(after.beforeParts, 168_000_000);
  assert.equal(after.rateBps, 0);
  assert.equal(after.used, 900);
  assert.throws(
    () => at({ ...combined, receipts: [{ ...posted, amount: 241 }] }, 2, due),
    /refund/,
  );
  assert.throws(
    () => at({ ...combined, receipts: [{ ...posted, principal: 2000 }] }, 2, due),
    /basis/,
  );
  assert.throws(() => at(combined, 1, due), /incomplete/);
  assert.throws(() => at({ ...combined, receipts: [] }, 2, due), /incomplete/);
  assert.equal(campaignReportSchema.safeParse({ ...after, accounts: 3 }).success, false);
  assert.equal(
    campaignReportSchema.safeParse({ ...after, scope: crypto.randomUUID() }).success,
    false,
  );

  assert.equal(campaignReportSchema.safeParse({ ...after, remainingCount: 3 }).success, false);
  assert.equal(campaignReportSchema.safeParse({ ...after, reasons: [] }).success, false);
  const unsafe = Number.MAX_SAFE_INTEGER + 1;
  for (const change of [
    { count: unsafe },
    { budget: unsafe },
    { expenses: unsafe },
    { costParts: unsafe },
    { receipts: [{ ...payment, fee: unsafe }] },
    { receipts: [{ ...payment, principal: unsafe }] },
    { subscriptions: 2, receipts: [{ ...payment, principal: Number.MAX_SAFE_INTEGER }, payment] },
  ])
    assert.throws(() => at({ ...combined, ...change }, 2, due), /cap/);
  assert.throws(() => at({ ...combined, count: "invalid" }, 2, due), /number/);

  const paid = { ...payment, fee: 1000, principal: 25000 };
  const cohort = at(
    {
      ...combined,
      redemptions: 10,
      held: 0,
      reserved: 0,
      accounts: 10,
      subscriptions: 10,
      count: 10,
      expenses: 50000,
      costParts: 21_600_000_000,
      receipts: [
        ...Array.from({ length: 6 }, () => ({ ...paid, renewed: true })),
        {
          ...paid,
          cancelled: true,
          claim: "posted",
          amount: 12000,
          basis: { value: 25000, months: 1, future: 0, seconds: 4, duration: 10, usage: 100000000 },
        },
        { ...paid, cancelled: true },
        { ...paid, cancelled: true, due: due + 1 },
        { ...paid, unresolved: true },
      ],
    },
    2,
    due,
  );
  assert.deepEqual(
    [cohort.renewed, cohort.resolved, cohort.pending, cohort.future, cohort.rateBps],
    [6, 8, 1, 1, 7500],
  );
  assert.deepEqual(
    [cohort.collected, cohort.fees, cohort.refunds, cohort.expenses],
    [250000, 10000, 10000, 50000],
  );
  assert.equal(cohort.beforeParts, 33_600_000_000);
  assert.equal(cohort.afterParts, 21_600_000_000);
  assert.equal(cohort.remaining, 1100);
  assert.equal(cohort.remainingCount, 0);

  const retryEnd = due + 3 * 86400000;
  assert.equal(at(combined, 2, retryEnd - 1).rateBps, null);
  assert.equal(at(combined, 2, retryEnd).rateBps, 0);
  for (const change of [
    { disputed: true },
    { unresolved: true },
    { claim: "pending" },
    { due: null },
  ]) {
    const waiting = at(
      { ...combined, held: 0, receipts: [{ ...payment, ...change }] },
      2,
      retryEnd,
    );
    assert.equal(waiting.pending, 1);
    const earlyReview = at({ ...combined, receipts: [{ ...payment, ...change }] }, 2, due - 1);
    assert.equal(earlyReview.pending, 1);
    assert.equal(earlyReview.future, 0);
    assert.equal(waiting.uncertain, true);
    assert.equal(waiting.rateBps, null);
  }
  const credit = at(
    { ...combined, held: 0, reserved: 0, subscriptions: 0, costParts: 1, receipts: [] },
    2,
    due,
  );
  assert.equal(credit.beforeParts, -1);
  assert.throws(() => at({ ...combined, expenses: 18 * 2147483647 }, 2, due), /cap/);
  assert.equal(credit.fees, 0);
  assert.equal(credit.rateBps, null);
  assert.equal(credit.uncertain, false);
  successorExamples();

  const example = terms.parse({
    code: "DEMO",
    format: "shared",
    distribution: "portal",
    audience: { kind: "all" },
    starts: due,
    ends: due + 86400000,
    combine: false,
    count: 1,
    budget: 1000,
    perAccount: 1,
    benefit: { kind: "discount", plan: "Plus", cents: 1000 },
  });
  assert.deepEqual(estimate(example), {
    price: 2000,
    net: 1000,
    ceiling: 1000,
    fee: 50,
    contribution: -50,
  });
}

function successorExamples() {
  // A change cannot currently authorize a voluntary refund. If a historical
  // record carries one, keep its whole payment outside acquisition revenue.
  const cohort = { ...combined, held: 0, reserved: 0 };
  const review = { ...payment, successorClaims: ["pending"] };
  for (const state of ["filed", "pending", "approved", "submitted", "failed"]) {
    const receipts = [{ ...payment, successorClaims: [state] }];
    for (const when of [due - 1, due + 4 * 86400000]) {
      const open = at({ ...cohort, receipts }, 2, when);
      assert.deepEqual(
        [open.pending, open.future, open.resolved, open.reasons],
        [1, 0, 0, ["refund"]],
      );
    }
  }
  const receipts = [{ ...payment, successorClaims: ["posted"] }];
  const early = at({ ...cohort, receipts }, 2, due - 1);
  assert.deepEqual(
    [early.refundedEarly, early.future, early.refunds, early.collected],
    [1, 0, 0, 1600],
  );
  const mature = at({ ...cohort, receipts }, 2, due);
  assert.deepEqual(
    [mature.resolved, mature.rateBps, mature.refunds, mature.beforeParts],
    [1, 0, 0, 216_000_000],
  );
  for (const state of ["withdrawn", "denied"]) {
    const closed = { ...payment, renewed: true, successorClaims: [state] };
    assert.equal(at({ ...cohort, receipts: [closed] }, 2, due).rateBps, 10000);
  }
  const conflict = { ...payment, disputed: true, unresolved: true };
  for (const pair of [
    [review, conflict],
    [conflict, review],
  ]) {
    const result = at({ ...cohort, subscriptions: 2, receipts: pair }, 2, due);
    assert.deepEqual(result.reasons, ["dispute", "refund", "renewal"]);
  }
}

type Lab = Awaited<ReturnType<typeof fixture>>;
const uuid = () => crypto.randomUUID();
const item = { kind: "subscription", months: 1, plan: "Plus" } as const;

async function sale(l: Lab, view: () => ReturnType<typeof campaignReport>) {
  const quote = (await l.submit({ kind: "preview", item, codes: ["ECONPROMO", "ECONCREDIT"] }))
    .preview;
  assert(quote);
  await l.submit({ kind: "confirm", order: quote.id, consent: "pay-usd" });
  const holding = await view();
  assert.equal(holding.held, 2);
  assert.equal(holding.reserved, 900);
  assert.equal(holding.uncertain, true);
  l.rail.event(quote.id, "paid", l.clock());
  assert.equal(await l.service.poll(l.scope, quote.id), "paid");
  assert.equal(await l.service.poll(l.scope, quote.id), "paid");
  return quote.id;
}

async function reverse(
  setup: Setup,
  l: Lab,
  order: string,
  view: () => ReturnType<typeof campaignReport>,
) {
  const check = (await l.submit({ kind: "return", order })).request;
  assert(check);
  assert.equal(check.amount, 1920); // $16 principal plus 20% tax
  await l.submit({
    kind: "file",
    order,
    amount: check.amount,
    sequence: check.sequence,
    consent: "request-return",
  });
  const command = await financeCommand(setup, l.scope, {
    kind: "refund",
    order,
    amount: check.amount,
    expected: (await l.read()).revision,
    reason: "eligible",
  });
  assert.deepEqual(await l.service.finance?.(l.scope, command), { recorded: true });
  const waiting = await view();
  assert.equal(waiting.refunds, 0);
  assert.deepEqual(waiting.reasons, ["refund"]);
  assert.equal(waiting.pending, 1);
  assert.equal(
    await l.service.releaseRefund?.(l.scope, order, {
      send(i) {
        assert.equal(i.amount, 1920);
      },
      lookup(instruction) {
        return { instruction, reference: uuid(), posted: l.clock(), state: "posted" };
      },
    }),
    "posted",
  );
  const result = await view();
  assert.equal(result.refunds, 1600);
  assert.equal(result.used, 1800);
  assert(!result.uncertain);
}
async function costs(
  setup: Setup,
  l: Lab,
  view: (ids?: string[]) => ReturnType<typeof campaignReport>,
  discount: string,
  grant: string,
) {
  const [source] =
    await setup.root`select device from identity.connection where principal='economics' limit 1`;
  assert(source);
  await l.usage.repair(l.scope);
  const consume = async (name: string, input: number) => {
    const req = request(String(source.device), name, input, l.clock());
    await l.usage.record(l.scope, `hold-${name}`, req);
    await l.usage.record(l.scope, `send-${name}`, dispatch(req));
    const waiting = await view();
    assert.equal(waiting.uncertain, name !== "renewed");
    if (name === "promo") {
      assert.deepEqual((await view([discount])).reasons, []);
      assert.deepEqual((await view([grant])).reasons, ["dispatch"]);
    }
    await l.usage.record(l.scope, `bill-${name}`, settle(req));
  };
  await consume("included", 875000);
  assert.equal((await view()).costParts, 21_000_000);
  await consume("promo", 125000);
  const spent = await view();
  assert.equal(spent.costParts, 24_000_000);
  assert.equal((await view([discount])).costParts, 21_000_000);
  assert.equal((await view([grant])).costParts, 24_000_000);
  assert.equal(spent.beforeParts, 348_000_000);
  const end = (await l.read()).renewal;
  assert(end);
  l.advance(end - l.clock());
  const renewal = await l.service.renew(l.scope);
  assert(renewal);
  const waiting = await view();
  assert.equal(waiting.pending, 1);
  assert.equal(waiting.rateBps, null);
  l.rail.event(renewal, "paid", l.clock());
  assert.equal(await l.service.poll(l.scope, renewal), "paid");
  await consume("renewed", 875000);
  const renewed = await view();
  assert.equal(renewed.rateBps, 10000);
  assert.equal(renewed.collected, 1600);
  assert.equal(renewed.costParts, spent.costParts);
  // The same term can span two invoices. Only the lot remains attributable.
  await consume("remaining", 125000);
  assert.equal((await view()).costParts, 27_000_000);
}

async function reportDispute(
  setup: Setup,
  l: Lab,
  name: string,
  order: string,
  view: () => ReturnType<typeof campaignReport>,
) {
  const { scope, rail, service } = l;
  const before = await view();
  const signal = {
    order,
    payment: rail.sent.get(order)?.payment,
    kind: "provider",
    amount: 100,
    reference: uuid(),
    currency: "USD",
  };
  assert.equal(await service.external(scope, signal), "review");
  const pending = await view();
  assert.deepEqual(pending.reasons, ["dispute", ...before.reasons]);
  assert.equal(pending.pending, 1);
  assert.equal(pending.rateBps, null);
  const evidence = uuid();
  const decision = await financeCommand(setup, scope, {
    kind: "dismiss",
    order,
    reference: signal.reference,
    evidence,
    reason: "not-effective",
  });
  const correct = setup.connect(`${name}_correct`);
  const worker = setup.connect(`${name}_worker`);
  try {
    const result = await service.finance?.(scope, decision, {
      correct,
      worker,
      verified: () => undefined,
      dismissed: (owner, ref) => (owner === scope && ref === evidence ? signal : undefined),
    });
    assert.deepEqual(result, { recorded: true });
    assert.deepEqual(await view(), before);
  } finally {
    await Promise.all([correct.end(), worker.end()]);
  }
}

async function upgradeReport(setup: Setup, db: DB, sid: string) {
  const name = "campaigntransfer";
  const l = await fixture(setup, name);
  const { root } = setup;
  const { clock, usage, scope } = l;
  try {
    const code = "UPGRADE4";
    const id = await campaign(root, code, {
      benefit: plusDiscount,
      audience: { kind: "named", accounts: [scope] },
    });
    const view = () => fixtureReport(db, [id], clock(), sid);
    const [device] =
      await root`select device from identity.connection where principal='campaigntransfer' limit 1`;
    assert(device);
    const use = async (name: string, amount: number, included: boolean) => {
      const req = request(String(device.device), name, amount, clock());
      await usage.repair(scope);
      await usage.record(scope, `hold-${name}`, req);
      await usage.record(scope, `send-${name}`, dispatch(req));
      assert.deepEqual((await view()).reasons, included ? ["dispatch"] : []);
      await usage.record(scope, `bill-${name}`, settle(req));
    };
    const pay = async (order: string, checkPending = false) => {
      await l.submit({ kind: "confirm", order, consent: "pay-usd" });
      if (checkPending) {
        assert.deepEqual((await view()).reasons, ["renewal"]);
        await reportDispute(setup, l, name, order, view);
      }
      l.rail.event(order, "paid", clock());
      assert.equal(await l.service.poll(scope, order), "paid");
    };
    const { preview } = await l.submit({ kind: "preview", item, codes: [code] });
    assert(preview);
    await pay(preview.id);
    await use("acquisition", 875000, true);
    const original = (await l.read()).renewal;
    assert(original);
    const first = await view();
    assert.deepEqual([first.collected, first.fees, first.costParts], [1600, 50, 21_000_000]);
    l.advance(86400000);
    const change = await l.submit({ kind: "change", item: { ...item, plan: "Pro" } });
    assert(change.preview?.cycle?.kind === "change");
    await pay(change.preview.id, true);
    await assert.rejects(l.submit({ kind: "return", order: change.preview.id }), /ineligible/);
    const end = (await l.read()).renewal;
    assert(end && end > original);
    // Different costs make a silent swap of the payment basis observable.
    await use("upgraded", 1875000, false);
    const changed = await view();
    assert.deepEqual({ ...changed, asOf: first.asOf }, first);
    await reportDispute(setup, l, name, change.preview.id, view);
    await l.submit({ kind: "cancel", end });
    l.advance(original - clock());
    assert.equal((await view()).future, 1);
    l.advance(end - clock());
    assert.equal((await view()).rateBps, 0);
  } finally {
    await l.close();
  }
}

async function renewalReport(setup: Setup, db: DB, sid: string) {
  const name = "renewalreport";
  const l = await fixture(setup, name);
  const { scope, service, rail, clock, submit } = l;
  try {
    const code = "RENEW4";
    const id = await campaign(setup.root, code, {
      benefit: plusDiscount,
      audience: { kind: "named", accounts: [scope] },
    });
    const view = () => fixtureReport(db, [id], clock(), sid);
    const { preview } = await submit({ kind: "preview", item, codes: [code] });
    assert(preview);
    await submit({ kind: "confirm", order: preview.id, consent: "pay-usd" });
    rail.event(preview.id, "paid", clock());
    assert.equal(await service.poll(scope, preview.id), "paid");
    const end = (await l.read()).renewal;
    assert(end);
    l.advance(end - clock());
    const order = await service.renew(scope);
    assert(order);
    rail.event(order, "paid", clock());
    assert.equal(await service.poll(scope, order), "paid");
    assert.equal((await l.usage.inspect(scope)).term?.id, `paid-${preview.id}`);
    assert.equal((await view()).rateBps, 10000);
    await reportDispute(setup, l, name, order, view);

    const check = async (state: string) => {
      const { request } = await submit({ kind: "return", order });
      assert(request);
      assert.equal(request.state, state);
      const report = await view();
      assert.deepEqual(
        [report.collected, report.fees, report.refunds, report.beforeParts],
        [1600, 50, 0, 372_000_000],
      );
      if (state === "posted") {
        assert.deepEqual([report.resolved, report.rateBps, report.uncertain], [1, 0, false]);
      } else {
        assert.deepEqual(
          [report.pending, report.renewed, report.rateBps, report.reasons],
          [1, 0, null, ["refund"]],
        );
      }
      return request;
    };
    const offer = (await submit({ kind: "return", order })).request;
    assert(offer);
    assert.equal(offer.amount, 2000);
    const file = { kind: "file", order, amount: offer.amount, consent: "request-return" } as const;
    // A stale review preserves the filing but cannot pause the subscription.
    await submit({ ...file, sequence: offer.sequence + 1 });
    const filed = await check("filed");
    await submit({ ...file, sequence: filed.sequence });
    await check("pending");
    const approve = await financeCommand(setup, scope, {
      kind: "refund",
      order,
      amount: offer.amount,
      expected: (await l.read()).revision,
      reason: "eligible",
    });
    assert.deepEqual(await service.finance?.(scope, approve), { recorded: true });
    await check("approved");
    const reference = uuid();
    let sent = 0;
    for (const state of ["submitted", "failed", "posted"] as const) {
      const result: string | undefined = await service.releaseRefund?.(scope, order, {
        send(instruction) {
          sent++;
          assert.equal(instruction.amount, 2000);
        },
        lookup(instruction) {
          if (state === "submitted") return;
          if (state === "failed") return { instruction, reference, state };
          return { instruction, reference, state, posted: clock() };
        },
      });
      assert.equal(result, state === "submitted" ? "pending" : state);
      await check(state);
    }
    assert.equal(sent, 1);
    // A contradictory terminal event is a durable order dispute. It must
    // still override a posted claim after the contract has been retired.
    rail.event(order, "declined", clock(), 2);
    assert.equal(await service.poll(scope, order), "review");
    const disputed = await view();
    assert.deepEqual(
      [disputed.pending, disputed.rateBps, disputed.reasons, disputed.refunds],
      [1, null, ["dispute"], 0],
    );
  } finally {
    await l.close();
  }
}

async function reportAuthority({ root }: Setup, db: DB, l: Lab) {
  const code = "SEPARATE";
  const id = await campaign(root, code, {
    audience: { kind: "named", accounts: [l.scope] },
    benefit: { kind: "grant", cents: 500, days: 1 },
  });
  const { grantPreview } = await l.submit({ kind: "checkGrant", code });
  assert(grantPreview);
  await l.submit({ kind: "redeem", code, expected: grantPreview });
  const sid = uuid(),
    role = uuid();
  await root`insert into workforce.session(id,"userId",token,"expiresAt","createdAt","updatedAt")
    values(${sid},'staff',${uuid()},now()+interval '1 hour',now(),now())`;
  const view = () => campaignReport(db, [id], sid, "staff");
  await assert.rejects(view(), /authority/);
  await root`insert into workforce.role values(${role},'Campaign reporting','["report"]')`;
  await root`insert into workforce.assignment(role,staff,resource) select ${role},'staff',resource from workforce.catalog_scope`;
  const separate = await view();
  assert.deepEqual([separate.accounts, separate.redemptions, separate.used], [1, 1, 500]);
  assert.deepEqual(
    [separate.subscriptions, separate.fees, separate.costParts, separate.collected],
    [0, 0, 0, 0],
  );
  // The five-hour window is exhausted. This standalone grant expires first.
  const [source] =
    await root`select device from identity.connection where principal='economics' limit 1`;
  assert(source);
  const req = request(String(source.device), "standalone", 125000, l.clock());
  await l.usage.repair(l.scope);
  await l.usage.record(l.scope, "hold-standalone", req);
  await l.usage.record(l.scope, "send-standalone", dispatch(req));
  assert.deepEqual((await view()).reasons, ["dispatch"]);
  await l.usage.record(l.scope, "bill-standalone", settle(req));
  assert.equal((await view()).beforeParts, -3_000_000);
  await assert.rejects(campaignReport(db, [id], sid, "owner"), /authority/);
  for (const client of [l.account, l.receipts]) {
    await assert.rejects(client`select campaigns.report(${sid},'staff',array[${id}::uuid])`, {
      code: "42501",
    });
  }
  await root`delete from workforce.assignment where role=${role}`;
  await root`delete from workforce.role where id=${role}`;
  await assert.rejects(view(), /authority/);
  await root`delete from workforce.session where id=${sid}`;
}

export async function campaignReportChecks(setup: Setup) {
  examples();
  const { root } = setup,
    staff = setup.connect("p_staff"),
    db = drizzle(staff);
  const l = await fixture(setup, "economics"),
    second = await fixture(setup, "othercohort");
  const sid = uuid();
  try {
    await root`insert into workforce.session(id,"userId",token,"expiresAt","createdAt","updatedAt")
    values(${sid},'owner',${uuid()},now()+interval '1 hour',now(),now())`;
    const settings = {
      audience: { kind: "named" as const, accounts: [l.scope, second.scope] },
      starts: l.clock(),
      ends: l.clock() + 31 * 86400000,
      count: 2,
      budget: 1000,
    };
    const discount = await campaign(root, "ECONPROMO", { ...settings, benefit: plusDiscount });
    const grant = await campaign(root, "ECONCREDIT", settings),
      ids = [discount, grant];
    const view = (selected: string[] = ids) => fixtureReport(db, selected, l.clock(), sid);
    await assert.rejects(
      staff.begin("isolation level repeatable read", async (tx) => {
        await tx`select campaigns.report(${sid},'owner',array[${grant}::uuid])`;
      }),
      { code: "42501" },
    );
    const start = await instant(db);
    const actual = await campaignReport(db, ids, sid, "owner");
    assert(start <= actual.asOf && actual.asOf <= (await instant(db)));
    assert.equal(actual.remaining, 2000);
    await assert.rejects(campaignReport(db, [grant, grant], sid, "owner"));
    await assert.rejects(campaignReport(db, [discount, uuid()], sid, "owner"));
    await sale(l, view);
    const paired = await view();
    assert.deepEqual(
      [paired.redemptions, paired.accounts, paired.subscriptions, paired.collected, paired.fees],
      [2, 1, 1, 1600, 50],
    );
    assert.equal((await view([discount])).used, 400);
    assert.equal((await view([grant])).used, 500);
    await costs(setup, l, view, discount, grant);
    second.advance(l.clock() - second.clock());
    second.rates.taxBps = 2000;
    const refunded = await sale(second, view);
    await reverse(setup, second, refunded, view);
    const early = await view();
    assert.equal(early.refundedEarly, 1);
    assert.equal(early.resolved, 1);
    assert.equal(early.future, 0);
    assert.equal(early.rateBps, 10000);
    await root`insert into campaigns.expense(id,campaign,kind,cents,actor) values(${uuid()},${grant},'partner',50000,'owner')`;
    const all = await fixtureReport(db, ids, second.clock() + 31 * 86400000, sid);
    assert.deepEqual(
      [all.accounts, all.subscriptions, all.fees, all.resolved, all.rateBps],
      [2, 2, 100, 2, 5000],
    );
    assert.equal(all.beforeParts, 333_000_000);
    assert.equal(all.afterParts, -11_667_000_000);
    assert.equal(all.remaining, 200);
    await reportAuthority(setup, db, l);
    await upgradeReport(setup, db, sid);
    await renewalReport(setup, db, sid);
    await root`delete from workforce.session where id=${sid}`;
    await assert.rejects(campaignReport(db, ids, sid, "owner"), /authority/);
  } finally {
    await Promise.all([l.close(), second.close(), staff.end()]);
  }
}
