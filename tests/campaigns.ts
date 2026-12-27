import assert from "node:assert/strict";
import type postgres from "postgres";
import { debit } from "../apps/api/src/ledger/activity.ts";
import { ordered } from "../apps/api/src/ledger/funds.ts";
import { day } from "../apps/api/src/ledger/model.ts";
import { anniversary } from "../apps/api/src/ledger/windows.ts";
import { estimate, type Terms, terms } from "../packages/contracts/src/campaigns.ts";
import { fixture, type Setup } from "./checkout.ts";
import { campaign, credit, discount } from "./fixtures/campaigns.ts";
import { enable, epoch, grant, purchase, request } from "./fixtures/ledger.ts";
import { simulation } from "./money.ts";

type Lab = Awaited<ReturnType<typeof fixture>>;
const plus = { kind: "subscription", months: 1, plan: "Plus" } as const;
const at = Date.UTC(2026, 11, 25);
const close = Date.UTC(2027, 0, 1);

async function revise(
  root: postgres.Sql,
  id: string,
  state: "closed" | "live",
  delta: Partial<Terms> = {},
) {
  await root`insert into campaigns.revision(id,revision,state,terms) select id,revision+1,${state},terms||${root.json(delta)}::jsonb from campaigns.revision where id=${id} order by revision desc limit 1`;
}
async function status(root: postgres.Sql, id: string) {
  const rows =
    await root`select state,cents from campaigns.redemption where campaign=${id} order by state`;
  return rows.map((r) => [r.state, r.cents]);
}
async function preview(l: Lab, ...codes: string[]) {
  const q = (await l.submit({ kind: "preview", item: plus, codes })).preview;
  assert(q);
  return q;
}
function confirm(l: Lab, order: string) {
  return l.submit({ kind: "confirm", order, consent: "pay-usd" });
}
async function direct(l: Lab, code: string) {
  const check = await l.submit({ kind: "checkGrant", code });
  const expected = check.grantPreview;
  assert(expected);
  return l.action({ kind: "redeem", code, expected }, check.revision);
}
async function collect(l: Lab, code: string) {
  return l.service.customer(l.sid, await direct(l, code));
}
function spendOrder() {
  const device = crypto.randomUUID();
  for (const source of ["goodwill", "promotion", "purchased"] as const) {
    const s = simulation();
    const cash = source === "purchased";
    if (cash) {
      s.write(purchase());
      s.write(enable);
    } else s.write(grant("award", source, 7));
    const call = (id: string, n: number) =>
      s.run(request(device, id, n, epoch, "eligible", cash ? 2 : 1));
    assert.equal(call("included", 18750)?.customer, 0);
    const effect = call("funded", 5000000);
    assert.equal(effect?.provider, 5000000);
    const book = s.book(),
      attempt = book.attempts.get("funded-first");
    assert(attempt);
    assert.deepEqual(debit(book, attempt), {
      purchased: 0,
      promotion: 0,
      goodwill: 0,
      corrected: 0,
      [source]: 120000000,
    });
    assert.deepEqual(effect?.parts, [{ lot: cash ? "cash" : "award", amount: 120000000 }]);
  }
  for (const earlier of ["goodwill", "promotion"] as const) {
    const s = simulation();
    s.write(grant("second", earlier === "goodwill" ? "promotion" : "goodwill", 8));
    s.write(grant("first", earlier, 7));
    s.write(purchase());
    s.run(request(device, "included", 18750));
    assert.deepEqual(s.run(request(device, "all", 5000000))?.parts, [
      { lot: "first", amount: 120000000 },
    ]);
    assert.equal(s.book().lots.get("cash")?.spent, 0);
  }
}
async function cohorts(root: postgres.Sql, a: Lab, b: Lab) {
  const named = await campaign(root, "ASSIGNED", { format: "personal", perAccount: 3 });
  const code = async (l: Lab) =>
    (await l.read()).campaigns?.offers.find((x) => x.id === named)?.code;
  const key = await code(a);
  assert(key);
  const otherKey = await code(b);
  assert(otherKey);
  assert.notEqual(key, otherKey);
  await assert.rejects(collect(b, key), /ineligible/);
  const c = await direct(a, key);
  const replies = await Promise.all([a.service.customer(a.sid, c), a.service.customer(a.sid, c)]);
  assert.equal(replies[0].receipt, replies[1].receipt);
  for (let i = 0; i < 2; i++) await collect(a, key);
  await assert.rejects(collect(a, key), /ineligible/);
  assert.equal((await status(root, named)).length, 3);
  await collect(b, otherKey);
  const hidden = await campaign(root, "HIDDEN", {
    distribution: "unlisted",
    audience: { kind: "named", accounts: [a.scope] },
  });
  assert(!(await a.read()).campaigns?.offers.some((x) => x.id === hidden));
  await assert.rejects(collect(b, "HIDDEN"), /ineligible/);
  await collect(a, "hidden");
  await assert.rejects(collect(a, "HIDDEN"), /ineligible/);
  const mail = await campaign(root, "EMAIL5", {
    distribution: "email",
    audience: { kind: "never" },
  });
  const handoff = (id = mail) => a.service.captureCampaign(a.scope, id);
  assert.equal(await handoff(), false);
  await a.submit({ kind: "optIn", enabled: true });
  assert.equal(await handoff(hidden), false);
  assert.equal(await handoff(named), false);
  await a.submit({ kind: "optIn", enabled: false });
  assert.equal(await handoff(), false);
  await a.submit({ kind: "optIn", enabled: true });
  assert.equal(await handoff(), true);
  assert.equal(await handoff(), false);
  const another = await campaign(root, "MAILNEW", { distribution: "email" });
  await revise(root, another, "live", { audience: { kind: "named", accounts: [b.scope] } });
  assert.equal(await handoff(another), false);
  await root`update identity.principal set "createdAt"='2026-12-24' where id in (select principal from identity.member where scope=${a.scope})`;
  const fresh = await campaign(root, "FRESH", {
    audience: { kind: "new", since: at - day },
    perAccount: null,
    count: 4,
  });
  for (let n = 0; n < 4; n++) await collect(a, "FRESH");
  await assert.rejects(collect(a, "FRESH"), /ineligible/);
  assert.equal((await status(root, fresh)).length, 4);
  await campaign(root, "MEMBER", { audience: { kind: "plans", plans: ["Plus"] } });
  await assert.rejects(collect(a, "MEMBER"), /ineligible/);
  const changed = await campaign(root, "RECHECK");
  const action = await direct(a, "RECHECK");
  await revise(root, changed, "live", { benefit: { ...credit, cents: 499 } });
  await assert.rejects(a.service.customer(a.sid, action), /stale/);
  assert.deepEqual(await status(root, changed), []);
  await assert.rejects(a.account`select * from campaigns.redemption`, { code: "42501" });
  assert.equal(
    (await a.account`select * from campaigns.available(${b.scope},${at},'Free')`).length,
    0,
  );
}

async function race(root: postgres.Sql, a: Lab, b: Lab) {
  const id = await campaign(root, "LAST4", { benefit: discount, count: 1, budget: 1000 });
  const bonus = await campaign(root, "BONUS", { budget: 500 });
  const solo = await campaign(root, "SOLO", { combine: false });
  await campaign(root, "NOMIX", { combine: false, benefit: discount });
  await campaign(root, "POOR", { benefit: { ...discount, cents: 1000 }, budget: 400 });
  for (const codes of [
    ["LAST4", "SOLO"],
    ["NOMIX", "SOLO"],
    ["LAST4", "LAST4"],
    ["BONUS", "BONUS"],
    ["NOMIX", "BONUS"],
    ["LAST4", "NOMIX"],
    ["BONUS", "SOLO"],
    ["POOR"],
  ]) {
    await assert.rejects(preview(a, ...codes), /ineligible/);
  }
  assert.deepEqual(await status(root, solo), []);
  const common = await campaign(root, "SCALE", {
    benefit: { ...discount, alternatives: [{ plan: "Pro", cents: 1000 }] },
    budget: 400,
  });
  await assert.rejects(
    a.submit({ kind: "preview", item: { ...plus, plan: "Pro" }, codes: ["SCALE"] }),
    /ineligible/,
  );
  assert.deepEqual(await status(root, common), []);
  const accepted = await preview(a, "SCALE");
  await confirm(a, accepted.id);
  await assert.rejects(preview(b, "SCALE"), /ineligible/);
  a.rail.event(accepted.id, "declined", a.clock());
  assert.equal(await a.service.poll(a.scope, accepted.id), "declined");
  assert.deepEqual(await status(root, common), [["released", 400]]);
  assert.equal(a.rail.sent.size, 1);
  await assert.rejects(
    a.submit({ kind: "preview", item: { ...plus, months: 12 }, codes: ["LAST4"] }),
    /ineligible/,
  );
  assert.equal((await a.preview({ ...plus, months: 12 })).total, 20000);
  const offers = await Promise.all([preview(a, "LAST4", "BONUS"), preview(b, "BONUS", "LAST4")]);
  assert(offers.every((x) => x.total === 1600));
  const results = await Promise.allSettled([confirm(a, offers[0].id), confirm(b, offers[1].id)]);
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
  const [first, other] = results[0].status === "fulfilled" ? [a, b] : [b, a];
  const order = (await first.read()).inFlight?.order;
  assert(order);
  assert.equal(other.rail.sent.size, other === a ? 1 : 0);
  first.advance(day);
  first.rail.event(order, "unknown", first.clock());
  assert.equal(await first.service.poll(first.scope, order), "review");
  assert.deepEqual(await status(root, id), [["held", 400]]);
  assert.deepEqual(await status(root, bonus), [["held", 500]]);
  await assert.rejects(preview(other, "LAST4"), /ineligible/);
  assert.equal((await other.preview(plus)).total, 2000);
  await revise(root, id, "closed");
  await revise(root, bonus, "closed");
  first.rail.event(order, "paid", first.clock(), 2);
  // An interrupted grant append rolls back the term and payment too.
  await root`create function campaigns.interrupt_credit() returns trigger language plpgsql as $$
   begin raise exception 'simulated interruption'; end $$`;
  await root`create trigger interrupt_credit before insert on metering.journal
    for each row when (new.body::jsonb#>>'{input,source}'='promotion')
    execute function campaigns.interrupt_credit()`;
  try {
    await assert.rejects(first.service.poll(first.scope, order));
    assert.equal((await first.usage.inspect(first.scope)).term?.plan, "Free");
    assert.deepEqual(await status(root, bonus), [["held", 500]]);
    assert.deepEqual(await status(root, id), [["held", 400]]);
  } finally {
    await root`drop trigger interrupt_credit on metering.journal`;
    await root`drop function campaigns.interrupt_credit()`;
  }
  for (let i = 0; i < 2; i++) assert.equal(await first.service.poll(first.scope, order), "paid");
  assert.deepEqual(await status(root, id), [["paid", 400]]);
  assert.deepEqual(await status(root, bonus), [["paid", 500]]);
  assert.equal((await first.usage.inspect(first.scope)).lots.size, 1);
  const doc = await first.submit({ kind: "document", order });
  assert.equal(doc.document?.quote.principal, 1600);
  assert.equal(doc.history[0]?.claim?.amount, 1600);
  const changed = await first.submit({ kind: "change", item: { ...plus, plan: "Pro" } });
  assert.equal(changed.preview?.total, 3400);
  first.advance(anniversary(first.clock(), 1) - first.clock() - 3 * day);
  assert.equal(await first.service.reminder(first.scope), true);
  assert.equal([...first.rail.notices.values()].at(-1)?.renewal?.totalUSD, 2000);
  first.advance(3 * day);
  const renewal = await first.service.renew(first.scope);
  assert(renewal);
  assert.equal(first.rail.sent.get(renewal)?.total, 2000);
  first.rail.event(renewal, "paid", first.clock());
  assert.equal(await first.service.poll(first.scope, renewal), "paid");
}

async function late(root: postgres.Sql, a: Lab, b: Lab) {
  const id = await campaign(root, "REUSE", { benefit: discount, budget: 400 });
  const grantId = await campaign(root, "AGAIN", { budget: 500 });
  const buy = async (l: Lab) => {
    const { id } = await preview(l, "REUSE", "AGAIN");
    await confirm(l, id);
    return id;
  };
  const old = await buy(a);
  await assert.rejects(buy(b), /ineligible/);
  a.rail.event(old, "cancelled", at);
  for (let n = 0; n < 2; n++) assert.equal(await a.service.poll(a.scope, old), "cancelled");
  const next = await buy(b);
  a.rail.event(old, "paid", at, 2);
  assert.equal(await a.service.poll(a.scope, old), "review");
  assert.equal((await a.usage.inspect(a.scope)).lots.size, 0);
  b.rail.event(next, "paid", at);
  assert.equal(await b.service.poll(b.scope, next), "paid");
  for (const [campaign, amount] of [
    [id, 400],
    [grantId, 500],
  ] as const)
    assert.deepEqual(await status(root, campaign), [
      ["paid", amount],
      ["released", amount],
    ]);
  await campaign(root, "FORMER", { audience: { kind: "former" } });
  await campaign(root, "NEVER", { audience: { kind: "never" } });
  const end = anniversary(at, 1);
  await b.submit({ kind: "cancel", end });
  b.advance(end - at);
  await collect(b, "FORMER");
  await assert.rejects(collect(b, "NEVER"), /ineligible/);
}

async function expiry(root: postgres.Sql, l: Lab) {
  const short = await campaign(root, "WEEK7", { ends: close, benefit: { ...credit, days: 7 } });
  const normal = await campaign(root, "MONTH30", { ends: close });
  for (const code of ["WEEK7", "MONTH30"]) await collect(l, code);
  await revise(root, short, "closed");
  await revise(root, normal, "closed");
  const book = await l.usage.inspect(l.scope);
  const valid = (t: number) => ordered(book, t).map((r) => r.expires);
  assert.deepEqual(valid(close - 1), [close, Date.UTC(2027, 0, 24)]);
  assert.deepEqual(valid(close), [Date.UTC(2027, 0, 24)]);
  assert.deepEqual(valid(at + 30 * day), []);
  assert.equal(book.term?.plan, "Free");
  await assert.rejects(collect(l, "WEEK7"), /ineligible/);
}

export async function campaignSuite(setup: Setup) {
  const { root } = setup;
  spendOrder();
  const base = {
    code: "EDGE",
    starts: at,
    ends: close,
    count: 1,
    budget: 50000,
    perAccount: 1,
    combine: false,
    format: "shared",
    distribution: "portal",
    audience: { kind: "all" },
  };
  const result = terms.parse({ ...base, benefit: { kind: "grant", cents: 500 } }).benefit;
  assert(result.kind === "grant" && result.days === 30);
  assert.equal(
    estimate(terms.parse({ ...base, benefit: { ...discount, cents: 1000 } }))?.contribution,
    -50,
  );
  assert.throws(() =>
    terms.parse({ ...base, benefit: credit, format: "personal", distribution: "unlisted" }),
  );
  const make = (name: string) => fixture(setup, name, undefined, at);
  const a = await make("buyerfirst"),
    b = await make("buyersecond"),
    c = await make("latefirst"),
    d = await make("latesecond");
  try {
    await race(root, a, b);
    await late(root, c, d);
  } finally {
    await Promise.all([a.close(), b.close(), c.close(), d.close()]);
  }
  const left = await make("offersleft"),
    right = await make("offersright");
  try {
    await expiry(root, left);
    await cohorts(root, left, right);
  } finally {
    await Promise.all([left.close(), right.close()]);
  }
  console.log("Campaign holds, replay, eligibility, consent, grants and expiry passed");
}
