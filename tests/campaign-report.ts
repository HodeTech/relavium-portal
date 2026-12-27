import assert from "node:assert/strict";
import { drizzle } from "drizzle-orm/postgres-js";
import type { DB } from "../apps/api/src/access/common.ts";
import { campaignReport, contribution } from "../apps/api/src/checkout/campaign-report.ts";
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
  costParts: 144_000_000, // $6 realized, independently of $9 promised.
  expenses: 0,
  receipts: [payment],
};

function examples() {
  const before = contribution(combined, 2, due - 1);
  assert.deepEqual(before, {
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
  const after = contribution({ ...combined, receipts: [posted] }, 2, due);
  assert.equal(after.refunds, 200);
  assert.equal(after.beforeParts, 168_000_000);
  assert.equal(after.rateBps, 0);
  assert.equal(after.used, 900);
  assert.throws(
    () => contribution({ ...combined, receipts: [{ ...posted, amount: 241 }] }, 2, due),
    /refund/,
  );
  assert.throws(
    () => contribution({ ...combined, receipts: [{ ...posted, principal: 2000 }] }, 2, due),
    /basis/,
  );
  assert.throws(() => contribution(combined, 1, due), /incomplete/);
  assert.throws(() => contribution({ ...combined, receipts: [] }, 2, due), /incomplete/);
  assert.equal(campaignReportSchema.safeParse({ ...after, accounts: 3 }).success, false);
  assert.equal(
    campaignReportSchema.safeParse({ ...after, scope: crypto.randomUUID() }).success,
    false,
  );

  const paid = { ...payment, fee: 1000, principal: 25000 };
  const cohort = contribution(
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
  assert.equal(contribution(combined, 2, retryEnd - 1).rateBps, null);
  assert.equal(contribution(combined, 2, retryEnd).rateBps, 0);
  for (const change of [{ disputed: true }, { unresolved: true }, { claim: "pending" }]) {
    const waiting = contribution(
      { ...combined, held: 0, receipts: [{ ...payment, ...change }] },
      2,
      retryEnd,
    );
    assert.equal(waiting.pending, 1);
    assert.equal(waiting.uncertain, true);
    assert.equal(waiting.rateBps, null);
  }
  const credit = contribution(
    { ...combined, held: 0, reserved: 0, subscriptions: 0, costParts: 1, receipts: [] },
    2,
    due,
  );
  assert.equal(credit.beforeParts, -1);
  assert.throws(() => contribution({ ...combined, expenses: 18 * 2147483647 }, 2, due), /cap/);
  assert.equal(credit.fees, 0);
  assert.equal(credit.uncertain, false);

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
  assert(waiting.uncertain);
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
async function costs(setup: Setup, l: Lab, view: () => ReturnType<typeof campaignReport>) {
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
    await l.usage.record(l.scope, `bill-${name}`, settle(req));
  };
  await consume("included", 875000);
  assert.equal((await view()).costParts, 21_000_000);
  await consume("promo", 125000);
  const spent = await view();
  assert.equal(spent.costParts, 24_000_000);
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

async function reportAuthority({ root }: Setup, db: DB, l: Lab) {
  const code = "SEPARATE";
  const id = await campaign(root, code, { audience: { kind: "named", accounts: [l.scope] } });
  const { grantPreview } = await l.submit({ kind: "checkGrant", code });
  assert(grantPreview);
  await l.submit({ kind: "redeem", code, expected: grantPreview });
  const sid = uuid(),
    role = uuid();
  await root`insert into workforce.session(id,"userId",token,"expiresAt","createdAt","updatedAt")
    values(${sid},'staff',${uuid()},now()+interval '1 hour',now(),now())`;
  const view = () => campaignReport(db, [id], l.clock(), sid);
  await assert.rejects(view(), /authority/);
  await root`insert into workforce.role values(${role},'Campaign reporting','["report"]')`;
  await root`insert into workforce.assignment(role,staff,resource) select ${role},'staff',resource from workforce.catalog_scope`;
  const separate = await view();
  assert.deepEqual([separate.accounts, separate.redemptions, separate.used], [1, 1, 500]);
  assert.deepEqual(
    [separate.subscriptions, separate.fees, separate.costParts, separate.collected],
    [0, 0, 0, 0],
  );
  await root`delete from workforce.assignment where role=${role}`;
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
      ends: l.clock() + 86400000,
      count: 2,
      budget: 1000,
    };
    const discount = await campaign(root, "ECONPROMO", { ...settings, benefit: plusDiscount });
    const grant = await campaign(root, "ECONCREDIT", settings),
      ids = [discount, grant];
    const view = (selected = ids) => campaignReport(db, selected, l.clock(), sid);
    assert.equal((await view()).remaining, 2000);
    await assert.rejects(view([grant, grant]));
    await assert.rejects(view([discount, uuid()]));
    await sale(l, view);
    const paired = await view();
    assert.deepEqual(
      [paired.redemptions, paired.accounts, paired.subscriptions, paired.collected, paired.fees],
      [2, 1, 1, 1600, 50],
    );
    assert.equal((await view([discount])).used, 400);
    assert.equal((await view([grant])).used, 500);
    await costs(setup, l, view);
    second.rates.taxBps = 2000;
    const refunded = await sale(second, view);
    await reverse(setup, second, refunded, view);
    await root`insert into campaigns.expense values(${uuid()},${grant},'partner',50000)`;
    const all = await view();
    assert.deepEqual(
      [all.accounts, all.subscriptions, all.fees, all.resolved, all.rateBps],
      [2, 2, 100, 2, 5000],
    );
    assert.equal(all.beforeParts, 333_000_000);
    assert.equal(all.afterParts, -11_667_000_000);
    assert.equal(all.remaining, 200);
    await reportAuthority(setup, db, l);
    await root`delete from workforce.session where id=${sid}`;
    await assert.rejects(view(), /authority/);
  } finally {
    await Promise.all([l.close(), second.close(), staff.end()]);
  }
}
