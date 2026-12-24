import { quote } from "@portal/contracts/checkout";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { current, requireThat, time } from "../ledger/model.ts";
import { append } from "../ledger/store.ts";
import { anniversary } from "../ledger/windows.ts";
import { above, ready } from "./policy.ts";
import { type Context, type Order, save } from "./store.ts";

const intent = z.strictObject({
  environment: z.literal("private"),
  scope: z.uuid(),
  order: z.uuid(),
  payment: z.uuid(),
  purpose: quote.shape.item,
  currency: z.literal("USD"),
  total: z.int().positive(),
  method: z.uuid(),
});
export type Intent = z.infer<typeof intent>;
export function instruction(r: Order): Intent {
  const { scope, id: order, item: purpose, currency, total, method } = r.quote;
  return intent.parse({
    environment: "private",
    scope,
    order,
    payment: r.payment,
    purpose,
    currency,
    total,
    method,
  });
}
export const outcome = z
  .strictObject({
    intent,
    event: z.uuid(),
    serial: z.int().positive(),
    state: z.enum(["unknown", "paid", "declined", "cancelled"]),
    captured: time.nullable(),
  })
  .refine((x) => (x.state === "paid") === (x.captured !== null));
export type Outcome = z.infer<typeof outcome>;

async function post(ctx: Context, r: Order, captured: number) {
  const { scope, db, history, actor, now } = ctx;
  const { item, principal, id } = r.quote;
  const key = `paid-${id}`;
  const input =
    item.kind === "subscription"
      ? {
          type: "term",
          term: key,
          anchor: now,
          plan: item.plan,
          months: item.months,
          calendar: "utc-clamp-fixture",
        }
      : {
          type: "purchase",
          lot: key,
          origin: `payment-${r.payment}`,
          purpose: "prepaid",
          currency: "USD",
          amountUSD: `${Math.floor(principal / 100)}.${String(principal % 100).padStart(2, "0")}0000`,
          source: item.kind,
          issued: captured,
        };
  requireThat(await append(db, scope, history, actor, key, input, now));
}
export async function applyOutcome(ctx: Context, r: Order, raw: unknown) {
  const {
    scope,
    db,
    history: { book },
    now,
    s,
  } = ctx;
  const q = r.quote;
  const e = outcome.parse(raw);
  requireThat(JSON.stringify(e.intent) === JSON.stringify(instruction(r)), "match");
  requireThat(!e.captured || (e.captured >= r.authorized && e.captured <= now), "time");
  const body = JSON.stringify(e);
  const inserted = await db.execute(
    sql`insert into checkout.evidence(scope,event,id,body) values(${scope},${e.event},${q.id},${body}::jsonb) on conflict do nothing`,
  );
  let collision = false;
  if (!inserted.count) {
    const [same] = await db.execute(
      sql`select 1 from checkout.evidence where scope=${scope} and event=${e.event} and body=${body}::jsonb`,
    );
    collision = !same;
  }
  if (r.state !== "pending" && r.state !== "review") {
    if (
      collision ||
      r.disputed ||
      (e.state !== "unknown" && (r.state !== e.state || r.captured !== e.captured))
    ) {
      await db.execute(
        sql`update checkout.orders set disputed=true where scope=${scope} and id=${q.id}`,
      );
      return "review";
    }
    return r.state;
  }
  const blocked =
    e.state === "paid" &&
    q.item.kind === "subscription" &&
    (!ready(book, now, q.item) || current(book).id !== q.term);
  // A known capture fences every older or contradictory final, even while
  // an open reservation temporarily prevents posting the paid term.
  const serial = Math.max(r.serial, e.serial);
  const observed = r.observed ?? e.captured;
  const matches = observed === e.captured;
  const retry = r.deferred && matches && e.state === "paid";
  const stale = e.serial < r.serial || (e.serial === r.serial && !retry);
  const held = collision || !matches || stale || e.state === "unknown";
  const deferred = e.serial < r.serial ? r.deferred : blocked && !held;
  const result = held || blocked ? "review" : e.state;
  if (result === "paid" && e.captured !== null) {
    await post(ctx, r, e.captured);
    if (q.item.kind === "subscription") {
      const t = current(book);
      s.paidTerm = { id: t.id, end: anniversary(t.anchor, t.months) };
    }
    if (above(book, s)) s.armed = true;
  }
  await db.execute(sql`update checkout.orders set state=${result},serial=${serial},deferred=${deferred},observed=${observed},captured=${result === "paid" ? e.captured : null}
 where scope=${scope} and id=${q.id}`);
  if (result !== "review") {
    if (result === "paid" || q.item.kind === "automatic")
      await db.execute(sql`insert into checkout.notices(scope,id) values(${scope},${q.id})`);
    s.preview = null;
    await save(ctx);
  }
  return result;
}

export type Notice = {
  key: string;
  recipient: string;
  language: "en" | "tr";
  purpose: "receipt" | "recharge-paid" | "recharge-failed";
  link: string;
};
export async function deliver(ctx: Context, capture: (notice: Notice) => void) {
  const { db, scope, member } = ctx;
  const rows =
    await db.execute(sql`select n.id,o.state,o.quote#>>'{item,kind}' as kind from checkout.notices n join checkout.orders o using(scope,id)
 where n.scope=${scope} and not n.delivered and not o.disputed order by o.sequence limit 12`);
  for (const r of rows) {
    const id = z.uuid().parse(r.id);
    const paid = r.state === "paid";
    capture({
      key: `${scope}/${id}`,
      recipient: scope,
      language: member.language,
      purpose: r.kind === "automatic" ? (paid ? "recharge-paid" : "recharge-failed") : "receipt",
      link: paid
        ? `https://portal.invalid/account#receipt=${id}`
        : "https://portal.invalid/account#billing",
    });
    await db.execute(
      sql`update checkout.notices set delivered=true where scope=${scope} and id=${id}`,
    );
  }
  return rows.length;
}

const cents = z.int().nonnegative();
const statement = z.strictObject({
  payment: z.uuid(),
  currency: z.literal("USD"),
  gross: cents,
  fees: cents,
  refunds: cents,
  chargebacks: cents,
  transfers: cents,
  payout: z.int(),
});
export async function reconcile(ctx: Context, r: Order, raw: unknown) {
  const x = statement.parse(raw);
  const refunded = !!ctx.history.book.lots.get(`paid-${r.quote.id}`)?.refunded;
  return (
    !r.disputed &&
    r.state === "paid" &&
    x.payment === r.payment &&
    x.gross === r.quote.total &&
    x.refunds === (refunded ? x.gross : 0) &&
    x.chargebacks === 0 &&
    x.transfers === 0 &&
    x.gross - x.fees - x.refunds === x.payout
  );
}
