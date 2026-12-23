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
  "mixed",
  "wait",
  "stop",
  "review",
]);
export const limits = o({
  version: z.literal("usage-1"),
  scope: z.uuid(),
  plan: planName,
  term: z.string().regex(/^[a-z][a-z0-9-]{0,63}$/),
  sequence: pos,
  asOf: pos,
  refreshAt: pos,
  lookup: o({
    until: pos,
    operation: z.string().regex(/^[a-z][a-z0-9-]{0,63}$/),
    attempt: z.string().regex(/^[a-z][a-z0-9-]{0,63}$/),
  }).nullable(),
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
  extraReason: z.enum(["expired", "review", "daily", "order", "balance"]).nullable(),
  fallbackState: state,
  fallbackReason: z.enum(["plan", "extra", "monthly", "exhausted", "pending"]).nullable(),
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
  if (
    (w.monthly && !["active", "exhausted"].includes(w.monthly.state)) ||
    (w.weekly && !["active", "exhausted"].includes(w.weekly.state))
  )
    return false;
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
    (w.five?.state === "uncertain") !== !!x.lookup ||
    (x.lookup && (x.lookup.until < x.refreshAt || x.lookup.until > x.asOf + 18000000)) ||
    x.refreshAt <= x.asOf ||
    x.effectiveAt > x.asOf ||
    [w.five?.reset, w.weekly?.reset, w.monthly?.reset, x.daily.reset, x.monthly.reset].some(
      (v) => v != null && v < x.refreshAt,
    )
  )
    return false;
  if (x.fallback && !x.monthly.limitUSD) return false;
  const applicable = [w.monthly, w.weekly, w.five];
  const anyLimit = applicable.some((v) => v?.state === "exhausted");
  if (x.next === "wait" && !applicable.some((v) => v?.pending)) return false;
  if (w.five?.state === "uncertain" && x.safety === "clear" && x.next !== "wait") return false;
  if (x.next === "included" && anyLimit) return false;
  if (["purchased", "mixed", "promotion", "goodwill", "stop"].includes(x.next) && !anyLimit)
    return false;
  if ((x.next === "promotion" || x.next === "goodwill") && !x.balances[x.next]) return false;
  const credits = x.balances.promotion + x.balances.goodwill;
  if (
    x.next === "stop" &&
    (credits >= 24 ||
      (x.extra &&
        x.extraReason !== "order" &&
        x.balances.purchased >= 24 - credits &&
        (x.daily.remaining ?? Infinity) >= 24 - credits))
  )
    return false;
  if (x.next === "review" && x.active && x.safety !== "review" && !anyLimit) return false;
  if (x.next === "mixed" && (!credits || credits >= 24 || x.extraState !== "allowed")) return false;
  if ((x.next === "promotion" || x.next === "goodwill") && credits < 24) return false;
  if (x.next === "purchased" && credits) return false;
  const minimum = x.next === "mixed" ? 24 - credits : 24;
  const extra = !x.extra
    ? null
    : !x.active
      ? "expired"
      : x.safety === "review"
        ? "review"
        : (x.daily.remaining ?? Infinity) < minimum
          ? "daily"
          : x.extraReason === "order" && x.balances.purchased > 0
            ? "order"
            : x.balances.purchased < minimum
              ? "balance"
              : null;
  if (
    x.extraReason !== extra ||
    x.extraState !== (!x.extra ? "disabled" : extra ? "blocked" : "allowed")
  )
    return false;
  const fallback = !x.fallback
    ? null
    : x.plan !== "Free"
      ? "plan"
      : x.extraState !== "allowed"
        ? "extra"
        : (x.monthly.remaining ?? 0) < 24
          ? "monthly"
          : anyLimit
            ? "exhausted"
            : x.next === "wait"
              ? "pending"
              : null;
  if (
    x.fallbackReason !== fallback ||
    x.fallbackState !== (!x.fallback ? "disabled" : fallback ? "blocked" : "allowed")
  )
    return false;
  if (x.next === "purchased" && x.extraState !== "allowed") return false;
  const expected =
    x.next === "review"
      ? x.safety === "review"
        ? ["support"]
        : !x.active
          ? ["plan"]
          : ["wait", "review-spending"]
      : x.next === "wait"
        ? ["wait"]
        : x.next === "stop"
          ? ["wait", "review-spending", ...(x.plan === "Max" ? [] : ["plan"])]
          : ["continue"];
  return JSON.stringify(x.actions) === JSON.stringify(expected);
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
        ((l.asOf < previous.refreshAt &&
          JSON.stringify({ ...l, asOf: previous.asOf }) !== JSON.stringify(previous)) ||
          (!previous.active && l.active) ||
          (previous.active &&
            !l.active &&
            l.asOf < (previous.windows.monthly?.reset ?? Infinity)) ||
          (l.active &&
            (["five", "weekly", "monthly"] as const).some((k) => {
              const old = previous.windows[k],
                next = l.windows[k];
              const reset = old?.reset ?? (k === "five" ? previous.lookup?.until : undefined);
              if (!reset || l.asOf < reset)
                return (
                  JSON.stringify(old) !== JSON.stringify(next) ||
                  (k === "five" && JSON.stringify(previous.lookup) !== JSON.stringify(l.lookup))
                );
              // With no entry, time can only clear settled usage. It cannot start a five-hour window.
              return (
                next?.usedBps !== 0 ||
                (k === "five" &&
                  next.state !== (previous.lookup ? "first" : "next") &&
                  !(previous.lookup && next.state === "next"))
              );
            })) ||
          l.safety !== previous.safety ||
          l.balances.purchased !== previous.balances.purchased ||
          l.balances.promotion > previous.balances.promotion ||
          l.balances.goodwill > previous.balances.goodwill ||
          (["daily", "monthly"] as const).some(
            (k) =>
              l[k].pending !== previous[k].pending ||
              l[k].paid !== (l.asOf < previous[k].reset ? previous[k].paid : 0),
          ))))
  )
    return "stale";
  return l;
}
