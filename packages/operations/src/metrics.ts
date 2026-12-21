import { bucket, counts, eligible, empty, ref } from "@portal/contracts";
import { z } from "zod";

const ms = z.int().min(0).max(86400000);
const sample = z
  .strictObject({
    scope: ref,
    operation: ref,
    attempt: ref,
    ended: z.int().positive(),
    result: counts.keyof(),
    queueMs: ms,
    firstMs: ms.optional(),
    durationMs: ms.optional(),
  })
  .refine(
    (x) => x.durationMs === undefined || x.firstMs === undefined || x.durationMs >= x.firstMs,
  );
const identity = z.object({ scope: ref, attempt: ref });
const time = z.object({ ended: z.int().positive() });
export function terminalTime(input: unknown) {
  return time.safeParse(input).data?.ended;
}
const gauge = z.strictObject({
  reservationAgeMs: z.int().nonnegative(),
  paymentLagMs: z.int().nonnegative(),
  releaseDrift: z.boolean(),
});
function distribution(values: number[]) {
  const sorted = values.toSorted((a, b) => a - b);
  return {
    n: values.length,
    p50: sorted[Math.ceil(values.length * 0.5) - 1] ?? null,
    p95: sorted[Math.ceil(values.length * 0.95) - 1] ?? null,
  };
}

function routeHealth(complete: boolean, n: number, failures: number) {
  if (!complete || n < 20) return "unknown";
  if (5 * failures >= 4 * n) return "down";
  if (20 * failures >= n) return "degraded";
  return "operational";
}

// Only the primary series has a pilot-1 export contract. The other synthetic
// series exercise local route and operation isolation without accepting arbitrary labels.
export const primarySeries = "route-a-stream";
const series = z.enum([primarySeries, "route-b-stream", "route-a-image"]);
type Series = z.infer<typeof series>;
type Sample = z.infer<typeof sample>;

function summarize(name: Series, samples: Sample[], complete: boolean) {
  const totals = empty(),
    queue: number[] = [],
    first: number[] = [],
    duration: number[] = [];
  for (const event of samples) {
    totals[event.result]++;
    queue.push(event.queueMs);
    if (event.firstMs !== undefined) first.push(event.firstMs);
    if (event.durationMs !== undefined) duration.push(event.durationMs);
  }
  const n = eligible(totals);
  return {
    series: name,
    totals,
    eligible: n,
    health: routeHealth(complete, n, n - totals.ok),
    queueMs: distribution(queue),
    firstMs: distribution(first),
    durationMs: distribution(duration),
  };
}

// Attempt identity spans all series and both open minutes. Never export the keys.
export class Minute {
  private readonly samples = new Map<string, { name: Series; event: Sample }>();
  private readonly rejectedKeys = new Set<string>();
  private identitiesLost = false;
  private readonly groups = new Map<Series, Sample[]>();
  private readonly refused: number[] = [];
  private refusalLoss = 0;
  private complete = true;
  private closed = false;
  constructor(readonly start: number) {
    if (
      !Number.isSafeInteger(start) ||
      start < 1000000000 ||
      start > 9999999999999 ||
      start % 60000 !== 0
    )
      throw new Error("Expected UTC minute");
  }
  get collected() {
    return this.samples.size + this.refused.length;
  }
  invalidate() {
    this.complete = false;
  }
  get lostIdentities() {
    return this.identitiesLost;
  }
  capacityRefusal(delay: number, adjacent?: Minute) {
    if (this.closed) return false;
    if (adjacent?.identitiesLost || !ms.safeParse(delay).success || this.refused.length >= 10000) {
      this.refusalLoss++;
      this.invalidate();
      return false;
    }
    this.refused.push(delay);
    return true;
  }
  observe(input: unknown, adjacent?: Minute) {
    return this.record(input, adjacent) === "collected";
  }
  record(input: unknown, adjacent?: Minute) {
    return this.recordFor(primarySeries, input, adjacent);
  }
  private rejectIdentity(key: string, adjacent?: Minute) {
    this.invalidate();
    if (!this.samples.has(key) && !this.rejectedKeys.has(key)) {
      if (this.rejectedKeys.size < 10000) this.rejectedKeys.add(key);
      else {
        // Never evict an earlier conflict to make room for an untrusted key.
        this.identitiesLost = true;
        adjacent?.invalidate();
      }
    }
    return "rejected" as const;
  }
  recordFor(label: unknown, input: unknown, adjacent?: Minute) {
    if (this.closed) return "rejected";
    const parsed = sample.safeParse(input);
    // Even a malformed sample can contradict a previously counted attempt.
    const binding = parsed.success ? parsed.data : identity.safeParse(input).data;
    if (!binding) {
      this.invalidate();
      return "rejected";
    }
    const key = `${binding.scope}/${binding.attempt}`;
    if (
      adjacent &&
      (adjacent.identitiesLost || adjacent.samples.has(key) || adjacent.rejectedKeys.has(key))
    ) {
      adjacent.invalidate();
      this.invalidate();
      return "rejected";
    }
    const name = series.safeParse(label).data;
    if (!parsed.success || !name || this.rejectedKeys.has(key))
      return this.rejectIdentity(key, adjacent);
    const event = parsed.data;
    if (event.ended < this.start || event.ended >= this.start + 60000)
      return this.rejectIdentity(key, adjacent);
    const previous = this.samples.get(key);
    if (previous) {
      if (previous.name === name && JSON.stringify(previous.event) === JSON.stringify(event))
        return "duplicate";
      this.invalidate();
      return "rejected";
    }
    const group = this.groups.get(name) ?? [];
    if (group.length >= 10000) return this.rejectIdentity(key, adjacent);
    group.push(event);
    this.groups.set(name, group);
    this.samples.set(key, { name, event });
    return "collected";
  }
  close(at: number, values: unknown) {
    if (this.closed || !Number.isSafeInteger(at) || at < this.start + 60000)
      throw new Error("Minute unavailable");
    const g = gauge.safeParse(values);

    this.closed = true;
    const primary = summarize(primarySeries, this.groups.get(primarySeries) ?? [], this.complete);
    const bySeries = [primary];
    for (const [name, events] of this.groups) {
      if (name !== primarySeries) bySeries.push(summarize(name, events, this.complete));
    }
    this.groups.clear();
    this.rejectedKeys.clear();
    this.identitiesLost = false;
    this.samples.clear();
    const capacityRefusalMs = distribution(this.refused);
    this.refused.length = 0;
    const alerts = [];
    if (capacityRefusalMs.n > 0 || bySeries.some((item) => item.health !== "operational"))
      alerts.push("gateway");
    if (!g.success || g.data.paymentLagMs >= 300000 || g.data.reservationAgeMs >= 300000)
      alerts.push("reconciliation");
    if (!g.success || g.data.releaseDrift) alerts.push("publication");
    return {
      internal: {
        ...(g.success
          ? g.data
          : { paymentLagMs: null, reservationAgeMs: null, releaseDrift: null }),
        gaugesAvailable: g.success,
        ...primary,
        bySeries,
        alerts,
        capacityRefusalMs,
        refusalLoss: this.refusalLoss,
        complete: this.complete,
      },
      observation: bucket(this.start, this.complete ? primary.totals : empty(), this.complete),
    };
  }
}
// Gateway and direct route observations can have different holes.
// A confirmed failure of either required dependency takes priority over a gap.
export function availability(
  minutes: number,
  gateway: ReadonlySet<number>,
  route: ReadonlySet<number>,
  gatewayMissing: ReadonlySet<number>,
  routeMissing: ReadonlySet<number>,
) {
  if (!Number.isSafeInteger(minutes) || minutes < 1) throw new Error("Invalid interval");
  const downtime = new Set([...gateway, ...route]);
  const gaps = new Set([...gatewayMissing, ...routeMissing]);
  for (const slot of [...downtime, ...gaps])
    if (!Number.isInteger(slot) || slot < 0 || slot >= minutes) throw new Error("Invalid slot");
  if (
    [...gatewayMissing].some((slot) => gateway.has(slot)) ||
    [...routeMissing].some((slot) => route.has(slot))
  )
    throw new Error("Ambiguous coverage");
  const gatewayCovered = minutes - gatewayMissing.size;
  const routeCovered = minutes - [...gaps].filter((slot) => !downtime.has(slot)).length;
  return {
    gatewayCovered,
    routeCovered,
    gatewayMissing: gatewayMissing.size,
    routeMissing: routeMissing.size,
    gatewayLost: gateway.size,
    routeLost: downtime.size,
    gatewayAvailability: gatewayCovered ? 1 - gateway.size / gatewayCovered : null,
    routeAvailability: routeCovered ? 1 - downtime.size / routeCovered : null,
  };
}
