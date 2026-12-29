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
export const prices = { One: 1000, Plus: 2000, Pro: 5000, Ultra: 10000, Max: 20000 } as const;
export const planName = z.enum(["Free", "One", "Plus", "Pro", "Ultra", "Max"]);
const threshold = z.union([z.literal(80), z.literal(100)]);
function notice(used: number) {
  if (used === 10000) return 100;
  return used >= 8000 ? 80 : null;
}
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
    w.notice === notice(w.usedBps)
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
const shape = o({
  version: z.literal("usage-1"),
  edition: o({ number: pos, weekly: z.boolean(), five: z.boolean() }).optional(),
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
});
export type Limits = z.infer<typeof shape>;
function validWindows(x: Limits) {
  const w = x.windows;
  if (
    (w.monthly && !["active", "exhausted"].includes(w.monthly.state)) ||
    (w.weekly && !["active", "exhausted"].includes(w.weekly.state))
  )
    return false;
  if (!x.active && (x.next !== "review" || w.monthly || w.weekly || w.five)) return false;
  if (x.edition && (x.plan === "Free" || (x.edition.five && !x.edition.weekly))) return false;
  if (x.active) {
    if (
      !!w.five !== (x.edition?.five ?? !["Ultra", "Max"].includes(x.plan)) ||
      !!w.weekly !== (x.edition?.weekly ?? x.plan !== "Max")
    )
      return false;
    if (!w.monthly?.reset || (w.weekly && !w.weekly.reset)) return false;
  }
  return true;
}
function validTime(x: Limits) {
  const w = x.windows;
  const at = new Date(x.asOf);
  if (
    x.daily.reset !== (Math.floor(x.asOf / 86400000) + 1) * 86400000 ||
    x.monthly.reset !== Date.UTC(at.getUTCFullYear(), at.getUTCMonth() + 1, 1)
  )
    return false;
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
  return true;
}
function validFunding(x: Limits, anyLimit: boolean, credits: number) {
  if (x.next === "included" && anyLimit) return false;
  if (["purchased", "mixed", "promotion", "goodwill", "stop"].includes(x.next) && !anyLimit)
    return false;
  if ((x.next === "promotion" || x.next === "goodwill") && !x.balances[x.next]) return false;
  if (
    x.next === "stop" &&
    (credits >= 24 ||
      (x.extra &&
        x.extraReason !== "order" &&
        x.balances.purchased >= 24 - credits &&
        (x.daily.remaining ?? Infinity) >= 24 - credits))
  )
    return false;
  return true;
}
function validCredits(x: Limits, credits: number) {
  if (x.next === "mixed" && (!credits || credits >= 24 || x.extraState !== "allowed")) return false;
  if ((x.next === "promotion" || x.next === "goodwill") && credits < 24) return false;
  if (x.next === "purchased" && credits) return false;
  return true;
}
function extraReason(x: Limits, credits: number) {
  if (!x.extra) return null;
  if (!x.active) return "expired";
  if (x.safety === "review") return "review";
  const minimum = x.next === "mixed" ? 24 - credits : 24;
  if ((x.daily.remaining ?? Infinity) < minimum) return "daily";
  if (x.extraReason === "order" && x.balances.purchased > 0) return "order";
  return x.balances.purchased < minimum ? "balance" : null;
}
function fallbackReason(x: Limits, anyLimit: boolean) {
  if (!x.fallback) return null;
  if (x.plan !== "Free") return "plan";
  if (x.extraState !== "allowed") return "extra";
  if ((x.monthly.remaining ?? 0) < 24) return "monthly";
  if (anyLimit) return "exhausted";
  return x.next === "wait" ? "pending" : null;
}
function permission(enabled: boolean, reason: string | null) {
  if (!enabled) return "disabled";
  return reason ? "blocked" : "allowed";
}
function expectedActions(x: Limits) {
  if (x.next === "review") {
    if (x.safety === "review") return ["support"];
    return x.active ? ["wait", "review-spending"] : ["plan"];
  }
  if (x.next === "wait") return ["wait"];
  if (x.next === "stop") return ["wait", "review-spending", ...(x.plan === "Max" ? [] : ["plan"])];
  return ["continue"];
}
function validNext(x: Limits, anyLimit: boolean) {
  const w = x.windows;
  if (x.safety === "review" && x.next !== "review") return false;
  if (x.next === "wait" && ![w.monthly, w.weekly, w.five].some((v) => v?.pending)) return false;
  if (w.five?.state === "uncertain" && x.safety === "clear" && x.next !== "wait") return false;
  if (x.next === "review" && x.active && x.safety !== "review" && !anyLimit) return false;
  return x.next !== "purchased" || x.extraState === "allowed";
}
export const limits = shape.refine((x) => {
  const w = x.windows;
  const anyLimit = [w.monthly, w.weekly, w.five].some((v) => v?.state === "exhausted");
  const credits = x.balances.promotion + x.balances.goodwill;
  const extra = extraReason(x, credits);
  const fallback = fallbackReason(x, anyLimit);
  return (
    validTime(x) &&
    validWindows(x) &&
    validNext(x, anyLimit) &&
    validFunding(x, anyLimit, credits) &&
    validCredits(x, credits) &&
    (!x.fallback || !!x.monthly.limitUSD) &&
    x.extraReason === extra &&
    x.extraState === permission(x.extra, extra) &&
    x.fallbackReason === fallback &&
    x.fallbackState === permission(x.fallback, fallback) &&
    JSON.stringify(x.actions) === JSON.stringify(expectedActions(x))
  );
});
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
