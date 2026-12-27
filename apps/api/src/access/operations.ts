import { createHash } from "node:crypto";
import { planName } from "@portal/contracts/access";
import { basis, transfer } from "@portal/contracts/checkout";
import {
  type Inquiry,
  pageSize,
  paymentLine,
  type Timeline,
  timelineReply,
} from "@portal/contracts/staff";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { debit, outcome } from "../ledger/activity.ts";
import { replay } from "../ledger/journal.ts";
import { type Book, exact, open, type Plan } from "../ledger/model.ts";
import { type DB, refuse, reply } from "./common.ts";

const sale = z
  .strictObject({ gross: z.int().nonnegative(), posted: z.array(z.unknown()) })
  .transform(({ gross, posted }) => {
    let net = gross;
    for (const raw of posted) {
      const item = z
        .strictObject({ basis, tax: z.int().nonnegative(), amount: z.int().positive() })
        .safeParse(raw);
      if (!item.success) return null;
      const { credit, refund } = transfer(item.data.basis, 0, item.data.tax);
      if (refund !== item.data.amount || credit > net) return null;
      net -= credit;
    }
    return net;
  });
const snapshot = z.strictObject({
  scope: z.uuid(),
  active: z.boolean(),
  entries: z
    .array(z.strictObject({ sequence: z.int(), body: z.string(), result: z.string() }))
    .nullable(),
  sales: z.partialRecord(planName, sale.nullable()).nullable(),
  orders: z.array(paymentLine).nullable(),
});
type Sales = NonNullable<z.infer<typeof snapshot>["sales"]>;
type Report = NonNullable<Timeline["report"]>;
function initial(plan: Plan) {
  return {
    plan,
    attempts: 0,
    providerMicroUSD: 0,
    purchased: 0,
    promotion: 0,
    goodwill: 0,
    corrected: 0,
  };
}
type Totals = ReturnType<typeof initial>;
function contribution(row: Totals, salesCents: number | null) {
  // One cent is 100,000 tenths of a micro-USD. Neither credits nor
  // unused top-ups are sales. Never attribute subscription revenue to a model.
  if (salesCents === null) return null;
  return exact(exact(salesCents * 100000) + row.purchased) - exact(row.providerMicroUSD * 10);
}
function outstanding(b: Book) {
  let total = 0;
  for (const lot of b.lots.values()) {
    if (lot.source === "purchased" && !lot.refunded)
      total = exact(total + exact(lot.amount + lot.restored - lot.spent));
  }
  return total;
}

export function aggregate(b: Book, sales: Sales) {
  const plans = new Map<Plan, Totals>();
  const models = new Map<string, Totals & { model: string }>();
  const calls: Report["calls"] = [];
  let pending = 0;
  for (const a of b.attempts.values()) {
    if (open(a)) pending++;
    if (a.candidate === undefined || a.status === "void") continue;
    const {
      plan,
      request: {
        route: { model },
        operation,
      },
    } = a;
    calls.push({
      plan,
      model,
      operation,
      at: a.candidate,
      outcome: outcome(a),
    });
    if (!a.actual) continue;
    const byPlan = plans.get(plan) ?? initial(plan);
    const id = `${plan}/${model}`;
    const byModel = models.get(id) ?? { ...initial(plan), model };
    const amounts = debit(b, a);
    for (const row of [byPlan, byModel]) {
      row.attempts++;
      row.providerMicroUSD = exact(row.providerMicroUSD + a.actual.provider);
      row.purchased = exact(row.purchased + amounts.purchased);
      row.goodwill = exact(row.goodwill + amounts.goodwill);
      row.promotion = exact(row.promotion + amounts.promotion);
      row.corrected = exact(row.corrected + amounts.corrected);
    }
    plans.set(plan, byPlan);
    models.set(id, byModel);
  }
  for (const plan of planName.options) {
    if (sales[plan] !== undefined && !plans.has(plan)) plans.set(plan, initial(plan));
  }
  return {
    prepaid: outstanding(b),
    open: pending,
    lastPlan: b.term?.plan ?? null,
    sequence: b.seq,
    plans: Array.from(plans.values(), (row) => {
      const value = sales[row.plan];
      const salesCents = value === undefined ? 0 : value;
      return { ...row, salesCents, contribution: contribution(row, salesCents) };
    }),
    models: Array.from(models.values(), (row) => ({ ...row, contribution: contribution(row, 0) })),
    calls: calls.toReversed().sort((a, b) => b.at - a.at),
  };
}

export async function timelineView(db: DB, input: Inquiry, sid: string) {
  const { actor, resource, revision, reason, offset } = input;
  const [record] = await db.execute(
    sql`select workforce.timeline(${sid},${actor},${resource},${revision},${reason}) as snapshot`,
  );
  if (!record?.snapshot) return refuse();
  const { orders, active, entries, scope, sales } = snapshot.parse(record.snapshot);
  const rollup = entries && sales ? aggregate(replay(entries, scope).book, sales) : null;
  const digest = createHash("sha256")
    .update(JSON.stringify([actor, resource, revision, active, orders, rollup]))
    .digest("hex");
  if ((offset > 0 || input.snapshot) && input.snapshot !== digest) return refuse("conflict", 409);
  const end = offset + pageSize;
  const more =
    Math.max(orders?.length ?? 0, rollup?.models.length ?? 0, rollup?.calls.length ?? 0) > end;
  const report = rollup && {
    ...rollup,
    models: rollup.models.slice(offset, end),
    calls: rollup.calls.slice(offset, end),
  };
  return reply(
    timelineReply.parse({
      version: "operations-1",
      resource,
      revision,
      active,
      offset,
      more,
      snapshot: digest,
      report,
      payments: orders?.slice(offset, end) ?? null,
    }),
  );
}
