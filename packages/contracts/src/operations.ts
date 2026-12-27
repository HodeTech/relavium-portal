import { z } from "zod";
import { caseState, status } from "./checkout.ts";
import { planName } from "./limits.ts";
import { ref } from "./service.ts";

const id = z.uuid().toLowerCase();
const count = z.int().nonnegative();
const o = z.strictObject;
export const pageSize = 10;
const snapshot = z.string().regex(/^[0-9a-f]{64}$/);
export const timeline = o({
  action: z.literal("timeline"),
  actor: ref,
  revision: count.positive(),
  resource: id,
  offset: count,
  snapshot: snapshot.optional(),
  reason: z.enum(["case-review", "access-review", "training"]),
});

export const paymentLine = o({
  order: id,
  plan: planName.nullable(),
  kind: z.enum(["manual", "automatic", "subscription"]),
  at: count,
  state: status,
  unmatched: z.boolean(),
  disputed: z.boolean(),
  total: count,
  claim: caseState.nullable(),
  amount: count.nullable(),
});
const totals = {
  plan: planName,
  attempts: count,
  providerMicroUSD: count,
  purchased: count,
  promotion: count,
  goodwill: count,
  corrected: count,
  contribution: z.int().nullable(),
};
const report = o({
  prepaid: count,
  open: count,
  lastPlan: planName.nullable(),
  sequence: count,
  plans: z.array(o({ ...totals, salesCents: count.nullable() })).max(6),
  models: z.array(o({ ...totals, model: ref })).max(pageSize),
  calls: z
    .array(
      o({
        at: count,
        plan: planName,
        model: ref,
        outcome: z.enum(["success", "failure", "cancelled", "pending", "interrupted", "timeout"]),
        operation: ref,
      }),
    )
    .max(pageSize),
});
export const timelineReply = o({
  version: z.literal("operations-1"),
  resource: id,
  revision: count,
  offset: count,
  snapshot,
  more: z.boolean(),
  active: z.boolean(),
  payments: z.array(paymentLine).max(pageSize).nullable(),
  report: report.nullable(),
});
export type Timeline = z.infer<typeof timelineReply>;
export type Inquiry = z.infer<typeof timeline>;
