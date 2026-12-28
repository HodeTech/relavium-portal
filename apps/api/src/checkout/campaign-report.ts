import {
  type CampaignReport,
  campaignReportSchema,
  partsPerCent,
} from "@portal/contracts/campaigns";
import { basis, caseState, transfer } from "@portal/contracts/checkout";
import { sql } from "drizzle-orm";
import { z } from "zod";
import type { DB } from "../access/common.ts";
import { day, requireThat, time } from "../ledger/model.ts";

const amount = z.int().nonnegative();
const receipt = z.strictObject({
  fee: amount,
  principal: amount.positive(),
  tax: amount.max(10000),
  due: time.nullable(),
  cancelled: z.boolean(),
  disputed: z.boolean(),
  claim: caseState.nullable(),
  successorClaims: z.array(caseState),
  basis: basis.nullable(),
  amount: amount.nullable(),
  renewed: z.boolean(),
  unresolved: z.boolean(),
});
const snapshot = z.strictObject({
  asOf: time,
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
  dispatch: z.boolean(),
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

function firstRenewal(r: Receipt, now: number, reasons: Set<CampaignReport["reasons"][number]>) {
  // Successors affect retention only. Their payouts belong to separate sales.
  const claims = [r.claim, ...r.successorClaims];
  const refundReview = claims.some(
    (state) => state !== null && !["denied", "withdrawn", "posted"].includes(state),
  );
  if (r.disputed) reasons.add("dispute");
  if (refundReview) reasons.add("refund");
  if (r.unresolved || r.due === null) {
    reasons.add("renewal");
    return "pending";
  }
  if (r.disputed || refundReview) return "pending";
  if (claims.includes("posted")) return r.due > now ? "refundedEarly" : "ended";
  if (r.due > now) return "future";
  if (r.renewed) return "renewed";
  if (r.cancelled || now >= r.due + 3 * day) return "ended";
  reasons.add("renewal");
  return "pending";
}

function readSnapshot(raw: unknown) {
  const parsed = snapshot.safeParse(raw);
  if (parsed.success) return parsed.data;
  // PostgreSQL aggregates can exceed the safe wire range before any arithmetic.
  requireThat(
    !parsed.error.issues.some((i) => i.code === "too_big" && i.maximum === Number.MAX_SAFE_INTEGER),
    "cap",
  );
  throw parsed.error;
}

function wire(value: bigint) {
  const result = Number(value);
  requireThat(Number.isSafeInteger(result), "cap");
  return result;
}

// All rows in the snapshot describe the same statement. SQL has already
// grouped by (payer,order), independently of how many codes funded it.
export function contribution(raw: unknown, selected: number): CampaignReport {
  const { campaigns, count, receipts, conflict, dispatch, ...s } = readSnapshot(raw);
  requireThat(campaigns === selected && receipts.length === s.subscriptions, "incomplete");
  const outcomes = { renewed: 0, ended: 0, future: 0, pending: 0, refundedEarly: 0 };
  const reasons = new Set<CampaignReport["reasons"][number]>();
  if (s.held) reasons.add("held");
  if (dispatch) reasons.add("dispatch");
  if (conflict) reasons.add("dispute");
  let collected = 0n,
    fees = 0n,
    refunds = 0n;
  for (const row of receipts) {
    outcomes[firstRenewal(row, s.asOf, reasons)]++;
    fees += BigInt(row.fee);
    collected += BigInt(row.principal);
    refunds += BigInt(postedRefund(row));
  }
  const { renewed, future, pending, refundedEarly } = outcomes;
  const resolved = renewed + outcomes.ended;

  const before = (collected - refunds - fees) * partsPerCent - BigInt(s.costParts);
  const after = before - BigInt(s.expenses) * partsPerCent;
  return campaignReportSchema.parse({
    ...s,
    count,
    remainingCount: count - s.redemptions - s.held,
    remaining: s.budget - s.used - s.reserved,
    renewed,
    resolved,
    future,
    pending,
    refundedEarly,
    rateBps: resolved ? Math.round((10000 * renewed) / resolved) : null,
    collected: wire(collected),
    refunds: wire(refunds),
    fees: wire(fees),
    beforeParts: wire(before),
    afterParts: wire(after),
    uncertain: reasons.size > 0,
    reasons: campaignReportSchema.shape.reasons.element.options.filter((r) => reasons.has(r)),
  });
}

export async function campaignReport(db: DB, ids: string[], sid: string, actor: string) {
  const selection = z.array(z.uuid().toLowerCase()).min(1).max(20).parse(ids);
  requireThat(new Set(selection).size === ids.length);
  const [row] = await db.execute(
    sql`select campaigns.report(${sid},${actor},array(select jsonb_array_elements_text(${JSON.stringify(selection)}::jsonb)::uuid)) as snapshot`,
  );
  requireThat(row?.snapshot, "authority");
  return contribution(row.snapshot, selection.length);
}
