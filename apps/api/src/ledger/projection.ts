import { type Limits, limits } from "@portal/contracts/access";
import { allocate, ordered } from "./funds.ts";
import { type Book, current, Denied, requireThat } from "./model.ts";
import { periods, shortMs, valid, windows } from "./windows.ts";

type Interval = ReturnType<typeof windows>["monthly"];
function windowState(w: Interval, first: boolean, used: number) {
  if (w.reset === null) return first ? "first" : "next";
  return used === 10000 ? "exhausted" : "active";
}
function notice(used: number) {
  if (used === 10000) return 100;
  return used >= 8000 ? 80 : null;
}
function permission(enabled: boolean, reason: string | null) {
  if (!enabled) return "disabled";
  return reason ? "blocked" : "allowed";
}
function actionsFor(
  funding: Limits["next"],
  review: boolean,
  active: boolean,
  plan: Limits["plan"],
) {
  if (funding === "review") {
    if (review) return ["support"];
    return active ? ["wait", "review-spending"] : ["plan"];
  }
  if (funding === "wait") return ["wait"];
  if (funding === "stop") return ["wait", "review-spending", ...(plan === "Max" ? [] : ["plan"])];
  return ["continue"];
}
function interval(w: Interval, first: boolean): Limits["windows"]["monthly"] {
  const usedBps = w.limit ? Math.min(10000, Math.floor((w.used * 10000) / w.limit)) : 10000;
  return {
    state: windowState(w, first, usedBps),
    reset: w.reset,
    pending: w.held > 0,
    usedBps,
    notice: notice(usedBps),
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
  // Probe the minimum nonzero charge with the same allocator as a real hold.
  function minimum(candidates: typeof lots) {
    try {
      return allocate(candidates, 24);
    } catch (e) {
      if (!(e instanceof Denied)) throw e;
      return e.message === "tie" ? "order" : "balance";
    }
  }
  const paid = minimum(lots.filter((l) => l.source === "purchased"));
  const includedGone = w?.exhausted && !w.uncertain;
  const parts = includedGone
    ? minimum(lots.filter((l) => p.extra || l.source !== "purchased"))
    : "balance";
  const cash =
    typeof parts === "string"
      ? 0
      : parts.reduce(
          (v, part) => v + (b.lots.get(part.lot)?.source === "purchased" ? part.amount : 0),
          0,
        );
  const mixed = cash > 0 && cash < 24;
  function extraBlock(): Limits["extraReason"] {
    if (!p.extra) return null;
    if (!w) return "expired";
    if (b.incident) return "review";
    if ((totals.daily.remaining ?? Infinity) < (mixed ? cash : 24)) return "daily";
    return !mixed && typeof paid === "string" ? paid : null;
  }
  const extraReason = extraBlock();
  const extraState = permission(p.extra, extraReason);
  function fallbackBlock(): Limits["fallbackReason"] {
    if (!p.fallback) return null;
    if (t.plan !== "Free") return "plan";
    if (extraState !== "allowed") return "extra";
    if ((totals.monthly.remaining ?? 0) < 24) return "monthly";
    if (w?.exhausted) return "exhausted";
    if (!w?.available || w.uncertain) return "pending";
    return null;
  }
  const fallbackReason = fallbackBlock();
  const fallbackState = permission(p.fallback, fallbackReason);
  function next(): Limits["next"] {
    if (b.incident || !w) return "review";
    if (w.uncertain) return "wait";
    if (!w.exhausted) return w.available > 0 ? "included" : "wait";
    if (typeof parts === "string") return parts === "order" ? "review" : "stop";
    if (cash > (totals.daily.remaining ?? Infinity)) return "stop";
    return mixed ? "mixed" : (lots[0]?.source ?? "stop");
  }
  const funding = next();
  const unknown = w?.uncertain;
  const refreshAt = Math.min(
    totals.daily.reset,
    totals.monthly.reset,
    w?.monthly.reset ?? Infinity,
    w?.weekly?.reset ?? Infinity,
    w?.five?.reset ?? Infinity,
    unknown?.service !== undefined ? unknown.service + shortMs + t.paused : Infinity,
    lots[0]?.expires ?? Infinity,
  );
  // Only the host can offer a compatible local BYOK connection.
  const actions = actionsFor(funding, !!b.incident, !!w, t.plan);
  return limits.parse({
    version: "usage-1",
    scope,
    term: t.id,
    plan: t.plan,
    ...(t.release
      ? {
          edition: {
            number: t.release.number,
            weekly: t.release.terms.week !== null,
            five: t.release.terms.short !== null,
          },
        }
      : {}),
    asOf: now,
    refreshAt,
    lookup: unknown
      ? {
          operation: unknown.request.operation,
          attempt: unknown.request.attempt,
          until: (unknown.service ?? now) + shortMs + t.paused,
        }
      : null,
    sequence: b.seq,
    revision: p.revision,
    effectiveAt: p.at || t.anchor,
    extra: p.extra,
    fallback: p.fallback,
    extraState,
    extraReason,
    fallbackState,
    fallbackReason,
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
