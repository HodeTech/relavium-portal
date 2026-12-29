import { createHash } from "node:crypto";
import {
  type Billing,
  billing,
  type CheckoutAction,
  countries,
  currency,
  historyLine,
  type PlanCatalog,
  quote,
  status,
} from "@portal/contracts/checkout";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import type postgres from "postgres";
import { z } from "zod";
import type { DB } from "../access/common.ts";
import { current, day, requireThat, time } from "../ledger/model.ts";
import { instant, readBook } from "../ledger/store.ts";
import { anniversary } from "../ledger/windows.ts";
import { campaignReady, listed } from "./campaigns.ts";
import { lockCatalog, readCatalog } from "./catalog.ts";
import { binding, type Merchant, pin } from "./merchant.ts";
import {
  above,
  charge,
  initial,
  lifecycle,
  type Schedule,
  type Settings,
  settings,
} from "./policy.ts";

import { filing, offer } from "./refunds.ts";
import { expire, renewalMatches } from "./subscriptions.ts";

const owner = z.strictObject({
  language: z.enum(["tr", "en"]),
  currency,
  chosen: z.boolean(),
  active: z.boolean(),
  principal: z.string().min(1),
  epoch: z.int().nonnegative(),
  revision: z.int().positive(),
  verify: z.boolean(),
});
export const order = z
  .object({
    sequence: z.int(),
    quote,
    payment: z.uuid(),
    state: status,
    authorized: z.coerce.number().int().positive(),
    observed: z.coerce.number().int().positive().nullable(),
    captured: z.coerce.number().int().positive().nullable(),
    serial: z.int(),
    capture_serial: z.int().positive().nullable(),
    disputed: z.boolean(),
    contested: z.boolean().optional(),
    deferred: z.boolean(),
    claimed: z.boolean(),
    member_revision: z.int().positive().nullable(),
  })
  .transform((r) => ({ ...r, disputed: r.disputed || !!r.contested }));
export type Order = z.infer<typeof order>;
export type Context = {
  db: DB;
  pool: "term" | "purchase";
  clock?: () => number;
  recheckSession: () => Promise<void>;
  scope: string;
  actor: string;
  member: z.infer<typeof owner>;
  now: number;
  history: Awaited<ReturnType<typeof readBook>>;
  s: Settings;
  readonly lockedRevision: number;
  catalog: PlanCatalog;
  catalogUntil: number | null;
  catalogAsOf: number;
  prices: Schedule;
  readPrices: () => Schedule;
  merchant: Merchant | undefined;
};
export function auditIntent(c: CheckoutAction) {
  return JSON.stringify({
    kind: c.command.kind,
    digest: createHash("sha256").update(JSON.stringify(c)).digest("hex"),
  });
}
export async function save(ctx: Context, c?: CheckoutAction) {
  const { db, scope, s, now, actor } = ctx;
  const t = current(ctx.history.book);
  if (t.plan !== "Free") s.paidTerm = { id: t.id, end: anniversary(t.anchor, t.months) + t.paused };
  s.revision++;
  s.effective = now;
  settings.parse(s);
  await db.execute(sql`insert into checkout.settings(scope,revision,body,actor,operation,intent)
 values(${scope},${s.revision},${JSON.stringify(s)}::jsonb,${c ? ctx.member.principal : actor},${c?.operation ?? null},${c ? auditIntent(c) : null}::jsonb)`);
}
function rebuildTerm({ history: { book }, s, now }: Context) {
  // Rebuild from journal replay, including renewals and time restored by F14.
  if (book.lastPaid && !book.paused) {
    const t = book.lastPaid;
    const end = anniversary(t.anchor, t.months) + t.paused;
    if (
      s.paidTerm ||
      end > s.effective ||
      (s.cancelled !== t.id && now < end + 3 * day) ||
      current(book).plan !== "Free"
    )
      s.paidTerm = { id: t.id, end };
  }
}
function refundedRecharges(history: Context["history"]) {
  const { book } = history;
  const refunded = new Set<string>();
  for (const e of history.prior.values())
    if (
      e.input.type === "purchase" &&
      e.input.source === "automatic" &&
      book.lots.get(e.input.lot)?.refunded
    )
      refunded.add(e.input.lot);
  return refunded.size;
}

function retireConsent(ctx: Context, reset: boolean) {
  const { s } = ctx;
  const expiredMandate = s.mandate && (reset || s.mandate.tax !== ctx.prices.taxBps);
  if (expiredMandate) s.mandate = null;
  const invalidate =
    s.contract && s.contract.tax !== null && (reset || s.contract.tax !== ctx.prices.taxBps);
  if (invalidate && s.contract) s.contract.tax = null;
  return !!(expiredMandate || invalidate);
}

async function maintain(ctx: Context) {
  const { s, now, member, history } = ctx;
  const { book } = history;
  rebuildTerm(ctx);
  const refunds = refundedRecharges(history);
  const { ended } = lifecycle(book, s, now);
  const expired = ended && current(book).plan === "Free" && s.paidTerm !== null;
  const [unresolved] =
    expired && s.contract
      ? await ctx.db.execute(sql`select 1 from checkout.orders
    where scope=${ctx.scope} and state in ('pending','review') and quote#>>'{cycle,source}'=${s.contract.order}`)
      : [];
  const retire = expired && !unresolved;
  if (retire) s.paidTerm = null;
  const reset = s.epoch !== member.epoch;
  const taxChanged = !!s.recharge && s.approvedTax !== null && s.approvedTax !== ctx.prices.taxBps;
  const revoked = retireConsent(ctx, reset);
  const disable = reset || refunds > s.refunds || (s.recharge && ended && !unresolved);
  if (!retire && !disable && !taxChanged && !revoked) return;
  if (retire) s.contract = null;
  if (reset) {
    if (s.contract) delete s.contract.proposal;
    s.epoch = member.epoch;
    s.backup = null;
  }
  if (disable) {
    s.recharge = null;
    s.reapprove = false;
    s.reservedCrossing = null;
    s.armed = false;
  }
  if (disable || taxChanged) s.approvedTax = null;
  s.preview = null;
  s.refunds = refunds;
  await save(ctx);
}
export function transactions(
  account: postgres.Sql,
  receipts: postgres.Sql,
  prices: () => Schedule,
  fixture?: () => number,
  merchant?: Merchant,
) {
  const pools = { term: drizzle(account), purchase: drizzle(receipts) };
  return async function locked<T>(
    scope: string,
    action: keyof typeof pools,
    sid: string | null,
    work: (ctx: Context) => Promise<T>,
    mode: "maintain" | "compare" | "inbox" | "refund" | "capture" | "reconcile" = "maintain",
  ) {
    scope = z.uuid().toLowerCase().parse(scope);
    return await pools[action].transaction(async (db) => {
      await db.execute(sql`set local lock_timeout='2s'`);
      await db.execute(sql`set local statement_timeout='3s'`);
      await lockCatalog(db);
      const [auth] = await db.execute(
        sql`select ${campaignReady} as ready, session_user as actor,metering.authorize(${scope},null,${action}) as allowed`,
      );
      if (!merchant && !auth?.ready) throw new Error("Incomplete campaign schema");
      const internal =
        (mode === "inbox" || mode === "refund" || mode === "capture" || mode === "reconcile") &&
        sid === null &&
        action === "term";
      requireThat(auth && (auth.allowed || internal), "owner");
      const [context] = await db.execute(
        sql`select checkout.member_context(${scope},${sid},${internal}) as member`,
      );
      requireThat(context?.member, "session");
      const member = owner.parse(context.member);
      // The inactive inbox first obtains its member lock in member_context.
      // Take a fresh READ COMMITTED snapshot after any wait for that lock.
      const [row] = await db.execute(
        sql`select body from checkout.settings where scope=${scope} order by revision desc limit 1`,
      );
      const history = await readBook(db, scope);
      const now = fixture ? time.parse(fixture()) : await instant(db);
      const { catalog, next: catalogUntil } = await readCatalog(db, now);
      const s = row?.body ? settings.parse(row.body) : initial(now);
      const { book } = history;
      requireThat(book.individual && now >= book.at && now >= s.effective, "clock");
      const ctx = {
        db,
        pool: action,
        async recheckSession() {
          if (sid === null) return;
          const [row] = await db.execute(
            sql`select checkout.owner(${scope},${sid}) is not null as valid`,
          );
          requireThat(row?.valid, "session");
        },
        ...(fixture ? { clock: fixture } : {}),
        scope,
        member,
        now,
        s,
        lockedRevision: s.revision,
        actor: String(auth.actor),
        history,
        catalog,
        catalogUntil,
        catalogAsOf: now,
        prices: prices(),
        readPrices: prices,
        merchant,
      };
      await binding(ctx, merchant);
      if (
        mode !== "maintain" &&
        (!member.active || !["refund", "capture", "reconcile"].includes(mode))
      )
        return work(ctx);
      if (action === "term") await expire(ctx);
      await maintain(ctx);
      // Expiry is safe only before the durable dispatch claim. A later
      // claimant sees the cancellation under this same membership lock.
      const [unclaimed] = await db.execute(sql`select * from checkout.orders where scope=${scope}
        and state='pending' and not claimed and not disputed and (quote->>'expires')::bigint<=${now}
        and not checkout.contested(scope,id)`);
      if (unclaimed) await cancelUnsent(ctx, order.parse(unclaimed));
      return work(ctx);
    });
  };
}
export async function closeOrder({ db, scope, now, merchant }: Context, id: string) {
  if (!merchant)
    await db.execute(
      sql`insert into checkout.closures(scope,id,observed) values(${scope},${id},${now})`,
    );
}
export async function cancelUnsent(ctx: Context, r: Order) {
  const { db, scope } = ctx;
  const id = r.quote.id;
  await db.execute(
    sql`update checkout.orders set state='cancelled' where scope=${scope} and id=${id}`,
  );
  await closeOrder(ctx, id);
  const { s } = ctx;
  if (s.mandate?.order === id) {
    s.mandate = null;
    await save(ctx);
  }
  if (r.quote.item.kind !== "automatic") return;
  if (s.recharge && s.reservedCrossing === id) {
    s.reservedCrossing = null;
    s.armed = true;
    s.reapprove = true;
    await save(ctx);
  }
  await db.execute(
    sql`insert into checkout.notices(scope,id,created_ms) values(${scope},${id},${ctx.now})`,
  );
}
export async function find({ db, scope }: Context, id: string) {
  const [row] = await db.execute(
    sql`select *,checkout.contested(scope,id) as contested from checkout.orders where scope=${scope} and id=${id}`,
  );
  requireThat(row, "order");
  return order.parse(row);
}
function line(ctx: Context, r: Order) {
  const { id, item, total, created } = r.quote;
  return historyLine.parse({
    order: id,
    item,
    total,
    created,
    status: r.disputed ? "review" : r.state,
    captured: r.captured,
    claim: offer(ctx, r),
    refunded:
      ctx.s.claims[id]?.state === "posted" ||
      (!ctx.s.claims[id] && !!ctx.history.book.lots.get(`paid-${id}`)?.refunded),
  });
}
export async function exposure(ctx: Context) {
  const {
    db,
    s,
    scope,
    now,
    history: { book },
  } = ctx;
  const date = new Date(now),
    year = date.getUTCFullYear(),
    month = date.getUTCMonth();
  const period = Date.UTC(year, month, 1),
    reset = Date.UTC(year, month + 1, 1);
  const [row] =
    await db.execute(sql`select coalesce(sum((quote->>'total')::int),0)::bigint as amount from checkout.orders
 where scope=${scope} and state='paid' and captured>=${period} and captured<${reset} and quote#>>'{item,kind}'='automatic'`);
  const [pendingRow, duplicate] = await db.execute(
    sql`select * from checkout.orders where scope=${scope} and state in ('pending','review')`,
  );
  requireThat(!duplicate, "pending");
  const [dispute] = await db.execute(
    sql`select 1 from checkout.orders where scope=${scope} and (disputed or checkout.contested(scope,id)) limit 1`,
  );
  const inFlight = pendingRow ? line(ctx, order.parse(pendingRow)) : null;
  const committed = z.coerce.number().int().nonnegative().parse(row?.amount);
  const pending = inFlight?.item.kind === "automatic" ? inFlight.total : 0;
  const remaining = s.recharge ? Math.max(0, s.recharge.cap - committed - pending) : null;
  const { renewal, retryUntil, ended } = lifecycle(book, s, now);
  function reason(): Billing["reason"] {
    if (!s.recharge) return "disabled";
    if (retryUntil) return "retry";
    if (
      filing(s) ||
      book.paused ||
      ctx.member.verify ||
      ended ||
      dispute ||
      Array.from(book.lots.values()).some((l) => l.claim && !l.refunded) ||
      !profileEligible(ctx)
    )
      return "paused";
    if (inFlight) return "pending";
    if (s.approvedTax !== ctx.prices.taxBps) return "tax";
    if (s.reapprove) return "reapprove";
    if (!s.primary) return "method";
    if (
      (remaining ?? 0) <
      charge({ kind: "automatic", cents: s.recharge.cents }, ctx.prices.taxBps).total
    )
      return "cap";
    return "allowed";
  }
  return {
    period,
    reset,
    committed,
    pending,
    remaining,
    reason: reason(),
    inFlight,
    renewal,
    retryUntil,
    dispute: !!dispute,
  };
}
export function profileEligible(ctx: Context) {
  return !!ctx.s.profile && (ctx.merchant?.accepts?.(ctx.s.profile) ?? true);
}
async function pendingReturn(ctx: Context) {
  const { s } = ctx;
  const ids = Object.keys(s.claims);
  const filed = ids.find((id) => s.claims[id]?.state === "filed");
  const current = s.contract?.order;
  const subscription = current && s.claims[current]?.state === "pending" ? current : undefined;
  const selected = filed ?? subscription ?? ids.find((id) => s.claims[id]?.state === "pending");
  if (selected) return offer(ctx, await find(ctx, selected));
}

function subscriptionView(ctx: Context) {
  const { s } = ctx;
  return s.contract && s.paidTerm
    ? {
        subscription: {
          item: s.contract.item,
          release: s.contract.release,
          ...(s.contract.proposal ? { proposal: s.contract.proposal } : {}),
          next: s.contract.next,
          end: s.paidTerm.end,
          cancelled: s.cancelled === s.contract.term,
          active:
            !!s.primary &&
            currentRenewal(ctx) &&
            s.contract.tax === ctx.prices.taxBps &&
            s.contract.epoch === s.epoch,
        },
      }
    : {};
}
function promotions(ctx: Context) {
  // Journal insertion order breaks ties between grants issued at the same instant.
  let last: NonNullable<Billing["campaigns"]>["last"];
  let nextExpiry: number | undefined;
  for (const lot of ctx.history.book.lots.values()) {
    if (
      lot.source === "promotion" &&
      lot.id.startsWith("promo-") &&
      lot.expires !== null &&
      lot.amount % 100000 === 0 &&
      z.uuid().safeParse(lot.id.slice(6)).success
    ) {
      const active =
        lot.issued <= ctx.now && ctx.now < lot.expires && lot.amount + lot.restored > lot.spent;
      if (active) nextExpiry = Math.min(nextExpiry ?? lot.expires, lot.expires);
      if (!last || lot.issued >= last.issued)
        last = { cents: lot.amount / 100000, issued: lot.issued, expires: lot.expires, active };
    }
  }
  return { last, nextExpiry };
}
export async function view(
  ctx: Context,
  opts: Pick<
    Billing,
    | "request"
    | "preview"
    | "document"
    | "receipt"
    | "grantPreview"
    | "checkedOffers"
    | "creditStatus"
  > = {},
  before?: number,
) {
  const {
    s,
    db,
    scope,
    member,
    prices: { rates },
  } = ctx;
  const rows = await db.execute(
    sql`select *,checkout.contested(scope,id) as contested from checkout.orders where scope=${scope} and sequence<${before ?? 2147483647} order by sequence desc limit 9`,
  );
  const records = rows.map((x) => order.parse(x));
  const { dispute, ...limits } = await exposure(ctx);
  const code = !member.chosen && s.profile ? countries[s.profile.country] : member.currency;
  const { revision, effective, methods, primary, backup, profile, recharge } = s;
  const [used] = ctx.merchant
    ? await db.execute(sql`select count(*)::int as n from checkout.methods where scope=${scope}`)
    : [];
  const hosted = ctx.merchant
    ? (
        await db.execute(
          sql`select method from checkout.methods where scope=${scope} and reference is null`,
        )
      )
        .map((r) => String(r.method))
        .filter((id) => methods.includes(id))
    : undefined;
  let continuation: string | undefined;
  if (ctx.merchant && !dispute && !member.verify && limits.inFlight?.status === "pending") {
    const [link] =
      await db.execute(sql`select l.reference,o.authorized from checkout.links l join checkout.orders o using(scope,id) where l.scope=${scope} and l.id=${limits.inFlight.order}
      and kind='session' and not exists(select from checkout.links where scope=l.scope and id=l.id and kind in ('payment','submitted'))
      and not exists(select from checkout.deliveries where scope=l.scope and id=l.id)`);
    if (link)
      continuation = ctx.merchant.continuation(
        String(link.reference),
        Number(link.authorized),
        ctx.now,
      );
  }
  const pendingCase = await pendingReturn(ctx);
  return billing.parse({
    ...(!ctx.merchant && ctx.pool === "term"
      ? { campaigns: { ...(await listed(ctx)), ...promotions(ctx) } }
      : {}),
    pendingCase,
    ...(hosted ? { hosted } : {}),
    ...(continuation ? { continuation } : {}),
    version: "checkout-1",
    catalog: ctx.catalog,
    catalogAsOf: ctx.catalogAsOf,
    catalogUntil: ctx.catalogUntil,
    canAddMethod:
      methods.length < 8 &&
      (ctx.merchant?.methodCapacity === undefined || Number(used?.n) < ctx.merchant.methodCapacity),
    profileEligible: profileEligible(ctx),
    armed: s.armed,
    termPaused: !!ctx.history.book.paused,
    lifecycle: !ctx.merchant,
    ...subscriptionView(ctx),
    sequence: ctx.history.book.seq,
    scope,
    revision,
    effective,
    profile,
    methods,
    primary,
    backup,
    recharge,
    currency: code,
    rate: rates[code],
    taxBps: ctx.prices.taxBps,
    rates,
    ...limits,
    ...opts,
    history: records.slice(0, 8).map((r) => line(ctx, r)),
    next: records.length > 8 ? records[7]?.sequence : null,
    dispute,
  });
}
export async function reserve(ctx: Context, q: Order["quote"], c?: CheckoutAction) {
  const { scope, db, s } = ctx;
  const payment = crypto.randomUUID();
  s.preview = null;
  if (q.cycle) s.mandate = { order: q.id, epoch: ctx.member.epoch, tax: q.taxBps };
  await save(ctx, c);
  await db.execute(
    sql`insert into checkout.orders(scope,id,sequence,payment,authorized,member_revision,quote) values(${scope},${q.id},${s.revision},${payment},${ctx.now},${ctx.member.revision},${JSON.stringify(q)}::jsonb)`,
  );
  if (ctx.merchant) await pin(ctx, ctx.merchant, q);
  return q.id;
}
// Publication is serialized, but a previously approved release can take effect
// while the transaction is waiting. Re-sample after the final asynchronous read.
export async function refreshQuoteTime(ctx: Context, q: Order["quote"]) {
  for (;;) {
    const now = ctx.clock ? time.parse(ctx.clock()) : await instant(ctx.db);
    requireThat(now >= ctx.now, "clock");
    ctx.now = now;
    if (q.item.kind !== "subscription" || ctx.catalogUntil === null || now < ctx.catalogUntil)
      return;
    const { catalog, next } = await readCatalog(ctx.db, now);
    ctx.catalog = catalog;
    ctx.catalogAsOf = now;
    ctx.catalogUntil = next;
  }
}
export function matchesRelease(ctx: Context, q: Order["quote"]) {
  if (q.item.kind !== "subscription") return true;
  const active = ctx.catalog[q.item.plan];
  return (
    (q.release?.number ?? 0) === active.number &&
    (ctx.catalogUntil === null || ctx.now < ctx.catalogUntil)
  );
}
export function currentRenewal(ctx: Context) {
  const c = ctx.s.contract;
  return !!c && (c.approvedEdition ?? 0) === ctx.catalog[(c.next ?? c.item).plan].number;
}
export function eligible(ctx: Context, r: Order) {
  const {
      s,
      now,
      history: { book },
    } = ctx,
    q = r.quote;
  return (
    !ctx.member.verify &&
    ctx.member.revision === r.member_revision &&
    profileEligible(ctx) &&
    s.revision ===
      q.revision + (q.item.kind === "automatic" || q.cycle?.kind === "renewal" ? 0 : 1) &&
    (q.cycle?.kind === "renewal" ? renewalMatches(ctx, q) : s.primary === q.method) &&
    matchesRelease(ctx, q) &&
    q.expires > now &&
    current(book).id === q.term &&
    q.taxBps === ctx.prices.taxBps &&
    (q.item.kind === "manual" || !filing(s)) &&
    (q.item.kind !== "automatic" ||
      (!!s.recharge &&
        !s.reapprove &&
        s.approvedTax === q.taxBps &&
        !Array.from(book.lots.values()).some((l) => l.claim && !l.refunded) &&
        !above(book, s) &&
        !lifecycle(book, s, now).retryUntil))
  );
}
