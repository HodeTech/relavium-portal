import { z } from "zod";

const o = z.strictObject;
const n = z.int().nonnegative();
const pos = z.int().positive();
const usd = z
  .string()
  .regex(/^(0|[1-9]\d{0,6})\.\d{6}$/)
  .refine((x) => x !== "0.000000");
export const preference = z.discriminatedUnion("control", [
  o({ control: z.literal("extra"), enabled: z.boolean() }),
  o({ control: z.literal("daily"), capUSD: usd.nullable() }),
  o({ control: z.literal("fallback"), enabled: z.boolean(), monthlyUSD: usd.nullable() }).refine(
    (x) => !x.enabled || !!x.monthlyUSD,
  ),
]);
export const planName = z.enum(["Free", "One", "Plus", "Pro", "Ultra", "Max"]);
const threshold = z.union([z.literal(80), z.literal(100)]);
const interval = o({
  state: z.enum(["first", "next", "active", "uncertain", "exhausted"]),
  usedBps: n.max(10000).nullable(),
  reset: pos.nullable(),
  pending: z.boolean(),
  notice: threshold.nullable(),
}).refine((w) => {
  if (w.state === "uncertain")
    return w.reset === null && w.usedBps === null && w.notice === null && w.pending;
  if (w.state === "first" || w.state === "next")
    return w.reset === null && w.usedBps === 0 && w.notice === null;
  return (
    w.reset !== null &&
    w.usedBps !== null &&
    (w.state === "exhausted") === (w.usedBps === 10000) &&
    w.notice === (w.usedBps === 10000 ? 100 : w.usedBps >= 8000 ? 80 : null)
  );
});
const cap = o({
  limitUSD: usd.nullable(),
  paid: n,
  pending: n,
  reset: pos,
  remaining: n.nullable(),
}).refine((c) =>
  c.limitUSD === null
    ? c.remaining === null
    : c.remaining === Math.max(0, Number(c.limitUSD.replace(".", "")) * 10 - c.paid - c.pending),
);
const state = z.enum(["allowed", "disabled", "blocked"]);
const windows = o({
  monthly: interval.nullable(),
  weekly: interval.nullable(),
  five: interval.nullable(),
});
const category = z.enum([
  "included",
  "goodwill",
  "promotion",
  "purchased",
  "wait",
  "stop",
  "review",
]);
export const limits = o({
  version: z.literal("usage-1"),
  scope: z.uuid(),
  plan: planName,
  term: z.string().min(1).max(64),
  sequence: pos,
  asOf: pos,
  windows,
  active: z.boolean(),
  next: category,
  actions: z
    .array(z.enum(["wait", "review-spending", "plan", "byok", "support", "continue"]))
    .max(6),
  unit: z.literal("tenthMicroUSD"),
  revision: pos,
  effectiveAt: pos,
  extra: z.boolean(),
  fallback: z.boolean(),
  extraState: state,
  fallbackState: state,
  daily: cap,
  monthly: cap,
  balances: o({ purchased: n, goodwill: n, promotion: n }),
  safety: z.enum(["clear", "review"]),
  payments: z.literal("pilot-2-fixture"),
}).refine((x) => {
  const w = x.windows;
  const at = new Date(x.asOf);
  if (
    x.daily.reset !== (Math.floor(x.asOf / 86400000) + 1) * 86400000 ||
    x.monthly.reset !== Date.UTC(at.getUTCFullYear(), at.getUTCMonth() + 1, 1)
  )
    return false;
  if (x.safety === "review" && x.next !== "review") return false;
  if (!x.active && (x.next !== "review" || w.monthly || w.weekly || w.five)) return false;
  if (x.active) {
    if (
      (w.five === null) !== ["Ultra", "Max"].includes(x.plan) ||
      (w.weekly === null) !== (x.plan === "Max")
    )
      return false;
    if (!w.monthly?.reset || (w.weekly && !w.weekly.reset)) return false;
  }
  if (
    x.effectiveAt > x.asOf ||
    [w.five?.reset, w.weekly?.reset, w.monthly?.reset, x.daily.reset, x.monthly.reset].some(
      (v) => v != null && v <= x.asOf,
    )
  )
    return false;
  if (x.fallback && !x.monthly.limitUSD) return false;
  if (
    x.extraState !==
    (!x.extra
      ? "disabled"
      : !x.active ||
          x.safety === "review" ||
          (x.daily.remaining ?? Infinity) < 24 ||
          x.balances.purchased < 24
        ? "blocked"
        : "allowed")
  )
    return false;
  if (
    x.fallbackState !==
    (!x.fallback
      ? "disabled"
      : x.plan !== "Free" ||
          x.extraState !== "allowed" ||
          (x.monthly.remaining ?? 0) < 24 ||
          !w.monthly ||
          [w.monthly, w.weekly, w.five].some(
            (v) => v?.state === "exhausted" || v?.state === "uncertain",
          )
        ? "blocked"
        : "allowed")
  )
    return false;
  const anyLimit = [w.monthly, w.weekly, w.five].some((v) => v?.state === "exhausted");
  if (x.next === "included" && (anyLimit || w.five?.state === "uncertain")) return false;
  if (["purchased", "promotion", "goodwill"].includes(x.next) && !anyLimit) return false;
  if (x.next === "purchased" && x.extraState !== "allowed") return false;
  if (
    x.actions.includes("continue") !==
    ["purchased", "promotion", "goodwill", "included"].includes(x.next)
  )
    return false;
  return !(x.plan === "Max" && x.actions.includes("plan"));
});
export type Limits = z.infer<typeof limits>;
export function readLimits(value: unknown, scope: string, previous?: Limits) {
  const result = limits.safeParse(value);
  if (!result.success) return "unsupported";
  const l = result.data;
  if (l.scope !== scope || (previous && previous.scope !== scope)) return "denied";
  const saved = (v: Limits) => [
    v.extra,
    v.fallback,
    v.daily.limitUSD,
    v.monthly.limitUSD,
    v.effectiveAt,
  ];
  if (
    previous &&
    ((previous.revision === l.revision &&
      JSON.stringify(saved(previous)) !== JSON.stringify(saved(l))) ||
      (previous.sequence === l.sequence &&
        (previous.revision !== l.revision || previous.plan !== l.plan || previous.term !== l.term)))
  )
    return "stale";
  if (
    previous &&
    (l.sequence < previous.sequence ||
      l.asOf < previous.asOf ||
      l.revision < previous.revision ||
      (l.sequence === previous.sequence &&
        l.asOf === previous.asOf &&
        JSON.stringify(l) !== JSON.stringify(previous)))
  )
    return "stale";
  return l;
}
