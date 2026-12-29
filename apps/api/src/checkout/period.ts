import { isDeepStrictEqual } from "node:util";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { held } from "../ledger/funds.ts";
import { replay } from "../ledger/journal.ts";
import { exact, open, requireThat, time, units } from "../ledger/model.ts";
import { initial, settings } from "./policy.ts";
import { type Context, type Order, order as record } from "./store.ts";

const id = z.uuid().toLowerCase(),
  amount = z.int().nonnegative();
const rows = <T extends z.ZodType>(schema: T) => z.array(schema).max(10000);
const period = z.strictObject({
  scope: id,
  currency: z.literal("USD"),
  start: time,
  asOf: time,
  bank: z.int(),
  lines: rows(
    z.strictObject({
      order: id,
      payment: id,
      gross: amount,
      fees: amount,
      refunds: amount,
      chargebacks: amount,
      transfers: amount,
      payout: z.int(),
      reference: id.nullable(),
    }),
  ),
  documents: rows(z.strictObject({ order: id, captured: time, total: amount, principal: amount })),
  funds: rows(
    z.strictObject({
      lot: z.string(),
      source: z.enum(["purchased", "goodwill", "promotion"]),
      availableTenths: amount,
      heldTenths: amount,
      spentTenths: amount,
      restoredTenths: amount,
      expires: time.nullable(),
    }),
  ),
  usage: rows(
    z.strictObject({ attempt: z.string(), providerMicroUSD: amount, customerTenths: amount }),
  ),
});
function index<T>(values: T[], key: (v: T) => string) {
  const m = new Map(values.map((v) => [key(v), v]));
  requireThat(m.size === values.length, "duplicate");
  return m;
}
type Queue = (owner: "billing" | "gateway", reason: string, source: string) => void;

function compareUsage(ctx: Context, batch: z.infer<typeof period>, flag: Queue) {
  const { book } = ctx.history;
  const usage = index(batch.usage, (v) => v.attempt);
  // Usage belongs to the period in which settlement became observable.
  // A dispatch can precede confirmation by several reporting intervals.
  const settled = new Map<string, number>();
  for (const { at, input } of ctx.history.prior.values())
    if (input.type === "settle" && !settled.has(input.attempt)) settled.set(input.attempt, at);
  for (const a of book.attempts.values()) {
    const key = a.request.attempt;
    if (open(a)) flag("gateway", "unresolved", key);
    if (!a.actual || (settled.get(key) ?? 0) < batch.start) continue;
    const row = usage.get(key);
    if (row?.providerMicroUSD !== a.actual.provider || row.customerTenths !== a.actual.customer)
      flag("gateway", "settlement", key);
    usage.delete(key);
  }
  for (const key of usage.keys()) flag("gateway", "unexpected", key);
}

function balances(ctx: Context, batch: z.infer<typeof period>, flag: Queue) {
  compareUsage(ctx, batch, flag);
  const { book } = ctx.history;
  const funds = index(batch.funds, (v) => v.lot);
  for (const l of book.lots.values()) {
    const row = funds.get(l.id),
      reserved = held(book, l.id);
    const available =
      l.refunded || l.claim || (l.expires !== null && l.expires <= ctx.now)
        ? 0
        : exact(l.amount + l.restored - l.spent - reserved);
    if (
      row?.availableTenths !== available ||
      row.heldTenths !== reserved ||
      row.source !== l.source ||
      row.spentTenths !== l.spent ||
      row.restoredTenths !== l.restored ||
      row.expires !== l.expires
    )
      flag("billing", "balance", l.id);
    funds.delete(l.id);
  }
  for (const key of funds.keys()) flag("billing", "unexpected", key);
}
function activation(ctx: Context, r: Order) {
  const { id, item, principal } = r.quote,
    key = `paid-${id}`;
  const c = ctx.history.prior.get(key)?.input;
  return item.kind === "subscription"
    ? c?.type === "term" &&
        c.term === key &&
        c.plan === item.plan &&
        c.months === item.months &&
        isDeepStrictEqual(c.release, r.quote.release)
    : c?.type === "purchase" &&
        c.lot === key &&
        c.origin === `payment-${r.payment}` &&
        c.source === item.kind &&
        units(c.amountUSD) === principal * 100000;
}
type Batch = z.infer<typeof period>;
type Statement = Batch["lines"][number];
type Issue = (reason: string) => void;
function compareLine(
  x: Statement,
  r: Order,
  sale: boolean,
  refund: Context["s"]["claims"][string] | undefined,
  issue: Issue,
) {
  const q = r.quote;
  if (
    x.payment !== r.payment ||
    x.gross !== (sale ? q.total : 0) ||
    x.transfers !== (sale && q.cycle?.kind === "change" ? q.cycle.credit : 0)
  )
    issue("collection");
  if (
    x.refunds !== (refund?.amount ?? 0) ||
    x.reference !== (refund ? refund.reference : null) ||
    x.chargebacks
  )
    issue("remedy");
  const net = BigInt(x.gross) - BigInt(x.fees) - BigInt(x.refunds) - BigInt(x.chargebacks);
  if (net !== BigInt(x.payout)) issue("payout");
  return net;
}

function closedPayment(snapshot: Context, r: Order, closed: boolean, issue: Issue) {
  const q = r.quote,
    c = snapshot.s.claims[q.id];
  // Rebuild external disputes as of the cutoff. A contradictory settlement
  // still quarantines its order independently of an external dismissal.
  if (r.disputed) issue("dispute");
  if (!closed || r.state === "review" || r.state === "pending") {
    issue("payment");
    return false;
  }
  if (
    c &&
    c.filed < snapshot.now &&
    ["approved", "submitted", "failed", "pending", "filed"].includes(c.state)
  )
    issue("return");
  if (!c && snapshot.history.book.lots.get(`paid-${q.id}`)?.refunded) issue("unmatched-return");
  return !!r.captured;
}

function compareOrder(
  snapshot: Context,
  opening: Context["s"],
  r: Order,
  row: { closed: boolean; recognized: boolean },
  lines: Map<string, Statement>,
  docs: Map<string, Batch["documents"][number]>,
  flag: Queue,
) {
  const q = r.quote,
    c = snapshot.s.claims[q.id];
  const issue = (reason: string) => flag("billing", reason, q.id);
  if (!closedPayment(snapshot, r, row.closed, issue)) return 0n;
  // Preserve the provider dates on the document and return. A later lookup
  // enters the first period with verified evidence, never a previous close.
  const sale = row.recognized;
  const refunded = c?.posted !== undefined && !opening.claims[q.id]?.posted;
  if (!sale && !refunded) return 0n;
  if (!activation(snapshot, r)) issue("activation");
  if (sale) {
    const d = docs.get(q.id);
    if (d?.captured !== r.captured || d.total !== q.total || d.principal !== q.principal)
      issue("document");
    docs.delete(q.id);
  }
  const x = lines.get(q.id);
  if (!x) {
    issue("missing");
    return 0n;
  }
  lines.delete(q.id);
  return compareLine(x, r, sale, refunded ? c : undefined, issue);
}

// Compare a single closed snapshot with independent controlled exports. A
// return can post in a later period than the original collection and invoice.
export async function compare(ctx: Context, raw: unknown) {
  const b = period.parse(raw);
  const { scope, now, db } = ctx;
  requireThat(!ctx.merchant && b.scope === scope && b.asOf <= now && b.start < b.asOf, "cutoff");
  const exceptions: { owner: string; reason: string; source: string }[] = [];
  const flag: Queue = (owner, reason, source) => exceptions.push({ owner, reason, source });
  const entries = await db.execute<{ sequence: number; body: string; result: string }>(
    sql`select sequence,body,result from metering.journal where scope=${scope} and (body::jsonb->>'at')::bigint<${b.asOf} order by sequence`,
  );
  const history = replay(Array.from(entries), scope);
  const at = async (cutoff: number) => {
    const [prior] = await db.execute(
      sql`select body from checkout.settings where scope=${scope} and (body->>'effective')::bigint<${cutoff} order by revision desc limit 1`,
    );
    return prior ? settings.parse(prior.body) : initial(b.start);
  };
  const s = await at(b.asOf);
  const opening = await at(b.start);
  const snapshot = { ...ctx, history, s, now: b.asOf };
  balances(snapshot, b, flag);
  const lines = index(b.lines, (v) => v.order),
    docs = index(b.documents, (v) => v.order);
  index(b.lines, (v) => v.payment);
  index(
    b.lines.filter((l) => l.reference),
    (v) => String(v.reference),
  );
  const orders = await db.execute<{ closed: boolean; recognized: boolean }>(
    sql`select o.*,coalesce(c.observed<${b.asOf},false) as closed,
 coalesce(c.observed>=${b.start},false) as recognized,
 checkout.contested(o.scope,o.id,${b.asOf}) as contested
 from checkout.orders o left join checkout.closures c using(scope,id)
 where o.scope=${scope} and o.authorized<${b.asOf} order by o.sequence`,
  );
  let bank = 0n;
  for (const row of orders) {
    bank += compareOrder(snapshot, opening, record.parse(row), row, lines, docs, flag);
  }
  for (const key of lines.keys()) flag("billing", "unexpected", key);
  for (const key of docs.keys()) flag("billing", "extra-document", key);
  if (bank !== BigInt(b.bank)) flag("billing", "bank", "period");
  return {
    scope,
    asOf: b.asOf,
    start: b.start,
    sequence: history.book.seq,
    revision: s.revision,
    exceptions,
    canClose: !exceptions.length,
  };
}

// Private manual incident projection. No automatic publication or payer data.

export function billingImpact(
  observation: "declined" | "delayed" | "disrupted",
  reviewed: boolean,
  at: number,
) {
  return observation === "disrupted" && reviewed === true && Number.isSafeInteger(at) && at > 0
    ? { component: "billing", state: "disrupted", updated: at }
    : null;
}
