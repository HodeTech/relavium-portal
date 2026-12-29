import { quote } from "@portal/contracts/checkout";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { requireThat, time } from "../ledger/model.ts";
import { append } from "../ledger/store.ts";
import { issue, journalUSD } from "./campaigns.ts";
import { above } from "./policy.ts";
import { type Context, closeOrder, type Order, save } from "./store.ts";
import { activated, canPost } from "./subscriptions.ts";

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

function termStart(ctx: Context, { quote }: Order, captured: number) {
  if (quote.cycle?.kind === "renewal") return { anchor: captured, renewalOf: ctx.s.contract?.term };
  if (quote.cycle?.kind === "change") return { anchor: captured, upgradeOf: quote.term };
  return { anchor: ctx.now };
}
async function post(ctx: Context, r: Order, captured: number) {
  const { scope, db, history, actor, now } = ctx;
  const { item, principal, id } = r.quote;
  const key = `paid-${id}`;
  const input =
    item.kind === "subscription"
      ? {
          type: "term",
          term: key,
          ...termStart(ctx, r, captured),
          plan: item.plan,
          ...(r.quote.release ? { release: r.quote.release } : {}),
          months: item.months,
          calendar: "utc-clamp-fixture",
        }
      : {
          type: "purchase",
          lot: key,
          origin: `payment-${r.payment}`,
          purpose: "prepaid",
          currency: "USD",
          amountUSD: journalUSD(principal),
          source: item.kind,
          issued: captured,
        };
  requireThat(await append(db, scope, history, { actor }, key, input, now));
  activated(ctx, r);
}
async function recordEvidence(ctx: Context, r: Order, e: Outcome) {
  const { scope, db, now } = ctx;
  const q = r.quote;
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
    if (collision) {
      await db.execute(sql`update checkout.orders set disputed=true where scope=${scope}
        and id=(select id from checkout.evidence where scope=${scope} and event=${e.event})`);
      await db.execute(sql`insert into checkout.conflicts(scope,event,id,body,observed)
    values(${scope},${e.event},${q.id},${body}::jsonb,${now}) on conflict do nothing`);
    }
  }
  return collision;
}

export async function applyOutcome(ctx: Context, r: Order, raw: unknown) {
  const { scope, db, now } = ctx;
  const q = r.quote;
  const e = outcome.parse(raw);
  requireThat(JSON.stringify(e.intent) === JSON.stringify(instruction(r)), "match");
  requireThat(!e.captured || (e.captured >= r.authorized && e.captured <= now), "time");
  const collision = await recordEvidence(ctx, r, e);
  const terminal = r.state !== "pending" && r.state !== "review";
  const stale = e.serial < r.serial;
  const conflictingFinal =
    e.state !== "unknown" &&
    (terminal
      ? r.state !== e.state || r.captured !== e.captured
      : r.capture_serial !== null && e.serial >= r.capture_serial && r.observed !== e.captured);
  if (r.disputed || collision || conflictingFinal) {
    if (collision || conflictingFinal)
      await db.execute(
        sql`update checkout.orders set disputed=true where scope=${scope} and id=${q.id} and not disputed`,
      );
    return "review";
  }
  if (terminal) return r.state;
  // Higher uncertainty cannot supersede an accepted capture. Only that
  // exact capture can finish after the independent usage hold closes.
  const retry = r.deferred && e.state === "paid" && e.captured === r.observed;
  if (stale && !retry) return "review";
  return settle(ctx, r, e);
}
async function settle(ctx: Context, r: Order, e: Outcome) {
  const {
    scope,
    db,
    s,
    now,
    history: { book },
  } = ctx;
  const q = r.quote;
  const blocked =
    e.state === "paid" &&
    q.item.kind === "subscription" &&
    (!ctx.member.active || !canPost(ctx, r, e.captured ?? now));
  const serial = Math.max(r.serial, e.serial);
  const observed = r.observed ?? e.captured;
  const captureSerial = r.capture_serial ?? (e.captured === null ? null : e.serial);
  const deferred = blocked || (r.deferred && e.state === "unknown");
  const result = blocked || e.state === "unknown" ? "review" : e.state;
  if (result === "paid" && e.captured !== null) {
    await post(ctx, r, e.captured);
    if (above(book, s)) s.armed = true;
  }
  await db.execute(sql`update checkout.orders set state=${result},serial=${serial},deferred=${deferred},observed=${observed},capture_serial=${captureSerial},captured=${result === "paid" ? e.captured : null}
 where scope=${scope} and id=${q.id}`);
  if (result === "paid" && q.benefits?.some((b) => b.kind === "grant")) await issue(ctx, q);
  if (result !== "review") {
    await finalizeOrder(ctx, r, result === "paid");
  }
  return result;
}

async function finalizeOrder(ctx: Context, { quote: q }: Order, paid: boolean) {
  const { scope, db, s, now } = ctx;
  await closeOrder(ctx, q.id);
  if (s.mandate?.order === q.id) s.mandate = null;
  if (s.reservedCrossing === q.id) s.reservedCrossing = null;
  if (paid || q.item.kind === "automatic" || q.cycle?.kind === "renewal")
    await db.execute(
      sql`insert into checkout.notices(scope,id,created_ms) values(${scope},${q.id},${now})`,
    );
  s.preview = null;
  await save(ctx);
}

export type Notice = {
  key: string;
  recipient: string;
  language: "en" | "tr";
  purpose: "receipt" | "recharge-paid" | "recharge-failed" | "renewal-failed" | "renewal-reminder";
  renewal?: { plan: string; date: number; totalUSD: number };
  link: string;
};
export function orderNotice(
  { scope, member }: Context,
  id: string,
  state: unknown,
  kind: unknown,
): Notice {
  const paid = state === "paid";
  const regular = paid ? "receipt" : "renewal-failed";
  const recharge = paid ? "recharge-paid" : "recharge-failed";
  return {
    key: `${scope}/${id}`,
    recipient: scope,
    language: member.language,
    purpose: kind === "automatic" ? recharge : regular,
    link: paid
      ? `https://portal.invalid/account#receipt=${id}`
      : "https://portal.invalid/account#billing",
  };
}
export async function deliver(ctx: Context, capture: (notice: Notice) => void) {
  const { db, scope, member } = ctx;
  if (member.verify) return 0;
  const rows =
    await db.execute(sql`select n.id,o.state,o.quote#>>'{item,kind}' as kind from checkout.notices n join checkout.orders o using(scope,id)
 where n.scope=${scope} and not n.via_v2 and not n.delivered and not o.disputed and not checkout.contested(o.scope,o.id) order by o.sequence limit 12`);
  for (const r of rows) {
    const id = z.uuid().parse(r.id);
    capture(orderNotice(ctx, id, r.state, r.kind));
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
export function reconcile(ctx: Context, r: Order, raw: unknown) {
  const x = statement.parse(raw);
  const c = ctx.s.claims[r.quote.id];
  if (c && ["submitted", "approved", "failed", "pending", "filed"].includes(c.state)) return false;
  let refund = 0;
  if (c?.state === "posted") refund = c.amount;
  else if (!c && ctx.history.book.lots.get(`paid-${r.quote.id}`)?.refunded) refund = x.gross;
  return (
    !r.disputed &&
    r.state === "paid" &&
    x.payment === r.payment &&
    x.gross === r.quote.total &&
    x.refunds === refund &&
    x.chargebacks === 0 &&
    x.transfers === (r.quote.cycle?.kind === "change" ? r.quote.cycle.credit : 0) &&
    x.gross - x.fees - x.refunds === x.payout
  );
}
