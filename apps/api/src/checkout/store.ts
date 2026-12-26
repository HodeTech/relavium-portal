import {
  type Billing,
  billing,
  type CheckoutAction,
  countries,
  currency,
  historyLine,
  quote,
  status,
} from "@portal/contracts/checkout";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import type postgres from "postgres";
import { z } from "zod";
import type { DB } from "../access/common.ts";
import { current, requireThat, time } from "../ledger/model.ts";
import { instant, readBook } from "../ledger/store.ts";
import { anniversary } from "../ledger/windows.ts";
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

const owner = z.strictObject({
  language: z.enum(["tr", "en"]),
  currency,
  chosen: z.boolean(),
  revision: z.int().positive(),
  verify: z.boolean(),
});
const order = z.object({
  sequence: z.int(),
  quote,
  payment: z.uuid(),
  state: status,
  authorized: z.coerce.number().int().positive(),
  observed: z.coerce.number().int().positive().nullable(),
  captured: z.coerce.number().int().positive().nullable(),
  serial: z.int(),
  disputed: z.boolean(),
  deferred: z.boolean(),
});
export type Order = z.infer<typeof order>;
export type Context = {
  db: DB;
  scope: string;
  actor: string;
  member: z.infer<typeof owner>;
  now: number;
  history: Awaited<ReturnType<typeof readBook>>;
  s: Settings;
  prices: Schedule;
  merchant: Merchant | undefined;
};
export async function save(ctx: Context, c?: CheckoutAction) {
  const { db, scope, s, now, actor } = ctx;
  const t = current(ctx.history.book);
  if (t.plan !== "Free") s.paidTerm = { id: t.id, end: anniversary(t.anchor, t.months) + t.paused };
  s.revision++;
  s.effective = now;
  settings.parse(s);
  await db.execute(sql`insert into checkout.settings(scope,revision,body,actor,operation,intent)
 values(${scope},${s.revision},${JSON.stringify(s)}::jsonb,${c ? "owner" : actor},${c?.operation ?? null},${c ? JSON.stringify(c) : null}::jsonb)`);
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
    mode: "maintain" | "compare" = "maintain",
  ) {
    scope = z.uuid().toLowerCase().parse(scope);
    return pools[action].transaction(async (db) => {
      await db.execute(sql`set local lock_timeout='2s'`);
      await db.execute(sql`set local statement_timeout='3s'`);
      const [auth] = await db.execute(
        sql`select session_user as actor,metering.authorize(${scope},null,${action}) as allowed`,
      );
      requireThat(auth?.allowed, "owner");
      const [row] = await db.execute(sql`select checkout.owner(${scope},${sid}) as member,
   (select body from checkout.settings where scope=${scope} order by revision desc limit 1) as body`);
      requireThat(row?.member, "session");
      const member = owner.parse(row.member);
      const history = await readBook(db, scope);
      const now = fixture ? time.parse(fixture()) : await instant(db);
      const s = row?.body ? settings.parse(row.body) : initial(now);
      const { book } = history;
      requireThat(book.individual && now >= book.at && now >= s.effective, "clock");
      const ctx = {
        db,
        scope,
        member,
        now,
        s,
        actor: String(auth.actor),
        history,
        prices: prices(),
        merchant,
      };
      await binding(ctx, merchant);
      if (mode === "compare") return work(ctx);
      const refunded = new Set<string>();
      for (const e of history.prior.values())
        if (
          e.input.type === "purchase" &&
          e.input.source === "automatic" &&
          book.lots.get(e.input.lot)?.refunded
        )
          refunded.add(e.input.lot);
      const refunds = refunded.size;
      const { ended } = lifecycle(book, s, now);
      const retire = ended && current(book).plan === "Free" && s.paidTerm !== null;
      if (refunds > s.refunds || (s.recharge && ended) || retire) {
        if (retire) s.paidTerm = null;
        s.recharge = null;
        s.approvedTax = null;
        s.armed = false;
        s.preview = null;
        s.refunds = refunds;
        await save(ctx);
      }
      return work(ctx);
    });
  };
}
export async function find({ db, scope }: Context, id: string) {
  const [row] = await db.execute(
    sql`select * from checkout.orders where scope=${scope} and id=${id}`,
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
    refunded: !!ctx.history.book.lots.get(`paid-${id}`)?.refunded,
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
    await db.execute(sql`select coalesce(sum((quote->>'total')::int),0)::float8 as amount from checkout.orders
 where scope=${scope} and state='paid' and captured>=${period} and captured<${reset} and quote#>>'{item,kind}'='automatic'`);
  const [pendingRow] = await db.execute(
    sql`select * from checkout.orders where scope=${scope} and state in ('pending','review')`,
  );
  const [dispute] = await db.execute(
    sql`select 1 from checkout.orders where scope=${scope} and disputed limit 1`,
  );
  const inFlight = pendingRow ? line(ctx, order.parse(pendingRow)) : null;
  const committed = z.int().nonnegative().parse(row?.amount);
  const pending = inFlight?.item.kind === "automatic" ? inFlight.total : 0;
  const remaining = s.recharge ? Math.max(0, s.recharge.cap - committed - pending) : null;
  const { renewal, retryUntil, ended } = lifecycle(book, s, now);
  function reason(): Billing["reason"] {
    if (!s.recharge) return "disabled";
    if (retryUntil) return "retry";
    if (book.paused || ctx.member.verify || ended || dispute) return "paused";
    if (inFlight) return "pending";
    if (s.approvedTax !== ctx.prices.taxBps) return "tax";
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
export async function view(
  ctx: Context,
  opts: Pick<Billing, "preview" | "document" | "receipt"> = {},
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
    sql`select * from checkout.orders where scope=${scope} and sequence<${before ?? 2147483647} order by sequence desc limit 9`,
  );
  const records = rows.map((x) => order.parse(x));
  const { dispute, ...limits } = await exposure(ctx);
  const code = !member.chosen && s.profile ? countries[s.profile.country] : member.currency;
  const { revision, effective, methods, primary, backup, profile, recharge } = s;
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
  return billing.parse({
    ...(hosted ? { hosted } : {}),
    ...(continuation ? { continuation } : {}),
    version: "checkout-1",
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
  await save(ctx, c);
  await db.execute(
    sql`insert into checkout.orders(scope,id,sequence,payment,authorized,quote) values(${scope},${q.id},${s.revision},${payment},${ctx.now},${JSON.stringify(q)}::jsonb)`,
  );
  if (ctx.merchant) await pin(ctx, ctx.merchant, q);
  return q.id;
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
    s.revision === q.revision + (q.item.kind === "automatic" ? 0 : 1) &&
    s.primary === q.method &&
    q.expires > now &&
    current(book).id === q.term &&
    q.taxBps === ctx.prices.taxBps &&
    (q.item.kind !== "automatic" ||
      (!!s.recharge && !above(book, s) && !lifecycle(book, s, now).retryUntil))
  );
}
