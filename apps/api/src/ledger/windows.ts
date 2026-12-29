import {
  type Attempt,
  type Book,
  current,
  day,
  exact,
  open,
  type Plan,
  requireThat,
  type Term,
} from "./model.ts";

// Integer provider micro-USD. A missing ceiling never participates in a minimum.
export const ceilings: Record<Plan, [number, number | null, number | null]> = {
  Free: [500000, 125000, 18750],
  One: [5000000, 1500000, 300000],
  Plus: [10000000, 3500000, 875000],
  Pro: [25000000, 10000000, 3500000],
  Ultra: [50000000, 25000000, null],
  Max: [100000000, null, null],
};
// Half the monthly list price in whole provider micro-USD. Never admit a
// fractional unit above the approved share, including on a very small plan.
export function termCeilings(t: Term): [number, number | null, number | null] {
  if (!t.release) return ceilings[t.plan];
  const { monthly, week, short } = t.release.terms;
  const month = monthly * 5000;
  const weekly = week === null ? null : (month * week) / 100;
  return [
    month,
    weekly,
    weekly === null || short === null ? null : Math.floor((weekly * short) / 100),
  ];
}
// Pin precision to the term, never to a late callback that sets its first
// short interval. New clocks use UTC seconds. Keep raw dispatch times for proof.
export function clock(b: Book, at: number, term?: Term) {
  if (!b.individual || (term && b.legacyClocks.has(term.id))) return at;
  return at - (at % 1000);
}
export function anniversary(anchor: number, n: number) {
  const d = new Date(anchor);
  const date = d.getUTCDate();
  d.setUTCMonth(d.getUTCMonth() + n + 1, 0);
  d.setUTCDate(Math.min(date, d.getUTCDate()));
  return d.getTime();
}
export function valid(t: Term, now: number) {
  const at = now - t.paused;
  return at >= t.anchor && (t.plan === "Free" || at < anniversary(t.anchor, t.months));
}
export function monthStart(t: Term, at: number) {
  const d = new Date(at),
    start = new Date(t.anchor);
  const n =
    12 * (d.getUTCFullYear() - start.getUTCFullYear()) + d.getUTCMonth() - start.getUTCMonth();
  return at < anniversary(t.anchor, n) ? n - 1 : n;
}
export const shortMs = 5 * 3600000;
export function shortStart(t: Term, at: number) {
  return t.short !== undefined && at < t.short + shortMs ? t.short : undefined;
}
export function included(a: Attempt) {
  return a.parts.length === 0;
}
export function windows(b: Book, now: number, except?: Attempt) {
  const t = current(b),
    at = now - t.paused;
  requireThat(valid(t, now), "term");
  const [month, week, short] = termCeilings(t);
  const m = monthStart(t, at);
  const w = t.anchor + Math.floor((at - t.anchor) / (7 * day)) * 7 * day;
  const h = shortStart(t, at);
  const sameHistory = (a: Attempt) =>
    t.plan === "Free" ? b.freeTerms.has(a.term) : a.term === t.id;
  function window(limit: number, start: number | undefined, end: number | undefined) {
    let used = 0,
      held = 0;
    for (const a of b.attempts.values()) {
      if (a === except || !sameHistory(a) || !included(a)) continue;
      if (a.service !== undefined && (start === undefined || a.service < start)) continue;
      if (open(a)) held += a.maximum;
      else used += a.actual?.provider ?? 0;
    }
    return {
      limit,
      used: exact(used),
      held: exact(held),
      remaining: Math.max(0, limit - used - held),
      reset: end === undefined ? null : end + t.paused,
    };
  }
  const uncertain = Array.from(b.attempts.values()).find(
    (a) =>
      sameHistory(a) &&
      a.status === "unknown" &&
      included(a) &&
      short &&
      h === undefined &&
      a.service !== undefined &&
      a.service + shortMs > at &&
      (t.short === undefined || a.service >= t.short + shortMs),
  );
  const monthly = window(month, anniversary(t.anchor, m), anniversary(t.anchor, m + 1));
  const weekly = week ? window(week, w, w + 7 * day) : null;
  const shortEnd = h === undefined ? undefined : h + shortMs;
  const five = short !== null ? window(short, h, shortEnd) : null;
  const applicable = [monthly, weekly, five].filter((x) => x !== null);
  return {
    monthly,
    weekly,
    five,
    uncertain,
    exhausted: applicable.some((x) => x.used >= x.limit),
    available: Math.min(...applicable.map((x) => x.remaining)),
  };
}
function purchased(b: Book, a: Attempt, held: boolean) {
  let amount = 0;
  for (const p of held ? a.parts : (a.actual?.parts ?? [])) {
    if (b.lots.get(p.lot)?.source === "purchased") amount += p.amount;
  }
  return amount;
}
export function periods(b: Book, now: number, except?: Attempt) {
  const date = new Date(now);
  const today = Math.floor(now / day) * day,
    month = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1);
  function period(start: number, reset: number, cap: string | null, fallback: boolean) {
    let paid = 0,
      pending = 0;
    for (const a of b.attempts.values()) {
      if (a === except || (fallback && a.request.route.mode !== "fallback")) continue;
      const held = open(a);
      if (!held && (a.candidate ?? 0) < start) continue;
      const amount = purchased(b, a, held);
      if (held) pending += amount;
      else paid += amount;
    }
    exact(paid + pending);
    return {
      paid,
      pending,
      reset,
      remaining:
        cap === null ? null : Math.max(0, Number(cap.replace(".", "")) * 10 - paid - pending),
    };
  }
  return {
    daily: period(today, today + day, b.policy.daily, false),
    monthly: period(
      month,
      Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1),
      b.policy.monthly,
      true,
    ),
  };
}
