import { z } from "zod";

// Synthetic rail only. All amounts are USD cents except exact *Parts totals.
export const campaignFee = 50;
export const partsPerDollar = 24_000_000;
const count = z.int().nonnegative();
export const campaignReportSchema = z
  .strictObject({
    redemptions: count,
    accounts: count,
    held: count,
    remainingCount: count,
    budget: count,
    used: count,
    reserved: count,
    remaining: count,
    subscriptions: count,
    renewed: count,
    resolved: count,
    pending: count,
    future: count,
    rateBps: count.max(10000).nullable(),
    collected: count,
    refunds: count,
    fees: count,
    expenses: count,
    costParts: count,
    beforeParts: z.int(),
    afterParts: z.int(),
    uncertain: z.boolean(),
  })
  .refine(
    (r) =>
      r.renewed <= r.resolved &&
      r.resolved + r.pending + r.future === r.subscriptions &&
      r.rateBps === (r.resolved ? Math.round((10000 * r.renewed) / r.resolved) : null) &&
      r.used + r.reserved + r.remaining === r.budget &&
      r.accounts <= r.redemptions &&
      r.subscriptions <= r.redemptions &&
      r.refunds <= r.collected &&
      (r.subscriptions > 0 || r.fees === 0) &&
      BigInt(r.beforeParts) ===
        (BigInt(r.collected) - BigInt(r.refunds) - BigInt(r.fees)) * 240000n -
          BigInt(r.costParts) &&
      BigInt(r.afterParts) === BigInt(r.beforeParts) - BigInt(r.expenses) * 240000n,
  );
export type CampaignReport = z.infer<typeof campaignReportSchema>;
