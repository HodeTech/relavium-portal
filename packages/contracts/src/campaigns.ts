import { z } from "zod";
import { campaignFee } from "./campaign-report.ts";
import { planName, prices } from "./limits.ts";

export * from "./campaign-report.ts";

const o = z.strictObject;
const tag = z.literal;
const id = z.uuid().toLowerCase();
const positive = z.int().positive().max(2147483647);
export const lastCampaignInstant = Date.UTC(10000, 0, 1) - 1;
const instant = z.int().positive().max(lastCampaignInstant);
const paid = planName.exclude(["Free"]);
const code = z.string().regex(/^[A-Z0-9]{4,20}$/);
export const promotionCode = z
  .string()
  .trim()
  .toUpperCase()
  .transform((s) => s.replaceAll("İ", "I"))
  .pipe(code);
const unique = (values: string[]) => values.length === new Set(values).size;
const audience = z.discriminatedUnion("kind", [
  o({ kind: tag("all") }),
  o({ kind: tag("never") }),
  o({ kind: tag("former") }),
  o({ kind: tag("new"), since: instant }),
  o({ kind: tag("plans"), plans: z.array(planName).min(1).max(6).refine(unique) }),
  o({ kind: tag("named"), accounts: z.array(id).min(1).max(100).refine(unique) }),
]);
const days = positive.max(3650);
const grantCents = positive.max(999999999);
// Durable offers and historical benefits must parse independently of later
// catalog edits. Only the absolute monthly ceiling belongs to the wire shape.
const maxMonthly = 1_000_000;
const priceCut = o({ plan: paid, cents: positive.max(maxMonthly - 1) });
const discount = priceCut
  .safeExtend({ kind: tag("discount"), alternatives: z.array(priceCut).max(4).optional() })
  .refine((b) => unique([b.plan, ...(b.alternatives ?? []).map((v) => v.plan)]));
export const terms = o({
  code: code.refine((value) => !/^P[A-F0-9]{19}$/.test(value)),
  format: z.enum(["shared", "personal"]),
  distribution: z.enum(["portal", "email", "unlisted"]),
  audience,
  starts: instant,
  ends: instant,
  combine: z.boolean(),
  count: positive,
  budget: positive,
  perAccount: positive.nullable(),
  benefit: z.discriminatedUnion("kind", [
    discount,
    o({ kind: tag("grant"), cents: grantCents, days: days.default(30) }),
  ]),
}).refine(
  (t) =>
    t.ends > t.starts &&
    (t.audience.kind !== "new" || t.audience.since < t.ends) &&
    (t.benefit.kind !== "discount" ||
      t.audience.kind !== "plans" ||
      t.audience.plans.includes("Free")) &&
    (t.format === "shared" || t.distribution !== "unlisted"),
);
export type Terms = z.infer<typeof terms>;
export const monthlyPrices = z.record(paid, positive.max(maxMonthly));
export type MonthlyPrices = z.infer<typeof monthlyPrices>;

function projection(b: z.infer<typeof priceCut>, monthly: MonthlyPrices) {
  const price = monthly[b.plan],
    net = price - b.cents,
    ceiling = price / 2,
    fee = campaignFee;
  return { price, net, ceiling, fee, contribution: net - ceiling - fee };
}
export function estimates(t: Terms, monthly: MonthlyPrices = prices) {
  const b = t.benefit;
  if (b.kind === "grant") return [];
  return [b, ...(b.alternatives ?? [])].map((x) => ({ plan: x.plan, ...projection(x, monthly) }));
}
export function estimate(t: Terms, monthly: MonthlyPrices = prices) {
  const [worst] = estimates(t, monthly).sort((a, b) => a.contribution - b.contribution);
  if (!worst) return null;
  const { price, net, ceiling, fee, contribution } = worst;
  return { price, net, ceiling, fee, contribution };
}
const fields = {
  id,
  revision: positive,
  kind: z.enum(["discount", "grant"]),
  cents: grantCents,
  days: days.nullable(),
  plan: paid.nullable(),
};
function valid(b: z.infer<typeof benefitShape>) {
  return b.kind === "grant"
    ? b.days !== null && b.plan === null
    : b.days === null && b.plan !== null && b.cents < maxMonthly;
}
const benefitShape = o(fields);
export const benefit = benefitShape.refine(valid);
export const offer = o({ ...fields, code, ends: instant, combine: z.boolean() }).refine(valid);
export type Benefit = z.infer<typeof benefit>;
export type Offer = z.infer<typeof offer>;
