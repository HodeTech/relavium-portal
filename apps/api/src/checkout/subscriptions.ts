import {
  type CheckoutAction,
  charge,
  immediate,
  type Quote,
  quote,
  type Subscription,
  selectedRelease,
  transfer,
} from "@portal/contracts/checkout";
import { sql } from "drizzle-orm";
import { type Book, current, day, requireThat } from "../ledger/model.ts";
import { append } from "../ledger/store.ts";
import { anniversary, clock, monthStart, valid, windows } from "../ledger/windows.ts";
import { lifecycle, ready } from "./policy.ts";
import { type Context, currentRenewal, type Order } from "./store.ts";

// Preserve the exact share without exposing provider rates or amounts.
function share(remaining: number, limit: number) {
  const scaled = BigInt(remaining) * 100000000n;
  const usage = Number(scaled / BigInt(limit));
  if (scaled % BigInt(limit) === 0n) return { usage };
  let a = limit,
    b = remaining;
  while (b) [a, b] = [b, a % b];
  return { usage, fraction: { numerator: remaining / a, denominator: limit / a } };
}
export function remaining(book: Book, at: number, value: number, months: 1 | 12) {
  const term = current(book);
  requireThat(term.plan !== "Free" && valid(term, at));
  const t = clock(book, at, term) - term.paused;
  const month = monthStart(term, t);
  const start = anniversary(term.anchor, month),
    end = anniversary(term.anchor, month + 1);
  const w = windows(book, at).monthly;
  return {
    value,
    months,
    future: term.months - month - 1,
    seconds: (end - t) / 1000,
    duration: (end - start) / 1000,
    ...share(w.remaining, w.limit),
  };
}
function paid(ctx: Context) {
  const { contract } = ctx.s,
    t = current(ctx.history.book);
  requireThat(!ctx.merchant && t.id === contract?.term && valid(t, ctx.now), "term");
  return { contract, end: anniversary(t.anchor, t.months) + t.paused };
}
export function upgrade(ctx: Context, item: Subscription): Quote {
  const { contract: c, end } = paid(ctx);
  const {
    history: { book },
    s,
    prices: { taxBps },
    now,
  } = ctx;
  requireThat(
    ready(book, now, item, true) && s.profile && s.primary && immediate(c.item, item),
    "change",
  );
  const basis = remaining(book, now, c.value, c.item.months);
  const release = selectedRelease(ctx.catalog, item);
  const { credit, total, principal, adjustment, divisor } = transfer(
    basis,
    charge(item, 0, undefined, release).principal,
    taxBps,
  );
  requireThat(total > 0 && principal > 0, "price");
  return quote.parse({
    id: crypto.randomUUID(),
    scope: ctx.scope,
    revision: s.revision + 1,
    policy: "individual-1",
    cycle: {
      kind: "change",
      version: "lifecycle-1",
      source: c.order,
      prior: c.item,
      ...(c.release ? { priorRelease: c.release } : {}),
      ...(c.discount ? { priorDiscount: c.discount } : {}),
      end,
      basis,
      credit,
      adjustment,
      divisor,
    },
    ...(release ? { release } : {}),
    term: c.term,
    method: s.primary,
    item,
    profile: s.profile,
    created: now,
    expires: now + 300000,
    currency: "USD",
    principal,
    total,
    taxBps,
    rounding: 0,
  });
}
export function reprice(ctx: Context, q: Quote) {
  if (q.cycle?.kind !== "change") return;
  requireThat(q.item.kind === "subscription");
  const fresh = upgrade(ctx, q.item);
  // The activation date is indicative. Require new consent for a change to money or rights.
  requireThat(
    fresh.total === q.total &&
      fresh.principal === q.principal &&
      fresh.cycle?.kind === "change" &&
      fresh.cycle.source === q.cycle.source &&
      fresh.cycle.end === q.cycle.end &&
      fresh.cycle.credit === q.cycle.credit &&
      fresh.cycle.basis.value === q.cycle.basis.value &&
      fresh.cycle.basis.usage === q.cycle.basis.usage &&
      fresh.cycle.basis.fraction?.numerator === q.cycle.basis.fraction?.numerator &&
      fresh.cycle.basis.fraction?.denominator === q.cycle.basis.fraction?.denominator &&
      fresh.cycle.basis.future === q.cycle.basis.future,
    "stale",
  );
}
export function scheduleChange(
  ctx: Context,
  op: Extract<CheckoutAction["command"], { kind: "cancel" | "resume" | "schedule" }>,
) {
  const {
      s,
      history: { book },
      now,
    } = ctx,
    c = s.contract,
    t = book.paused?.term ?? current(book);
  if (c) delete c.proposal;
  if (op.kind === "cancel" && c && t.plan === "Free" && !book.paused) {
    requireThat(
      !ctx.merchant &&
        s.cancelled !== c.term &&
        c.term === s.paidTerm?.id &&
        op.end === s.paidTerm.end,
    );
    s.cancelled = c.term;
    s.mandate = null;
    s.recharge = null;
    s.armed = false;
    s.reservedCrossing = null;
    s.approvedTax = null;
    return;
  }
  requireThat(
    !ctx.merchant && c?.term === t.id && op.end === anniversary(t.anchor, t.months) + t.paused,
  );
  if (op.kind === "cancel") {
    requireThat(s.cancelled !== t.id && (book.paused || valid(t, now)));
    c.reminders = [];
    s.cancelled = t.id;
    s.mandate = null;
    return;
  }
  requireThat(!book.paused && valid(t, now) && s.profile && s.primary);
  if (op.kind === "resume") {
    requireThat(s.cancelled === t.id);
    s.cancelled = null;
  } else {
    requireThat(
      s.cancelled !== t.id && (op.item?.plan !== c.item.plan || op.item.months !== c.item.months),
    );
    c.next = op.item;
  }
  const target = c.next ?? c.item;
  const release = ctx.catalog[target.plan];
  requireThat(
    (op.edition ?? 0) === release.number &&
      op.total === charge(target, ctx.prices.taxBps, undefined, release).total,
    "stale",
  );
  c.approvedEdition = release.number;
  c.reminders = [];
  c.tax = ctx.prices.taxBps;
  c.epoch = ctx.member.epoch;
}
export function activated(ctx: Context, r: Order) {
  const q = r.quote;
  if (!q.cycle || q.item.kind !== "subscription") return;
  const { s } = ctx;
  if (q.cycle.kind === "change") requireThat(!protectedSource(ctx.s, q.cycle.source), "pending");
  const revoked = s.cancelled === s.contract?.term && !s.mandate;
  s.cancelled = revoked ? current(ctx.history.book).id : null;
  s.contract = {
    order: q.id,
    term: current(ctx.history.book).id,
    item: q.item,
    ...(q.release ? { release: q.release, approvedEdition: q.release.number } : {}),
    next: null,
    tax:
      s.mandate?.order === q.id &&
      s.mandate.epoch === ctx.member.epoch &&
      ctx.member.revision === r.member_revision &&
      ctx.prices.taxBps === q.taxBps &&
      JSON.stringify(s.profile) === JSON.stringify(q.profile)
        ? q.taxBps
        : null,
    epoch: ctx.member.epoch,
    // Only the first paid service period carries the actual acquisition discount.
    value:
      q.cycle.kind === "change" ? charge(q.item, 0, undefined, q.release).principal : q.principal,
    discount: q.benefits?.find((b) => b.kind === "discount"),
    eligible: q.cycle.kind !== "change",
    reminders: [],
  };
  s.mandate = null;
}
export async function expire(ctx: Context) {
  const { s, history, db, scope, now, actor } = ctx,
    t = current(history.book);
  if (
    ctx.merchant ||
    t.plan === "Free" ||
    valid(t, now) ||
    (s.contract && t.id !== s.contract.term)
  )
    return;
  // Only a checkout purchase can establish a legacy paid term here.
  if (!s.contract && !t.id.startsWith("paid-")) return;
  const id = `expired-${s.contract?.order ?? t.id.slice(5)}`;
  await append(
    db,
    scope,
    history,
    { actor },
    id,
    { type: "term", term: id, plan: "Free", months: 1, anchor: now, calendar: "utc-clamp-fixture" },
    now,
  );
}
export function mayRenew(ctx: Context) {
  const { s, member, merchant } = ctx,
    c = s.contract;
  return (
    !merchant &&
    c &&
    !member.verify &&
    member.active &&
    s.profile &&
    s.primary &&
    s.cancelled !== c.term &&
    !ctx.history.book.paused &&
    s.claims[c.order]?.state !== "filed" &&
    c.epoch === member.epoch &&
    currentRenewal(ctx) &&
    c.tax === ctx.prices.taxBps &&
    c.term === s.paidTerm?.id
  );
}
export function renewalMatches(ctx: Context, q: Quote) {
  const { s } = ctx;
  return (
    q.cycle?.kind === "renewal" &&
    mayRenew(ctx) &&
    q.cycle.source === s.contract?.order &&
    q.cycle.end === s.paidTerm?.end &&
    ctx.now < q.cycle.end + 3 * day &&
    (q.cycle.backup ? s.backup : s.primary) === q.method
  );
}
function protectedSource(s: Context["s"], order: string) {
  const state = s.claims[order]?.state;
  return state === "filed" || state === "pending";
}
export function canPost(ctx: Context, r: Order, at: number) {
  const q = r.quote,
    x = q.cycle,
    b = ctx.history.book;
  if (x?.kind === "renewal") {
    return (
      x.source === ctx.s.contract?.order &&
      x.end === ctx.s.paidTerm?.end &&
      at >= x.end &&
      at < x.end + 3 * day &&
      current(b).id === q.term &&
      ready(b, ctx.now, q.item)
    );
  }
  if (x?.kind === "change")
    return (
      x.source === ctx.s.contract?.order &&
      !protectedSource(ctx.s, x.source) &&
      at < x.end &&
      ((current(b).id === q.term && ready(b, ctx.now, q.item, true)) ||
        (current(b).id === `expired-${x.source}` && ready(b, ctx.now, q.item)))
    );
  return current(b).id === q.term && ready(b, ctx.now, q.item);
}
export async function renewal(ctx: Context) {
  const {
      db,
      s,
      scope,
      now,
      history: { book },
    } = ctx,
    c = s.contract,
    end = s.paidTerm?.end;
  if (!c || !end || !mayRenew(ctx) || !lifecycle(book, s, now).retryUntil) return;
  const item = c.next ?? c.item;
  if (!ready(book, now, item)) return;
  // Only cancelUnsent has no processor serial. Preserve the last actual attempt and its cooldown.
  const [row] = await db.execute(sql`select quote,state from checkout.orders where scope=${scope}
  and not (state='cancelled' and serial=0)
  and quote ? 'cycle' and quote#>>'{cycle,kind}'='renewal' and quote#>>'{cycle,source}'=${c.order}
  order by sequence desc limit 1`);
  let backup = false;
  if (row) {
    const prior = quote.parse(row.quote);
    if (row.state !== "declined" && row.state !== "cancelled") return;
    backup =
      row.state === "declined" &&
      prior.method === s.primary &&
      !!s.backup &&
      prior.cycle?.kind === "renewal" &&
      !prior.cycle.backup;
    if (!backup && now < prior.created + day) return;
  }
  return quote.parse({
    scope,
    id: crypto.randomUUID(),
    revision: s.revision + 1,
    policy: "individual-1",
    cycle: { kind: "renewal", version: "lifecycle-1", source: c.order, prior: c.item, end, backup },
    term: current(book).id,
    method: backup ? s.backup : s.primary,
    item,
    profile: s.profile,
    created: now,
    expires: now + 300000,
    currency: "USD",
    release: selectedRelease(ctx.catalog, item),
    ...charge(item, ctx.prices.taxBps, undefined, ctx.catalog[item.plan]),
  });
}

export function remind(ctx: Context, recheck = false) {
  const c = ctx.s.contract,
    end = ctx.s.paidTerm?.end;
  if (!c || !end || !mayRenew(ctx)) return;
  const left = end - ctx.now;
  const offset = (c.item.months === 12 ? [7, 30] : [3]).find(
    (n) => left <= n * day && left > (n - 1) * day,
  );
  if (!offset) return;
  const base = `${ctx.scope}/${c.order}/${end}/${offset}`;
  const prior = c.reminders.find((k) => k === base || k.startsWith(`${base}/`));
  if (!!prior !== recheck) return;
  const key = prior ?? `${base}/${ctx.s.revision + 1}`;
  if (!recheck) c.reminders.push(key);
  const item = c.next ?? c.item;
  return {
    key,
    recipient: ctx.scope,
    language: ctx.member.language,
    purpose: "renewal-reminder" as const,
    expires: end - (offset - 1) * day,
    renewal: {
      plan: item.plan,
      date: end,
      totalUSD: charge(item, ctx.prices.taxBps, undefined, ctx.catalog[item.plan]).total,
    },
    link: "https://portal.invalid/account#subscription",
  };
}
