import { z } from "zod";
import { requireThat } from "../../ledger/model.ts";
import { type Claim, type Purchase, reference } from "../merchant.ts";
import type { Channel, Config } from "./protocol.ts";

const header = z.object({
  business_id: reference,
  brand_id: reference,
  payment_id: reference,
  customer: z.object({ customer_id: reference }),
  currency: z.literal("USD"),
});
const refund = header.extend({
  refund_id: reference,
  amount: z.int().positive(),
  status: z.enum(["pending", "failed", "succeeded"]),
});
const dispute = header.extend({
  dispute_id: reference,
  amount: z.string().regex(/^\d{1,15}(\.\d{1,6})?$/),
  dispute_status: z.enum([
    "dispute_opened",
    "dispute_expired",
    "dispute_accepted",
    "dispute_cancelled",
    "dispute_challenged",
    "dispute_won",
    "dispute_lost",
  ]),
});

// Retain only normalized case facts. P07 authorizes reversals against the original order.
export async function inspect(call: Channel, c: Config, p: Purchase, claim: Claim) {
  const id = reference.parse(claim.id);
  const x =
    claim.kind === "refund"
      ? refund.parse(await call(`/refunds/${id}`))
      : dispute.parse(await call(`/disputes/${id}`));
  requireThat(
    x.payment_id === p.links.payment &&
      x.customer.customer_id === p.customer &&
      x.brand_id === c.brand &&
      x.business_id === c.business,
    "merchant",
  );
  if ("refund_id" in x) {
    requireThat(x.refund_id === id && x.amount <= p.quote.total, "merchant");
    return { kind: "refund" as const, id, state: x.status, cents: x.amount };
  }
  requireThat(x.dispute_id === id, "merchant");
  // Dodo describes the amount as a string. Do not infer a minor-unit scale.
  return { kind: "dispute" as const, id, state: x.dispute_status, reportedAmount: x.amount };
}

const page = z.object({
  unattributed: z.literal(0),
  items: z
    .array(
      z.object({
        id: reference,
        original_currency: z.literal("USD"),
        reference_object_id: reference.nullish(),
        original_amount: z.int(),
        payout_currency_amount: z.int(),
        usd_equivalent_amount: z.int(),
        event_type: z.string(),
      }),
    )
    .max(100),
});

// A clean USD payout requires every row, a zero difference and an independent
// batch total. Unknown fee attribution or any conversion requires manual review.
export async function compare(call: Channel, p: Purchase, input: unknown) {
  const { payout, fees, total } = z
    .strictObject({
      payout: reference,
      fees: z.int().nonnegative(),
      total: z.int(),
      currency: z.literal("USD"),
    })
    .parse(input);
  requireThat(p.links.payment);
  const seen = new Set<string>();
  let net = 0n,
    charges = 0,
    fee = 0n;
  for (let i = 0; i < 25; i++) {
    const x = page.parse(
      await call(`/payouts/${payout}/breakup/details?page_size=100&page_number=${i}`),
    );
    for (const row of x.items) {
      const value = row.original_amount;
      if (
        !row.reference_object_id ||
        !(
          (row.event_type === "payment" && value > 0) ||
          (row.event_type === "payment_fees" && value < 0)
        ) ||
        seen.has(row.id) ||
        row.payout_currency_amount !== value ||
        row.usd_equivalent_amount !== value
      )
        return false;
      seen.add(row.id);
      net += BigInt(value);
      if (row.reference_object_id !== p.links.payment) continue;
      if (row.event_type === "payment" && value === p.quote.total) charges++;
      else if (row.event_type === "payment_fees" && value < 0) fee -= BigInt(value);
      else return false;
    }
    if (x.items.length < 100) return net === BigInt(total) && charges === 1 && BigInt(fees) === fee;
  }
  return false;
}
