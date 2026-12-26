import type { Attempt, Book, Input } from "./model.ts";
import { day, exact, once, open, requireThat } from "./model.ts";

// Provider exposure is independent of the funding chosen by the customer.
export function exposure(b: Book, now: number) {
  const start = Math.floor(now / day) * day;
  let held = 0,
    confirmed = 0;
  for (const a of b.attempts.values()) {
    if (open(a)) held += a.maximum;
    else if (a.actual && a.candidate !== undefined && a.candidate >= start)
      confirmed += a.actual.provider;
  }
  return { held: exact(held), confirmed: exact(confirmed), total: exact(confirmed + held) };
}
// Shadow comparisons only. The reservation about to be sent already contributes
// to daily exposure, but it cannot prove that an earlier call made no progress.
export function observe(b: Book, series: string | undefined, now: number) {
  const account = exposure(b, now);
  if (!series) return { account };
  function sample(duration: number, count: number, threshold: number) {
    let attempts = 0,
      cost = 0,
      failures = 0;
    for (const a of b.attempts.values()) {
      if (
        a.request.series !== series ||
        a.candidate === undefined ||
        a.candidate <= now - duration ||
        a.candidate > now ||
        (a.status !== "sent" && a.status !== "settled")
      )
        continue;
      attempts++;
      cost += a.actual?.provider ?? a.maximum;
      if (a.settlement?.outcome === "failure") failures++;
    }
    // Only confirmed failures corroborate a stall in this synthetic profile.
    // A successful, cancelled or unfinished attempt cannot stand in for one.
    return {
      attempts,
      cost: exact(cost),
      failures,
      candidate: attempts >= count && cost >= threshold && attempts === failures,
    };
  }
  return { account, sensitive: sample(60000, 5, 250000), selective: sample(120000, 10, 1000000) };
}

// Only the private evidence producer can request this scenario. The test
// threshold and repeated series are not a production safety policy.
export function intervene(b: Book, c: Input<"isolate" | "release">, at: number) {
  if (c.type === "release") {
    requireThat(b.incident === c.incident);
    if (c.reason === "loop-stopped")
      requireThat(
        !Array.from(b.attempts.values()).some(
          (a) =>
            (b.guards ? open(a) : a.status === "reserved") && a.request.series === b.isolatedLoop,
        ),
        "queued",
      );
    b.incident = null;
    b.isolatedLoop = null;
    return { closed: c.incident, reason: c.reason };
  }
  const today = Math.floor(at / day) * day;
  requireThat(!b.incident && new Set(c.evidence).size === 3, "evidence");
  let implicated = 0;
  for (const ref of c.evidence) {
    const a = b.attempts.get(ref);
    requireThat(
      a &&
        a.request.series === c.loop &&
        a.candidate !== undefined &&
        a.candidate >= today &&
        (a.status === "sent" || a.status === "settled"),
      "evidence",
    );
    implicated += a.actual?.provider ?? a.maximum;
    once(b.reviewed, ref);
  }
  const amount = exposure(b, at);
  // Keep legacy account-wide decisions replayable. New evidence must fund its own threshold.
  requireThat((b.individual ? exact(implicated) : amount.total) >= 30000, "exposure");
  once(b.origins, `incident/${c.incident}`);
  b.incident = c.incident;
  b.isolatedLoop = c.loop;
  return { escalate: c.incident, amount };
}

// A grant split can consume a fraction of one micro-USD of provider cost.
// Count 24 parts per micro-USD so even a single account unit is attributable.
export function allocation(b: Book, a: Attempt) {
  if (!a.actual || a.candidate === undefined) return;
  const sums = { free: 0, subscription: 0, purchased: 0, promotion: 0, goodwill: 0 };
  if (!a.parts.length) sums[a.plan === "Free" ? "free" : "subscription"] = a.actual.provider * 24;
  for (const p of a.actual.parts) {
    const l = b.lots.get(p.lot);
    requireThat(l);
    sums[l.source] += p.amount;
  }
  requireThat(Object.values(sums).reduce((sum, x) => sum + x, 0) === a.actual.provider * 24);
  return { at: a.candidate, ...sums };
}
function portfolioAlert(spent: number, target: number) {
  if (spent > target) return "exceeded";
  if (spent === target) return "reached";
  return spent >= target * 0.8 ? "approaching" : "normal";
}
export function portfolio(
  sums: Record<"free" | "subscription" | "purchased" | "promotion" | "goodwill", number>,
  now: number,
) {
  const date = new Date(now);
  const start = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1);
  const end = Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1);
  for (const value of Object.values(sums)) exact(value);
  const target = 500000000 * 24;
  const projected = exact(Math.round(sums.free * ((end - start) / Math.max(day, now - start))));
  const alert = portfolioAlert(sums.free, target);
  return {
    version: "portfolio-1" as const,
    start,
    end,
    asOf: now,
    target,
    projected,
    alert,
    sums,
    partsPerUSD: 24000000,
  };
}
