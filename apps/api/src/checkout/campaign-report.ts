import {
  type CampaignReport,
  campaignReportSchema,
  partsPerDollar,
} from "@portal/contracts/campaigns";
import { basis, caseState, transfer } from "@portal/contracts/checkout";
import { sql } from "drizzle-orm";
import { z } from "zod";
import type { DB } from "../access/common.ts";
import { day, exact, requireThat, time } from "../ledger/model.ts";

const amount = z.int().nonnegative();
const receipt = z.strictObject({
  fee: amount,
  principal: amount.positive(),
  tax: amount.max(10000),
  due: time,
  cancelled: z.boolean(),
  disputed: z.boolean(),
  claim: caseState.nullable(),
  basis: basis.nullable(),
  amount: amount.nullable(),
  renewed: z.boolean(),
  unresolved: z.boolean(),
});
const snapshot = z.strictObject({
  campaigns: amount.positive(),
  count: amount,
  budget: amount,
  redemptions: amount,
  held: amount,
  used: amount,
  reserved: amount,
  accounts: amount,
  subscriptions: amount,
  conflict: z.boolean(),
  costParts: amount,
  expenses: amount,
  receipts: z.array(receipt),
});
type Receipt = z.infer<typeof receipt>;

// Match the operations reader's net USD basis. Tax belongs to neither
// revenue nor contribution, even if the posted cash return includes it.
function postedRefund(r: Receipt) {
  if (r.claim !== "posted") return 0;
  requireThat(r.basis?.value === r.principal, "basis");
  const { credit, refund } = transfer(r.basis, 0, r.tax);
  requireThat(refund === r.amount && credit <= r.principal, "refund");
  return credit;
}

function firstRenewal(r: Receipt, now: number, review: boolean) {
  if (r.due > now) return "future";
  if (review || r.unresolved) return "pending";
  if (r.renewed) return "renewed";
  if (r.cancelled || r.claim === "posted" || now >= r.due + 3 * day) return "ended";
  return "pending";
}

// All rows in the snapshot describe the same statement. SQL has already
// grouped by (payer,order), independently of how many codes funded it.
export function contribution(raw: unknown, selected: number, now: number): CampaignReport {
  time.parse(now);
  const { campaigns, count, receipts, conflict, ...s } = snapshot.parse(raw);
  requireThat(campaigns === selected && receipts.length === s.subscriptions, "incomplete");
  const outcomes = { renewed: 0, ended: 0, future: 0, pending: 0 };
  let collected = 0,
    fees = 0,
    refunds = 0,
    uncertain = conflict || s.held > 0;
  for (const row of receipts) {
    const review =
      row.disputed ||
      (row.claim !== null && !["denied", "withdrawn", "posted"].includes(row.claim));
    uncertain ||= review || row.unresolved;
    outcomes[firstRenewal(row, now, review)]++;
    fees = exact(fees + row.fee);
    collected = exact(collected + row.principal);
    refunds = exact(refunds + postedRefund(row));
  }
  const { renewed, future, pending } = outcomes;
  const resolved = renewed + outcomes.ended;

  const partsPerCent = BigInt(partsPerDollar / 100);
  const before = BigInt(collected - refunds - fees) * partsPerCent - BigInt(s.costParts);
  const after = before - BigInt(s.expenses) * partsPerCent;
  // Even valid individual expenses can exceed the exact report wire range together.
  requireThat(Number.isSafeInteger(Number(before)) && Number.isSafeInteger(Number(after)), "cap");
  return campaignReportSchema.parse({
    ...s,
    remainingCount: count - s.redemptions - s.held,
    remaining: s.budget - s.used - s.reserved,
    renewed,
    resolved,
    future,
    pending,
    rateBps: resolved ? Math.round((10000 * renewed) / resolved) : null,
    collected,
    refunds,
    fees,
    beforeParts: Number(before),
    afterParts: Number(after),
    uncertain,
  });
}

export async function campaignReport(db: DB, ids: string[], now: number, sid: string) {
  const selection = z.array(z.uuid().toLowerCase()).min(1).max(20).parse(ids);
  requireThat(new Set(selection).size === ids.length);
  const [row] = await db.execute(
    sql`select campaigns.report(${sid},array(select jsonb_array_elements_text(${JSON.stringify(selection)}::jsonb)::uuid)) as snapshot`,
  );
  requireThat(row?.snapshot, "authority");
  return contribution(row.snapshot, selection.length, now);
}
