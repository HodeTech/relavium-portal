import { z } from "zod";
import { planName } from "./limits.ts";
import { ref } from "./service.ts";

const n = z.int().nonnegative();
const time = n.max(8640000000000000);
const o = z.strictObject;
export const activityPage = 8;

// Client-local midnights, including the exclusive end. A day can change
// length across DST. These are display filters, never accounting cutoffs.
const edges = z
  .array(time)
  .min(2)
  .max(32)
  .refine((v) =>
    v.every((at, i) => {
      const prior = v[i - 1];
      return prior === undefined || (at > prior && at - prior <= 2 * 86400000);
    }),
  );
const anchor = {
  scope: z.uuid().toLowerCase(),
  revision: z.int().positive(),
  sequence: z.int().positive(),
  offset: n.max(2147483647),
  edges,
};
export const activityAction = o({
  action: z.literal("activity"),
  ...anchor,
  detail: ref.optional(),
});
const amounts = {
  goodwill: n,
  promotion: n,
  purchased: n,
  corrected: n,
};
const summary = {
  requests: n,
  attempts: n,
  pending: n,
  included: n,
  ...amounts,
};
const line = o({
  index: z.union([z.literal(1), z.literal(2)]),
  operation: ref,
  at: time,
  plan: planName,
  model: ref,
  funding: z.enum(["included", "balance"]),
  kind: z.enum(["text", "image"]),
  outcome: z.enum(["success", "failure", "cancelled", "pending", "interrupted", "timeout"]),
  ...amounts,
});
export const activityView = o({
  ...anchor,
  unit: z.literal("tenthMicroUSD"),
  totals: o(summary),
  days: z.array(o({ at: time, ...summary })).max(31),
  models: z.array(o({ model: ref.nullable(), ...summary })).max(13),
  rows: z.array(line).max(activityPage),
  detail: o({
    operation: ref,
    attempts: z
      .array(line.extend({ tokens: o({ input: n, output: n }).optional() }))
      .min(1)
      .max(2),
  }).optional(),
});
export type Activity = z.infer<typeof activityView>;
export type ActivityRequest = z.infer<typeof activityAction>;
