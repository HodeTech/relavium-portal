import { type Limits, limits } from "@portal/contracts/access";
import { ordered } from "./funds.ts";
import { type Book, current, requireThat } from "./model.ts";
import { periods, windows } from "./windows.ts";

type Interval = ReturnType<typeof windows>["monthly"];
function interval(w: Interval, first: boolean): Limits["windows"]["monthly"] {
  const usedBps = Math.floor((w.used * 10000) / w.limit);
  return {
    state:
      w.reset === null ? (first ? "first" : "next") : usedBps === 10000 ? "exhausted" : "active",
    reset: w.reset,
    pending: w.held > 0,
    usedBps,
    notice: usedBps === 10000 ? 100 : usedBps >= 8000 ? 80 : null,
  };
}
export function project(b: Book, scope: string, now: number): Limits {
  requireThat(b.at <= now, "clock");
  const t = current(b),
    w = windows(b, now),
    p = b.policy,
    totals = periods(b, now);
  const lots = ordered(b, now);
  const balances = { purchased: 0, promotion: 0, goodwill: 0 };
  for (const l of lots) balances[l.source] += l.free;
  const extraState = !p.extra ? "disabled" : totals.daily.remaining === 0 ? "blocked" : "allowed";
  const fallbackState = !p.fallback
    ? "disabled"
    : t.plan !== "Free" || extraState !== "allowed" || totals.monthly.remaining === 0
      ? "blocked"
      : "allowed";
  function next(): Limits["next"] {
    if (b.incident) return "review";
    if (w.uncertain) return "wait";
    if (!w.exhausted) return w.available > 0 ? "included" : "wait";
    const [lot, other] = lots;
    if (!lot || (lot.source === "purchased" && extraState !== "allowed")) return "stop";
    if (other && other.issued === lot.issued && other.expires === lot.expires) return "review";
    return lot.source;
  }
  const funding = next();
  const actions =
    funding === "review"
      ? ["support", "byok"]
      : funding === "wait"
        ? ["wait", "byok"]
        : funding === "stop"
          ? ["wait", "review-spending", "plan", "byok"]
          : ["continue", "byok"];
  return limits.parse({
    version: "usage-1",
    scope,
    term: t.id,
    plan: t.plan,
    asOf: now,
    sequence: b.seq,
    revision: p.revision,
    effectiveAt: p.at || t.anchor,
    extra: p.extra,
    fallback: p.fallback,
    extraState,
    fallbackState,
    next: funding,
    actions,
    unit: "tenthMicroUSD",
    payments: "pilot-2-fixture",
    daily: { limitUSD: p.daily, ...totals.daily },
    monthly: { limitUSD: p.monthly, ...totals.monthly },
    safety: b.incident ? "review" : "clear",
    balances,
    windows: {
      monthly: interval(w.monthly, false),
      weekly: w.weekly && interval(w.weekly, false),
      five: w.uncertain
        ? { state: "uncertain", usedBps: null, reset: null, notice: null, pending: true }
        : w.five && interval(w.five, t.short === undefined),
    },
  });
}
