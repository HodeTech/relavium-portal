import { z } from "zod";
import { type Benefit, benefit, offer, promotionCode } from "./campaigns.ts";
import { planName, prices } from "./limits.ts";
import { basis, transfer } from "./transfer.ts";

export { basis, transfer };

const o = z.strictObject,
  tag = z.literal,
  id = z.uuid().toLowerCase(),
  amount = z.int().nonnegative(),
  positive = z.int().positive();
export const currency = z.enum(["USD", "EUR", "TRY", "GBP"]);
export const countries = { US: "USD", DE: "EUR", GB: "GBP", TR: "TRY" } as const;
export const profile = o({
  kind: z.enum(["personal", "business"]),
  recipient: z
    .string()
    .trim()
    .min(1)
    .max(80)
    .regex(/^[\p{L}\p{M}\p{N} .,'&()-]+$/u),
  country: z.enum(["US", "DE", "GB", "TR"]),
});
export const concurrency = {
  Free: [1, 2],
  One: [3, 10],
  Plus: [5, 15],
  Pro: [10, 20],
  Ultra: [20, 40],
  Max: [35, 70],
} as const;

// Week as a percentage of the month, then five hours as a percentage of the week.
export const windowShares = {
  One: [30, 20],
  Plus: [35, 25],
  Pro: [40, 35],
  Ultra: [50, null],
  Max: [null, null],
} as const;
export { prices };
export const shortcuts = [500, 1000, 2000, 5000, 10000, 20000] as const;
const purchase = amount.min(500).max(20000);
export const item = z.discriminatedUnion("kind", [
  o({
    kind: tag("subscription"),
    plan: planName.exclude(["Free"]),
    months: z.union([tag(1), tag(12)]),
  }),
  o({ kind: tag("manual"), cents: purchase }),
]);
export type Item = z.infer<typeof item>;
export const recharge = o({
  threshold: amount.max(1000000),
  cents: purchase,
  cap: positive.max(1000000),
}).refine((x) => x.cents <= x.cap);
export const subscription = item.options[0];
export type Subscription = z.infer<typeof subscription>;
export function immediate(old: Subscription, next: Subscription) {
  return (
    prices[next.plan] >= prices[old.plan] &&
    next.months >= old.months &&
    (next.plan !== old.plan || next.months !== old.months)
  );
}
const origin = { version: tag("lifecycle-1"), source: id, prior: subscription, end: positive };
export const cycle = z.discriminatedUnion("kind", [
  o({
    kind: tag("change"),
    ...origin,
    basis,
    priorDiscount: benefit.optional(),
    credit: amount,
    adjustment: z.string().max(64),
    divisor: z.string().max(64),
  }),
  o({ kind: tag("renewal"), ...origin, backup: z.boolean() }),
  o({ kind: tag("start"), version: tag("lifecycle-1") }),
]);
const orderItem = z.union([item, o({ kind: tag("automatic"), cents: purchase })]);

const benefits = z
  .array(benefit)
  .min(1)
  .max(2)
  .refine(
    (items) =>
      items.length === 1 || (items[0]?.id !== items[1]?.id && items[0]?.kind !== items[1]?.kind),
  );
function applies(discount: Benefit, selection: z.infer<typeof orderItem>) {
  return (
    discount.kind === "discount" &&
    selection.kind === "subscription" &&
    selection.plan === discount.plan &&
    selection.months === 1 &&
    prices[selection.plan] > discount.cents
  );
}
export const quote = o({
  id,
  scope: id,
  revision: positive,
  policy: tag("individual-1"),
  cycle: cycle.optional(),
  benefits: benefits.optional(),
  term: z.string().max(64),
  method: id,
  item: orderItem,
  profile,
  created: positive,
  expires: positive,
  currency: tag("USD"),
  principal: positive,
  taxBps: amount.max(10000),
  rounding: z.int().min(-5000).max(5000),
  total: positive,
}).refine((q) => {
  if (q.cycle && q.item.kind !== "subscription") return false;
  if (q.benefits && q.cycle?.kind !== "start") return false;
  const discount = q.benefits?.find((b) => b.kind === "discount");
  if (discount && !applies(discount, q.item)) return false;
  const expected = charge(q.item, q.taxBps, discount);
  if (q.cycle?.kind === "change") {
    const x = q.cycle,
      net = transfer(x.basis, expected.principal, q.taxBps);
    return (
      q.item.kind === "subscription" &&
      immediate(x.prior, q.item) &&
      x.end > q.created &&
      x.basis.months === x.prior.months &&
      (!x.priorDiscount || applies(x.priorDiscount, x.prior)) &&
      x.basis.value === charge(x.prior, 0, x.priorDiscount).principal &&
      q.expires - q.created === 300000 &&
      q.total === net.total &&
      q.principal === net.principal &&
      x.credit === net.credit &&
      x.adjustment === net.adjustment &&
      x.divisor === net.divisor &&
      q.rounding === 0
    );
  }
  return (
    q.expires - q.created === 300000 &&
    q.principal === expected.principal &&
    q.total === expected.total &&
    q.rounding === expected.rounding
  );
});
export type Quote = z.infer<typeof quote>;
// Exact basis in 1/10000 cent. Round collection once, retaining the signed delta.
export function charge(item: z.infer<typeof orderItem>, taxBps: number, discount?: Benefit) {
  let principal: number;
  if (item.kind === "subscription") principal = prices[item.plan] * (item.months === 12 ? 10 : 1);
  else principal = item.cents;
  if (discount) {
    if (!applies(discount, item)) throw new Error("discount");
    principal -= discount.cents;
  }
  const raw = principal * (10000 + taxBps);
  if (!Number.isSafeInteger(raw) || raw < 0) throw new Error("precision");
  const floor = Math.floor(raw / 10000),
    tail = raw % 10000;
  const total = floor + Number(tail > 5000 || (tail === 5000 && floor % 2 === 1));
  return { principal, total, taxBps, rounding: total * 10000 - raw };
}
export const command = z.discriminatedUnion("kind", [
  o({ kind: tag("return"), order: id }),
  o({ kind: tag("file"), order: id, amount, sequence: positive, consent: tag("request-return") }),
  o({ kind: tag("withdraw"), order: id, amount, consent: tag("close-request") }),
  o({ kind: tag("change"), item: subscription }),
  o({
    kind: tag("schedule"),
    item: subscription.nullable(),
    end: positive,
    total: positive,
    consent: tag("renew-usd"),
  }),
  o({ kind: tag("cancel"), end: positive }),
  o({ kind: tag("resume"), end: positive, total: positive, consent: tag("renew-usd") }),
  o({ kind: tag("status") }),
  o({ kind: tag("read"), before: positive.max(2147483647).optional() }),
  o({ kind: tag("document"), order: id }),
  o({ kind: tag("profile"), profile }),
  o({ kind: tag("save") }),
  o({ kind: tag("default"), method: id }),
  o({ kind: tag("remove"), method: id }),
  o({ kind: tag("backup"), method: id.nullable() }),
  o({ kind: tag("recharge"), rule: recharge.nullable(), taxBps: quote.shape.taxBps.optional() }),
  o({ kind: tag("preview"), item, codes: z.array(promotionCode).min(1).max(2).optional() }),
  o({ kind: tag("optIn"), enabled: z.boolean() }),
  o({ kind: tag("creditStatus"), operation: id }),
  o({
    kind: tag("checkGrant"),
    code: promotionCode,
    all: tag(true).optional(),
    additional: promotionCode.optional(),
  }).refine((op) => !op.additional || (op.all && op.additional !== op.code)),
  o({ kind: tag("redeem"), code: promotionCode, expected: benefit }),
  o({ kind: tag("confirm"), consent: tag("pay-usd"), order: id }),
]);
export const checkoutAction = o({
  action: tag("checkout"),
  version: tag("checkout-1"),
  scope: id,
  revision: positive,
  expected: positive,
  operation: id,
  command,
});
export type CheckoutAction = z.infer<typeof checkoutAction>;
export const status = z.enum(["pending", "review", "paid", "declined", "cancelled"]);
export const caseState = z.enum([
  "filed",
  "pending",
  "approved",
  "submitted",
  "failed",
  "posted",
  "withdrawn",
  "denied",
]);
const returnView = o({
  order: id,
  item: quote.shape.item,
  deadline: positive,
  sequence: positive,
  amount,
  waiting: z.boolean(),
  filed: positive.optional(),
  basis: basis.optional(),
  state: z.union([caseState, z.enum(["available", "consumed"])]),
});
export type ReturnView = z.infer<typeof returnView>;
export const historyLine = o({
  order: id,
  item: quote.shape.item,
  total: positive,
  status,
  created: positive,
  captured: positive.nullable(),
  refunded: z.boolean(),
  claim: returnView.optional(),
}).refine(
  (x) =>
    (x.status === "review" || (x.status === "paid") === (x.captured !== null)) &&
    (!x.refunded || x.captured !== null),
);
export const billing = o({
  campaigns: o({
    offers: z.array(offer),
    optedIn: z.boolean(),
    nextExpiry: positive.optional(),
    last: o({
      cents: positive,
      issued: positive,
      expires: positive,
      active: z.boolean(),
    }).optional(),
  }).optional(),
  creditStatus: o({ operation: id, state: z.enum(["added", "refused"]) }).optional(),
  grantPreview: benefit.optional(),
  // Only for checkGrant with all=true. Two supplied codes, at most five plans each.
  checkedOffers: z.array(offer).min(1).max(10).optional(),
  request: returnView.optional(),
  pendingCase: returnView.optional(),
  version: tag("checkout-1"),
  scope: id,
  revision: positive,
  effective: positive,
  sequence: positive,
  receipt: positive.optional(),
  continuation: z
    .string()
    .max(1024)
    .regex(/^https:\/\/checkout\.invalid\/[A-Za-z0-9_-]+$/)
    .optional(),
  armed: z.boolean(),
  termPaused: z.boolean(),
  lifecycle: z.boolean().optional(),
  subscription: o({
    proposal: subscription.optional(),
    item: subscription,
    end: positive,
    next: subscription.nullable(),
    cancelled: z.boolean(),
    active: z.boolean(),
  }).optional(),
  profileEligible: z.boolean(),
  canAddMethod: z.boolean(),
  hosted: z.array(id).max(8).optional(),
  profile: profile.nullable(),
  currency,
  rate: positive,
  taxBps: quote.shape.taxBps,
  rates: o({ USD: tag(10000), EUR: positive, TRY: positive, GBP: positive }),
  methods: z.array(id).max(8),
  primary: id.nullable(),
  backup: id.nullable(),
  renewal: positive.nullable(),
  retryUntil: positive.nullable(),
  recharge: recharge.nullable(),
  reason: z.enum([
    "disabled",
    "retry",
    "paused",
    "method",
    "tax",
    "reapprove",
    "cap",
    "pending",
    "allowed",
  ]),
  period: positive,
  reset: positive,
  committed: amount,
  pending: amount,
  remaining: amount.nullable(),
  dispute: z.boolean(),
  inFlight: historyLine.nullable(),
  history: z.array(historyLine).max(8),
  next: positive.nullable(),
  preview: quote.optional(),
  document: o({
    quote,
    captured: positive,
    issuerPdf: z.enum(["available", "held"]).optional(),
  }).optional(),
}).refine(
  (x) =>
    x.rate === x.rates[x.currency] &&
    (!x.primary || x.methods.includes(x.primary)) &&
    (!x.backup || (x.backup !== x.primary && x.methods.includes(x.backup))) &&
    (!x.document || x.document.captured >= x.document.quote.created) &&
    (!x.inFlight || ["pending", "review"].includes(x.inFlight.status)) &&
    [x.preview, x.document?.quote].every((q) => !q || q.scope === x.scope),
);
export type Billing = z.infer<typeof billing>;
