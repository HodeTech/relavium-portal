import { type Limits, limits } from "@portal/contracts/access";
import { ordered } from "./funds.ts";
import { type Book, current, requireThat } from "./model.ts";
import { periods, valid, windows } from "./windows.ts";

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
    w = valid(t, now) ? windows(b, now) : null,
    p = b.policy,
    totals = periods(b, now);
  const lots = ordered(b, now);
  const balances = { purchased: 0, promotion: 0, goodwill: 0 };
  for (const l of lots) balances[l.source] += l.free;
  const extraState = !p.extra
    ? "disabled"
    : !w || b.incident || (totals.daily.remaining ?? Infinity) < 24 || balances.purchased < 24
      ? "blocked"
      : "allowed";
  const fallbackState = !p.fallback
    ? "disabled"
    : t.plan !== "Free" ||
        extraState !== "allowed" ||
        (totals.monthly.remaining ?? 0) < 24 ||
        !w ||
        w.exhausted ||
        w.uncertain
      ? "blocked"
      : "allowed";
  function next(): Limits["next"] {
    if (b.incident || !w) return "review";
    if (w.uncertain) return "wait";
    if (!w.exhausted) return w.available > 0 ? "included" : "wait";
    // A provider micro-USD is the smallest possible nonzero charge.
    let needed = 24;
    for (const [index, lot] of lots.entries()) {
      const following = lots[index + 1];
      if (lot.source === "purchased" && !p.extra) return "stop";
      if (following?.expires === lot.expires && following.issued === lot.issued) return "review";
      if (lot.source === "purchased") {
        if ((totals.daily.remaining ?? Infinity) < needed) return "stop";
      }
      needed -= lot.free;
      if (needed <= 0) return lots[0]?.source ?? "stop";
    }
    return "stop";
  }
  const funding = next();
  // Only the host can offer a compatible local BYOK connection.
  const actions =
    funding === "review"
      ? ["support"]
      : funding === "wait"
        ? ["wait"]
        : funding === "stop"
          ? ["wait", "review-spending", ...(t.plan === "Max" ? [] : ["plan"])]
          : ["continue"];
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
    active: !!w,
    windows: !w
      ? { monthly: null, weekly: null, five: null }
      : {
          monthly: interval(w.monthly, false),
          weekly: w.weekly && interval(w.weekly, false),
          five: w.uncertain
            ? { state: "uncertain", usedBps: null, reset: null, notice: null, pending: true }
            : w.five && interval(w.five, t.short === undefined),
        },
  });
}
