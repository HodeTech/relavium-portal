import { z } from "zod";
import { planName } from "./limits.ts";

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

export const prices = { One: 1000, Plus: 2000, Pro: 5000, Ultra: 10000, Max: 20000 } as const;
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
export const quote = o({
  id,
  scope: id,
  revision: positive,
  policy: tag("individual-1"),
  term: z.string().max(64),
  method: id,
  item: z.union([item, o({ kind: tag("automatic"), cents: purchase })]),
  profile,
  created: positive,
  expires: positive,
  currency: tag("USD"),
  principal: positive,
  taxBps: amount.max(10000),
  rounding: z.int().min(-5000).max(5000),
  total: positive,
});
export type Quote = z.infer<typeof quote>;
// Exact basis in 1/10000 cent. Round collection once, retaining the signed delta.
export function charge(item: Quote["item"], taxBps: number) {
  const principal =
    item.kind === "subscription" ? prices[item.plan] * (item.months === 12 ? 10 : 1) : item.cents;
  const raw = principal * (10000 + taxBps);
  if (!Number.isSafeInteger(raw) || raw < 0) throw new Error("precision");
  const floor = Math.floor(raw / 10000),
    tail = raw % 10000;
  const total = floor + Number(tail > 5000 || (tail === 5000 && floor % 2 === 1));
  return { principal, total, taxBps, rounding: total * 10000 - raw };
}
export const command = z.discriminatedUnion("kind", [
  o({ kind: tag("status") }),
  o({ kind: tag("read"), before: positive.optional() }),
  o({ kind: tag("document"), order: id }),
  o({ kind: tag("profile"), profile }),
  o({ kind: tag("save") }),
  o({ kind: tag("default"), method: id }),
  o({ kind: tag("remove"), method: id }),
  o({ kind: tag("backup"), method: id.nullable() }),
  o({ kind: tag("recharge"), rule: recharge.nullable(), taxBps: quote.shape.taxBps.optional() }),
  o({ kind: tag("preview"), item }),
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
export const historyLine = o({
  order: id,
  item: quote.shape.item,
  total: positive,
  status,
  created: positive,
  captured: positive.nullable(),
  refunded: z.boolean(),
});
export const billing = o({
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
  reason: z.enum(["disabled", "retry", "paused", "method", "tax", "cap", "pending", "allowed"]),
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
}).refine((x) => [x.preview, x.document?.quote].every((q) => !q || q.scope === x.scope));
export type Billing = z.infer<typeof billing>;
