import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type postgres from "postgres";
import { outcome } from "../apps/api/src/checkout/outcomes.ts";
import { checkout } from "../apps/api/src/checkout/service.ts";
import { debit } from "../apps/api/src/ledger/activity.ts";
import { ordered } from "../apps/api/src/ledger/funds.ts";
import { day } from "../apps/api/src/ledger/model.ts";
import { anniversary } from "../apps/api/src/ledger/windows.ts";
import { estimate, type Terms, terms } from "../packages/contracts/src/campaigns.ts";
import { campaignFollowup } from "./campaign-recovery.ts";
import { fixture, type Setup, whileBlocked } from "./checkout.ts";
import { environment } from "./environment.ts";
import { campaign, credit, discount } from "./fixtures/campaigns.ts";
import { enable, epoch, grant, purchase, request } from "./fixtures/ledger.ts";
import { fixturePrices, Rail } from "./fixtures/rail.ts";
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
async function personal(root: postgres.Sql, a: Lab, b: Lab) {
  const assigned = await campaign(root, "ASSIGNED", {
    format: "personal",
    audience: { kind: "all" },
    perAccount: 2,
  });
  const code = async (l: Lab) =>
    (await l.read()).campaigns?.offers.find((x) => x.id === assigned)?.code;
  const key = await code(a);
  assert(key);
  const otherKey = await code(b);
  assert(otherKey);
  assert.notEqual(key, otherKey);
  await assert.rejects(collect(b, key), /ineligible/);
  await assert.rejects(collect(a, otherKey), /ineligible/);
  assert.deepEqual(await status(root, assigned), []);
  const c = await direct(a, key);
  const replies = await Promise.all([a.service.customer(a.sid, c), a.service.customer(a.sid, c)]);
  assert.equal(replies[0].receipt, c.expected + 1);
  assert.equal(replies[0].receipt, replies[1].receipt);
  const statusOf = async (operation: string) =>
    (await a.submit({ kind: "creditStatus", operation })).creditStatus;
  assert.deepEqual(await statusOf(c.operation), { operation: c.operation, state: "added" });
  const late = await direct(a, key);
  assert.deepEqual(await statusOf(late.operation), { operation: late.operation, state: "refused" });
  await assert.rejects(a.service.customer(a.sid, late), /operation/);
  assert.equal((await status(root, assigned)).length, 1);
  await collect(a, key);
  await assert.rejects(collect(a, key), /ineligible/);
  for (let i = 0; i < 2; i++) await collect(b, otherKey);
  await assert.rejects(collect(b, otherKey), /ineligible/);
  const owners = await root`select scope,count(*)::integer as uses from campaigns.redemption
    where campaign=${assigned} and state='paid' group by scope`;
  assert.deepEqual(Object.fromEntries(owners.map((x) => [x.scope, x.uses])), {
    [a.scope]: 2,
    [b.scope]: 2,
  });
}

async function cohorts(root: postgres.Sql, a: Lab, b: Lab) {
  await personal(root, a, b);
  const shared = await campaign(root, "THRICE", { perAccount: 3 });
  for (let i = 0; i < 3; i++) await collect(a, "THRICE");
  await assert.rejects(collect(a, "THRICE"), /ineligible/);
  await collect(b, "THRICE");
  assert.equal((await status(root, shared)).length, 4);
  const hidden = await campaign(root, "HIDDEN", {
    distribution: "unlisted",
    audience: { kind: "named", accounts: [a.scope] },
  });
  assert(!(await a.read()).campaigns?.offers.some((x) => x.id === hidden));
  await assert.rejects(collect(b, "HIDDEN"), /ineligible/);
  assert.deepEqual(await status(root, hidden), []);
  await collect(a, "hidden");
  await assert.rejects(collect(a, "HIDDEN"), /ineligible/);
  assert.deepEqual(await status(root, hidden), [["paid", 500]]);
  const mail = await campaign(root, "EMAIL5", {
    distribution: "email",
    audience: { kind: "never" },
  });
  const portal = await campaign(root, "PORTALONLY");
  const handoff = (id = mail) => a.service.captureCampaign(a.scope, id);
  assert.equal(await handoff(), false);
  await a.submit({ kind: "optIn", enabled: true });
  assert.equal(await handoff(hidden), false);
  assert.equal(await handoff(portal), false);
  await a.submit({ kind: "optIn", enabled: false });
  assert.equal(await handoff(), false);
  assert.equal(await b.service.captureCampaign(b.scope, mail), false);
  const { receipt: consent } = await a.submit({ kind: "optIn", enabled: true });
  assert.equal(await handoff(), true);
  assert.equal(await handoff(), false);
  const another = await campaign(root, "MAILNEW", { distribution: "email" });
  await a.submit({ kind: "optIn", enabled: false });
  assert.equal(await handoff(another), false);
  await a.submit({ kind: "optIn", enabled: true });
  await assert.rejects(
    a.account`insert into campaigns.consent values(${a.scope},2147483647,true,${at})`,
    { code: "23503" },
  );
  await revise(root, another, "live", { audience: { kind: "named", accounts: [b.scope] } });
  assert.equal(await handoff(another), false);
  const captures =
    await root`select scope,campaign,revision,consent,captured::text from campaigns.capture
    where campaign in (${mail},${hidden},${portal},${another})`;
  assert.equal(captures.length, 1);
  assert.deepEqual(captures[0], {
    scope: a.scope,
    campaign: mail,
    revision: 1,
    consent,
    captured: String(a.clock()),
  });
  await root`update identity.principal set "createdAt"='2026-12-24' where id in (select principal from identity.member where scope=${a.scope})`;
  const fresh = await campaign(root, "FRESH", {
    audience: { kind: "new", since: at - day },
    perAccount: null,
    count: 4,
  });
  for (let n = 0; n < 4; n++) await collect(a, "FRESH");
  await assert.rejects(collect(a, "FRESH"), /ineligible/);
  assert.equal((await status(root, fresh)).length, 4);
  const limited = await campaign(root, "BUDGETONLY", { perAccount: null, budget: 1000, count: 3 });
  await collect(a, "BUDGETONLY");
  await collect(a, "BUDGETONLY");
  await assert.rejects(collect(a, "BUDGETONLY"), /ineligible/);
  await assert.rejects(collect(b, "BUDGETONLY"), /ineligible/);
  assert.deepEqual(await status(root, limited), [
    ["paid", 500],
    ["paid", 500],
  ]);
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

async function oneLimit(root: postgres.Sql, a: Lab, b: Lab) {
  // Each race has exactly one binding limit. Neither limit can mask the other.
  for (const [code, count, budget] of [
    ["ONESLOT", 1, 1000],
    ["LASTUSD", 2, 400],
  ] as const) {
    const id = await campaign(root, code, { benefit: discount, count, budget });
    const orders = await Promise.all([preview(a, code), preview(b, code)]);
    const results = await Promise.allSettled([confirm(a, orders[0].id), confirm(b, orders[1].id)]);
    const wins = results.filter((r) => r.status === "fulfilled");
    assert.equal(wins.length, 1);
    const loss = results.find((r) => r.status === "rejected");
    assert.match(String(loss?.reason), /ineligible/);
    assert.deepEqual(await status(root, id), [["held", 400]]);
    const [used] = await root`select campaigns.exposure(${id}) as totals`;
    assert.deepEqual(used?.totals, { count: 1, budget: 400, perAccount: 1 });
    assert.equal(budget - used?.totals.budget, count === 1 ? 600 : 0);
    const winner = results[0].status === "fulfilled" ? a : b;
    const ref = (await winner.read()).inFlight?.order;
    assert(ref);
    winner.rail.event(ref, "declined", winner.clock());
    assert.equal(await winner.service.poll(winner.scope, ref), "declined");
    assert.deepEqual(await status(root, id), [["released", 400]]);
  }
}

async function race(root: postgres.Sql, a: Lab, b: Lab) {
  const id = await campaign(root, "LAST4", { benefit: discount, count: 1, budget: 1000 });
  const bonus = await campaign(root, "BONUS", { budget: 500 });
  const solo = await campaign(root, "SOLO", { combine: false });
  const nomix = await campaign(root, "NOMIX", { combine: false, benefit: discount });
  const poor = await campaign(root, "POOR", { benefit: { ...discount, cents: 1000 }, budget: 400 });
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
  for (const untouched of [id, bonus, solo, nomix, poor])
    assert.deepEqual(await status(root, untouched), []);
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
  const collide = await direct(first, "SOLO");
  await assert.rejects(
    first.service.customer(first.sid, { ...collide, operation: order }),
    /operation/,
  );
  assert.deepEqual(await status(root, solo), []);
  await assert.rejects(root`update campaigns.redemption set cents=cents+1 where id=${order}`, {
    code: "23514",
  });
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
  const former = await campaign(root, "FORMER", {
    distribution: "email",
    audience: { kind: "former" },
  });
  await b.submit({ kind: "optIn", enabled: true });
  const claim = (await b.submit({ kind: "return", order: next })).request;
  assert(claim);
  const { order, amount, sequence } = claim;
  await b.submit({ kind: "file", order, amount, sequence, consent: "request-return" });
  assert((await b.read()).termPaused);
  await assert.rejects(collect(b, "FORMER"), /ineligible/);
  assert.equal(await b.service.captureCampaign(b.scope, former), false);
  await b.submit({ kind: "withdraw", order, amount, consent: "close-request" });
  await assert.rejects(collect(b, "FORMER"), /ineligible/);
  assert.deepEqual(await status(root, former), []);
  const never = await campaign(root, "NEVER", { audience: { kind: "never" } });
  const end = anniversary(at, 1);
  await b.submit({ kind: "cancel", end });
  b.advance(end - at);
  assert.equal(await b.service.captureCampaign(b.scope, former), true);
  await collect(b, "FORMER");
  await assert.rejects(collect(b, "NEVER"), /ineligible/);
  assert.deepEqual(await status(root, never), []);
  await campaign(root, "RETURN4", { audience: { kind: "former" }, benefit: discount });
  assert.equal((await preview(b, "RETURN4")).total, 1600);
}

async function waits(root: postgres.Sql, l: Lab) {
  const id = await campaign(root, "ACTIVEPLAN", {
    distribution: "email",
    audience: { kind: "plans", plans: ["Plus"] },
  });
  await l.pay(plus);
  await l.submit({ kind: "optIn", enabled: true });
  const end = anniversary(l.clock(), 1);
  l.advance(end - l.clock() - 1);
  const request = await direct(l, "ACTIVEPLAN");
  // The initial read sees a valid term. Resume the blocked transaction at its boundary.
  const cross = <T>(start: () => Promise<T>) =>
    whileBlocked(
      root,
      (tx) => tx`select campaigns.lock(${id})`,
      start,
      async () => l.advance(1),
    );
  await assert.rejects(
    cross(() => l.service.customer(l.sid, request)),
    /ineligible/,
  );
  l.advance(-1);
  assert.equal(await cross(() => l.service.captureCampaign(l.scope, id)), false);
  assert.deepEqual(await status(root, id), []);
  const [refusal] =
    await root`select refused from checkout.refusals where scope=${l.scope} and operation=${request.operation}`;
  assert.equal(Number(refusal?.refused), end);
  const former = await campaign(root, "WAITFORMER", { audience: { kind: "former" } });
  await assert.rejects(collect(l, "WAITFORMER"), /ineligible/);
  assert.deepEqual(await status(root, former), []);
  const free = await campaign(root, "ONFREE", { audience: { kind: "plans", plans: ["Free"] } });
  const posted = await campaign(root, "POSTWAIT");
  const action = await direct(l, "POSTWAIT");
  await whileBlocked(
    root,
    (tx) => tx`select campaigns.lock(${posted})`,
    () => l.service.customer(l.sid, action),
    async () => l.advance(500),
  );
  const [receipt] = await root`select body->>'effective' as effective from checkout.settings
    where scope=${l.scope} and operation=${action.operation}`;
  assert.equal(Number(receipt?.effective), l.clock());
  const directRequest = await direct(l, "ONFREE");
  // Let the real session expire while waiting on the last-slot lock.
  await root`update identity.session set "expiresAt"=clock_timestamp()+interval '1.4 seconds' where id=${l.sid}`;
  await assert.rejects(
    whileBlocked(
      root,
      (tx) => tx`select campaigns.lock(${free})`,
      () => l.service.customer(l.sid, directRequest),
      (tx) =>
        tx`select pg_sleep(greatest(0,extract(epoch from ("expiresAt"-clock_timestamp())))+0.01) from identity.session where id=${l.sid}`,
    ),
    /session/,
  );
  assert.deepEqual(await status(root, free), []);
}

const proof = () => join(environment().socket, "campaign-proof");
async function keepPending(root: postgres.Sql, l: Lab) {
  await campaign(root, "RESTORE3", { benefit: { ...credit, cents: 300, days: 7 } });
  await collect(l, "RESTORE3");
  const saved = await campaign(root, "RESTORE4", { benefit: discount });
  await campaign(root, "RESTORE5");
  // Cross a UTC period while waiting. The quote predates the hold, but
  // authorization, decision and reservation must agree on the later cutoff.
  const q = await preview(l, "RESTORE4", "RESTORE5");
  await whileBlocked(
    root,
    (tx) => tx`select campaigns.lock(${saved})`,
    () => confirm(l, q.id),
    async () => l.advance(200),
  );
  const [times] = await root`select o.authorized, r.created, s.body->>'effective' as effective
   from checkout.orders o join checkout.settings s on s.scope=o.scope and s.revision=o.sequence
   join campaigns.redemption r on r.scope=o.scope and r.id=o.id
   where o.scope=${l.scope} and o.id=${q.id} and r.campaign=${saved}`;
  assert(times);
  assert.deepEqual([times.authorized, times.created, times.effective].map(Number), [at, at, at]);
  l.rail.event(q.id, "paid", at - 1);
  await assert.rejects(l.service.poll(l.scope, q.id), /time/);
  l.rail.event(q.id, "unknown", l.clock());
  assert.equal(await l.service.poll(l.scope, q.id), "review");
  writeFileSync(proof(), JSON.stringify(l.rail.event(q.id, "paid", l.clock(), 2)), {
    flag: "wx",
    mode: 0o600,
  });
}
export async function restoredCampaign({ root, connect }: Pick<Setup, "root" | "connect">) {
  const record = outcome.parse(JSON.parse(readFileSync(proof(), "utf8")));
  const { scope, order } = record.intent;
  const a = connect("restoreoffers_account"),
    r = connect("restoreoffers_receipts");
  const rail = new Rail();
  const service = checkout(a, r, rail, fixturePrices, () => at + day);
  const states = async () =>
    (await root`select state from campaigns.redemption where scope=${scope} and id=${order}`).map(
      (x) => x.state,
    );
  try {
    assert.deepEqual(await states(), ["held", "held"]);
    const standalone =
      await root`select r.state, j.body::jsonb->'input' as grant from campaigns.redemption r
      join metering.journal j on j.scope=r.scope and j.body::jsonb->>'id'='promo-'||r.id
      where r.scope=${scope} and r.id<>${order}`;
    assert.equal(standalone.length, 1);
    assert.equal(standalone[0]?.state, "paid");
    assert.equal(standalone[0]?.grant.amountUSD, "3.000000");
    assert.equal(standalone[0]?.grant.validDays, 7);
    rail.records.set(order, record);
    for (let i = 0; i < 2; i++) assert.equal(await service.poll(scope, order), "paid");
    assert.deepEqual(await states(), ["paid", "paid"]);
    assert.equal(
      (
        await root`select from metering.journal where scope=${scope} and body::jsonb#>>'{input,lot}'=${`promo-${order}`}`
      ).length,
      1,
    );
    const [restored] = await root`select captured,quote->>'principal' as principal,
      (select body->'contract' from checkout.settings where scope=${scope} order by revision desc limit 1) as contract
       from checkout.orders where scope=${scope} and id=${order}`;
    assert.equal(Number(restored?.captured), at);
    assert.equal(Number(restored?.principal), 1600);
    assert.equal(restored?.contract.order, order);
    assert.equal(restored?.contract.term, `paid-${order}`);
    assert.deepEqual(restored?.contract.item, plus);
    const terms = await root`select body::jsonb#>>'{input,plan}' as plan from metering.journal
      where scope=${scope} and body::jsonb->>'id'=${`paid-${order}`} and body::jsonb#>>'{input,type}'='term'`;
    assert.equal(terms.length, 1);
    assert.equal(terms[0]?.plan, "Plus");
    assert.equal(restored?.contract.value, 1600);
    assert.equal(restored?.contract.discount.cents, 400);
    const [lot] =
      await root`select body::jsonb->>'at' as issued,body::jsonb->'input' as grant from metering.journal
      where scope=${scope} and body::jsonb->>'id'=${`promo-${order}`}`;
    assert.equal(lot?.grant.amountUSD, "5.000000");
    assert.equal(lot?.grant.validDays, 30);
    assert.equal(Number(lot?.issued) + lot?.grant.validDays * day, at + 31 * day);
    assert.equal((await root`select from checkout.orders where scope=${scope}`).length, 1);
    assert.equal(rail.sent.size, 0);
  } finally {
    await Promise.all([a.end(), r.end()]);
  }
}

async function expiry(root: postgres.Sql, l: Lab) {
  const range = { starts: at, ends: close - day, perAccount: null };
  const short = await campaign(root, "WEEK7", { ...range, benefit: { ...credit, days: 7 } });
  const normal = await campaign(root, "MONTH30", range);
  const original = (await l.usage.inspect(l.scope)).term;
  await assert.rejects(collect(l, "WEEK7"), /ineligible/);
  l.advance(1);
  for (const code of ["WEEK7", "MONTH30"]) await collect(l, code);
  l.advance(range.ends - at - 1);
  const request = await direct(l, "WEEK7");
  l.advance(1);
  await assert.rejects(l.service.customer(l.sid, request), /ineligible/);
  assert.deepEqual(await status(root, short), [["paid", 500]]);
  assert.equal((await l.preview(plus)).total, 2000);
  await revise(root, short, "closed");
  await revise(root, normal, "closed");
  const book = await l.usage.inspect(l.scope);
  const valid = (t: number) => ordered(book, t).map((r) => r.expires);
  assert.deepEqual(valid(close - 1), [close, Date.UTC(2027, 0, 24)]);
  assert.deepEqual(valid(close), [Date.UTC(2027, 0, 24)]);
  assert.deepEqual(valid(at + 30 * day), []);
  assert.deepEqual(book.term, original);
  assert.equal((await l.read()).campaigns?.nextExpiry, close);
  await assert.rejects(collect(l, "WEEK7"), /ineligible/);
}

async function eligibility(root: postgres.Sql, l: Lab) {
  const id = await campaign(root, "ONHOLD", { audience: { kind: "never" }, distribution: "email" });
  const listed = async () => (await l.read()).campaigns?.offers.some((x) => x.id === id);
  const capture = () => l.service.captureCampaign(l.scope, id);
  await l.submit({ kind: "optIn", enabled: true });
  assert.equal(await listed(), true);
  const order = await l.order(plus);
  assert.equal(await listed(), false);
  assert.equal(await capture(), false);
  l.rail.event(order.id, "unknown", l.clock());
  assert.equal(await l.service.poll(l.scope, order.id), "review");
  assert.equal(await listed(), false);
  assert.equal(await capture(), false);
  l.rail.event(order.id, "declined", l.clock(), 2);
  assert.equal(await l.service.poll(l.scope, order.id), "declined");
  assert.equal(await listed(), true);
  for (let i = 0; i < 30; i++)
    await assert.rejects(l.submit({ kind: "checkGrant", code: "UNKNOWN" }), /ineligible/);
  await assert.rejects(l.submit({ kind: "checkGrant", code: "ONHOLD" }), /ineligible/);
  await assert.rejects(preview(l, "ONHOLD"), /ineligible/);
  assert.equal(
    (await root`select from checkout.refusals where scope=${l.scope} and reason='ineligible'`)
      .length,
    30,
  );
  assert.equal((await l.preview(plus)).principal, 2000);
  l.advance(60_000);
  assert.equal((await l.submit({ kind: "checkGrant", code: "ONHOLD" })).grantPreview?.id, id);
  await root`update identity.member set active=false where scope=${l.scope}`;
  assert.equal(await capture(), false);
  assert.equal((await root`select from campaigns.capture where campaign=${id}`).length, 0);
}

async function merchantBoundary(setup: Setup) {
  const now = Date.UTC(2027, 0, 31, 9);
  const local = await fixture(setup, "localoffers", undefined, now);
  const routed = await fixture(setup, "routedoffers", "saved", now);
  try {
    const audience = { kind: "named" as const, accounts: [local.scope, routed.scope] };
    const cut = await campaign(setup.root, "CUTMONTH", { audience, benefit: discount });
    const bonus = await campaign(setup.root, "ADDUSAGE", { audience, benefit: credit });
    const before = await routed.read();
    assert.equal(before.campaigns, undefined);

    // The unbound checkout supplies valid quotes to the same-scope adapter.
    // An attached grant leaves the price unchanged but is still a promise.
    const adapter = local.merchant.adapter();
    const ordinary = await local.preview(plus);
    const product = adapter.product(ordinary);
    assert.equal(product, "pdt_Plus_month");
    assert.equal(ordinary.total, 2000);
    for (const { codes, benefits, total } of [
      { codes: ["CUTMONTH"], benefits: [[cut, 400]], total: 1600 },
      { codes: ["ADDUSAGE"], benefits: [[bonus, 500]], total: 2000 },
      {
        codes: ["CUTMONTH", "ADDUSAGE"],
        benefits: [
          [cut, 400],
          [bonus, 500],
        ],
        total: 1600,
      },
    ]) {
      const quote = await preview(local, ...codes);
      assert.equal(quote.total, total);
      assert.deepEqual(
        quote.benefits?.map((b) => [b.id, b.cents]),
        benefits,
      );
      assert.throws(() => adapter.product(quote), /merchant/);
      const purchase = {
        quote,
        product,
        customer: adapter.customer,
        method: adapter.method(0),
        payment: crypto.randomUUID(),
        authorized: now,
        links: {},
      };
      await assert.rejects(adapter.prepare(purchase), /merchant/);
      await assert.rejects(adapter.start(purchase), /merchant/);

      const attempt = routed.action({ kind: "preview", item: plus, codes }, before.revision);
      for (let i = 0; i < 2; i++)
        await assert.rejects(routed.service.customer(routed.sid, attempt), /ineligible/);
    }
    assert.equal(adapter.product(await local.preview(plus)), product);
    for (const l of [local, routed]) {
      assert.equal(l.merchant.calls.length, 0);
      assert.equal(l.merchant.creates, 0);
      assert.equal(l.rail.sent.size, 0);
      assert.deepEqual((await l.read()).history, []);
      const book = await l.usage.inspect(l.scope);
      assert.equal(book.term?.plan, "Free");
      assert.equal(book.lots.size, 0);
    }

    // Only a fresh, explicitly confirmed purchase can proceed at list price.
    const q = await routed.preview(plus);
    assert.equal(q.benefits, undefined);
    assert.equal(q.total, 2000);
    assert.equal(routed.merchant.calls.length, 0);
    const consent = routed.action({ kind: "confirm", order: q.id, consent: "pay-usd" }, q.revision);
    for (let i = 0; i < 2; i++) await routed.service.customer(routed.sid, consent);
    assert.equal(routed.merchant.result.total_amount, 2000);
    for (let i = 0; i < 2; i++)
      assert.equal(await routed.service.routed?.ingest(routed.merchant.event(), now), "paid");
    assert.equal(routed.merchant.creates, 1);
    const { history } = await routed.read();
    assert.equal(history.length, 1);
    assert.equal(history[0]?.order, q.id);
    assert.equal(history[0]?.total, 2000);
    assert.equal(history[0]?.status, "paid");
    const book = await routed.usage.inspect(routed.scope);
    assert.equal(book.term?.plan, "Plus");
    assert.equal(book.lots.size, 0);
    assert.deepEqual(await status(setup.root, cut), []);
    assert.deepEqual(await status(setup.root, bonus), []);
  } finally {
    await Promise.all([local.close(), routed.close()]);
  }
}

export async function campaignSuite(setup: Setup) {
  const { root } = setup;
  spendOrder();
  await campaignFollowup(setup);
  await merchantBoundary(setup);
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
  // Store the canonical API output. The raw defaults and unnormalized IDs are not durable terms.
  const raw = {
    ...base,
    benefit: { kind: "grant", cents: 500 },
    audience: { kind: "named", accounts: ["AAAAAAAA-ABCD-4ABC-8ABC-AAAAAAAAAAAA"] },
  };
  const parsed = terms.parse(raw);
  for (const noncanonical of [
    { ...raw, audience: parsed.audience },
    { ...raw, benefit: parsed.benefit },
  ]) {
    const [row] =
      await root`select campaigns.valid_offer(${JSON.stringify(noncanonical)}::text::jsonb) as valid`;
    assert.equal(row?.valid, false);
  }
  const [canonical] =
    await root`select campaigns.valid_offer(${JSON.stringify(parsed)}::text::jsonb) as valid`;
  assert.equal(canonical?.valid, true);
  const result = parsed.benefit;
  assert(result.kind === "grant" && result.days === 30);
  assert.equal(
    estimate(terms.parse({ ...base, benefit: { ...discount, cents: 1000 } }))?.contribution,
    -50,
  );
  assert.equal(
    estimate(terms.parse({ ...base, benefit: { ...discount, cents: 950 } }))?.contribution,
    0,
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
    await oneLimit(root, c, d);
    await late(root, c, d);
  } finally {
    await Promise.all([a.close(), b.close(), c.close(), d.close()]);
  }
  const grants = await fixture(setup, "expiryoffers", undefined, at - 1);
  try {
    await expiry(root, grants);
  } finally {
    await grants.close();
  }
  const left = await make("offersleft"),
    right = await make("offersright");
  try {
    await cohorts(root, left, right);
  } finally {
    await Promise.all([left.close(), right.close()]);
  }
  const uncertain = await make("historyoffers");
  try {
    await eligibility(root, uncertain);
  } finally {
    await uncertain.close();
  }
  const suspended = await make("boundaryoffers"),
    restore = await fixture(setup, "restoreoffers", undefined, at - 200);
  try {
    await waits(root, suspended);
    await keepPending(root, restore);
  } finally {
    await Promise.all([suspended.close(), restore.close()]);
  }
  console.log("Campaign holds, replay, eligibility, consent, grants and expiry passed");
}
