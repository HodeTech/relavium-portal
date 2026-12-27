import { z } from "zod";
import { concurrency, prices, subscription, windowShares } from "./checkout.ts";

const id = z.uuid().toLowerCase();
const count = z.int().nonnegative();
const positive = z.int().positive();
const plan = subscription.shape.plan;
const share = positive.max(100).nullable();
export const planTerms = z
  .strictObject({
    monthly: positive.max(1000000),
    annual: positive.max(12000000),
    week: share,
    short: share,
    normal: positive.max(1000),
    peak: positive.max(1000),
  })
  .refine(
    (t) =>
      t.normal <= t.peak &&
      t.monthly <= t.annual &&
      t.annual <= 12 * t.monthly &&
      (t.week !== null || t.short === null),
  );
export type PlanTerms = z.infer<typeof planTerms>;
const change = { plan, effective: positive.max(8640000000000000), terms: planTerms };
const version = { member: positive, billing: count };
export const manage = z.strictObject({
  action: z.literal("manage"),
  actor: z.string().regex(/^[a-z][a-z0-9-]{0,63}$/),
  resource: id,
  revision: positive.max(2147483647),
  decisionId: id,
  reason: z.enum(["access-review", "case-review", "training"]),
  task: z.discriminatedUnion("kind", [
    z.strictObject({ kind: z.literal("access") }),
    z.strictObject({ kind: z.literal("suspend"), member: positive }),
    z.strictObject({ kind: z.literal("restore"), member: positive }),
    z.strictObject({ kind: z.literal("subscription") }),
    z.strictObject({ kind: z.literal("propose"), ...version, item: subscription }),
    z.strictObject({ kind: z.literal("cancel"), ...version }),
    z.strictObject({ kind: z.literal("terms"), plan }),
    z.strictObject({ kind: z.literal("draft"), ...change, expected: count }),
    z.strictObject({ kind: z.literal("approve"), plan, expected: positive }),
  ]),
});
export type Manage = z.infer<typeof manage>;
const release = z.strictObject({ ...change, number: positive });
export type PlanRelease = z.infer<typeof release>;
export const manageReply = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("recorded"), number: positive }),
  z.strictObject({
    kind: z.literal("access"),
    member: positive,
    active: z.boolean(),
    held: z.boolean(),
  }),
  z.strictObject({
    kind: z.literal("subscription"),
    ...version,
    active: z.boolean(),
    item: subscription.nullable(),
    end: positive.nullable(),
    next: subscription.nullable(),
    proposal: subscription.nullable(),
    cancelled: z.boolean(),
    blocked: z.boolean(),
  }),
  z.strictObject({
    kind: z.literal("terms"),
    plan,
    expected: count,
    current: release.nullable(),
    scheduled: release.nullable(),
    draft: release.nullable(),
    affected: count,
    asOf: positive,
  }),
]);
export type ManageReply = z.infer<typeof manageReply>;

export type TermsReview = Extract<ManageReply, { kind: "terms" }>;
export function baseline(plan: PlanRelease["plan"]): PlanRelease {
  const [week, short] = windowShares[plan];
  const [normal, peak] = concurrency[plan];
  const monthly = prices[plan];
  return {
    plan,
    number: 0,
    effective: 0,
    terms: { monthly, annual: monthly * 10, week, short, normal, peak },
  };
}
// A review projects a single current/scheduled pair. It cannot reconstruct history.
export function termsAt(review: TermsReview, at: number): PlanRelease {
  if (!Number.isSafeInteger(at) || at < review.asOf) throw new Error("Obsolete plan view");
  if (review.scheduled && review.scheduled.effective <= at) return review.scheduled;
  return review.current ?? baseline(review.plan);
}
