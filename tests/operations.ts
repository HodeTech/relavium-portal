import assert from "node:assert/strict";
import { api } from "../apps/api/src/main.ts";
import { gateway } from "../apps/gateway/src/main.ts";
import { worker } from "../apps/worker/src/main.ts";
import { bucket, empty } from "../packages/contracts/src/index.ts";
import { availability, Exporter, Minute, Readiness } from "../packages/operations/src/index.ts";
import { environment } from "./environment.ts";
import { laboratory, rehearsal } from "./fixtures/lab.ts";
import { observed } from "./fixtures/observed.ts";
import { authority, Receiver } from "./fixtures/receiver.ts";

import { checkObservationRuntime } from "./observation-runtime.ts";

environment();
await checkObservationRuntime();
for (const key of ["payment", "mail", "identity", "provider", "status", "callback", "credential"]) {
  assert.throws(() => laboratory({ ...rehearsal, [key]: "live" }));
}
const shared = new Set<string>();
const stage = laboratory(rehearsal, shared);
const local = laboratory({ ...rehearsal, environment: "local" }, shared);
stage.capture("sample");
assert.ok(laboratory(rehearsal, shared).confirmed("sample"));
assert.notEqual(local.namespace, stage.namespace);
assert.ok(!local.confirmed("sample"));
const choice = { parts: 2, result: "complete" };
assert.throws(() => stage.provider({ ...choice, endpoint: "external" }));
assert.equal(stage.attempts(), 0);
const streams = Array.from({ length: 64 }, () => stage.provider(choice));
assert.equal(stage.provider(choice).status, 429);
await streams[0]?.body?.cancel();
await Promise.all(
  streams
    .slice(1)
    .map(async (response) => assert.deepEqual(await response.bytes(), new Uint8Array([1, 2]))),
);
assert.equal(stage.active(), 0);
const loss = stage.provider({ ...choice, result: "interrupt" });
await assert.rejects(loss.bytes(), /unknown/);
assert.equal(stage.active(), 0);
assert.equal(stage.attempts(), 65);
console.log("Private simulator passed admission, saturation, cancellation and interruption");

const start = Date.UTC(2026, 11, 19);
let now = start;
const clock = () => now;
async function check(app: ReturnType<typeof api>, ready: boolean) {
  const response = await app.request("/health/ready");
  assert.equal(response.status, ready ? 200 : 503);
  assert.equal(response.headers.get("Cache-Control"), "no-store");
  assert.ok(!response.headers.has("Set-Cookie"));
  assert.equal(await response.text(), JSON.stringify({ ready }));
}
for (const service of [api, gateway]) {
  now = start;
  let failedClock = false;
  const health = new Readiness(() => {
    if (failedClock) throw new Error("synthetic");
    return now;
  });
  const app = service(rehearsal, health);
  await check(app, false);
  assert.ok(await health.refresh(async () => true));
  now--;
  await check(app, false);
  now++;
  await check(app, false);
  assert.ok(await health.refresh(async () => true));
  failedClock = true;
  await check(app, false);
  assert.equal(await health.refresh(async () => true), false);
  failedClock = false;
  assert.equal(
    await health.refresh(async () => {
      failedClock = true;
      return true;
    }),
    false,
  );
  failedClock = false;
  for (const duration of [-1, 251, 250]) {
    assert.equal(
      await health.refresh(async () => {
        now += duration;
        return true;
      }),
      duration === 250,
    );
  }
  assert.ok(await health.refresh(async () => true));
  now += 14999;
  await check(app, true);
  now++;
  await check(app, false);
  assert.equal(
    await health.refresh(async () => {
      throw new Error("synthetic");
    }),
    false,
  );
  await check(app, false);
  let cancelled = false;
  const stuck = health.refresh(
    (signal) =>
      new Promise(() => {
        signal.addEventListener("abort", () => {
          cancelled = true;
        });
      }),
  );
  await check(app, false);
  assert.ok(!cancelled);
  assert.equal(await health.refresh(async () => true), false);
  assert.equal(await stuck, false);
  assert.ok(cancelled);
  assert.equal(await health.refresh(async () => true), false);
  await check(app, false);
}
const values = { reservationAgeMs: 300000, paymentLagMs: 300001, releaseDrift: true };
const minute = new Minute(start);
const terminal = {
  scope: "test-a",
  operation: "op-a",
  attempt: "try-a",
  ended: start + 9,
  queueMs: 8,
  firstMs: 1,
  result: "ok",
};
assert.throws(() => minute.close(start + 59999, values));
for (let i = 0; i < 19; i++)
  assert.ok(
    minute.observe({
      ...terminal,
      operation: `op-${i}`,
      attempt: `attempt-${i}`,
      firstMs: i + 1,
      durationMs: i + 10,
      ended: start + 100,
    }),
  );
assert.ok(minute.observe({ ...terminal, result: "uncertain" }));
assert.ok(!minute.observe({ ...terminal, result: "uncertain" }));
for (const [i, result] of ["limit", "limit", "balance"].entries()) {
  assert.ok(
    minute.observe({
      scope: "test-a",
      operation: "excluded",
      attempt: `try-${i}`,
      ended: start + 200,
      queueMs: 2,
      result,
    }),
  );
}
const { internal, observation } = minute.close(start + 60000, values);
assert.equal(internal.health, "degraded");
assert.deepEqual(internal.alerts, ["gateway", "reconciliation", "publication"]);
assert.equal(internal.eligible, 20);
assert.equal(internal.totals.ok / internal.eligible, 0.95);
assert.equal(internal.queueMs.n, 23);
assert.deepEqual(internal.durationMs, { n: 19, p50: 19, p95: 28 });
assert.ok(!new Minute(start).observe({ ...terminal, durationMs: 0 }));
const mismatched = new Minute(start);
assert.ok(mismatched.observe(terminal));
assert.ok(!mismatched.observe({ ...terminal, operation: "changed" }));
assert.ok(!mismatched.close(start + 60000, values).internal.complete);
assert.deepEqual(internal.firstMs, { n: 20, p50: 9, p95: 18 });
assert.deepEqual(
  observation,
  bucket(start, { ...empty(), ok: 19, uncertain: 1, limit: 2, balance: 1 }),
);
assert.ok(!minute.observe(terminal));
assert.throws(() => minute.close(start + 60000, values));
const healthy = { reservationAgeMs: 299999, paymentLagMs: 299999, releaseDrift: false };
function collect(n: number, failures: number) {
  const series = new Minute(start);
  for (let i = 0; i < n; i++)
    assert.ok(
      series.observe({
        ...terminal,
        attempt: `try-${i}`,
        result: i < failures ? "interrupted" : "ok",
      }),
    );
  return series;
}
for (const [n, failed, expected] of [
  [19, 0, "unknown"],
  [20, 0, "operational"],
  [20, 1, "degraded"],
  [20, 15, "degraded"],
  [20, 16, "down"],
  [100, 1, "operational"],
] as const) {
  const report = collect(n, failed).close(start + 60000, healthy);
  assert.equal(report.internal.health, expected);
  assert.deepEqual(report.internal.alerts, expected === "operational" ? [] : ["gateway"]);
}
for (const key of ["reservationAgeMs", "paymentLagMs"]) {
  const report = collect(20, 0).close(start + 60000, { ...healthy, [key]: 300000 });
  assert.deepEqual(report.internal.alerts, ["reconciliation"]);
}
for (const overflow of [false, true]) {
  const series = collect(10000, 0);
  for (let i = 0; i < 10000; i++) assert.ok(series.capacityRefusal(9));
  if (overflow) assert.ok(!series.capacityRefusal(10));
  const report = series.close(start + 60000, healthy);
  assert.equal(report.observation.complete, !overflow);
  assert.equal(report.internal.complete, !overflow);
  assert.equal(report.internal.refusalLoss, Number(overflow));
  assert.deepEqual(report.internal.capacityRefusalMs, { n: 10000, p50: 9, p95: 9 });
  assert.equal(series.collected, 0);
  assert.ok(!series.capacityRefusal(1));
}
const overflow = collect(10000, 0);
assert.ok(!overflow.observe(terminal));
assert.equal(overflow.close(start + 60000, healthy).observation.complete, false);
const gap = new Minute(start);
gap.observe(terminal);
assert.ok(!gap.observe({ ...terminal, result: "timeout" }));
assert.ok(!gap.observe({ ...terminal, unsafe: "synthetic" }));
const invalid = collect(20, 0).close(start + 60000, { ...values, unsafe: "synthetic" }).internal;
assert.equal(invalid.gaugesAvailable, false);
assert.equal(invalid.releaseDrift, null);
assert.equal(invalid.reservationAgeMs, null);
assert.equal(invalid.paymentLagMs, null);
assert.deepEqual(invalid.alerts, ["reconciliation", "publication"]);
assert.ok(!("unsafe" in invalid));
assert.deepEqual(gap.close(start + 60000, values).observation, bucket(start, empty(), false));
assert.equal(new Minute(start).close(start + 60000, values).internal.health, "unknown");
function slots(first: number, n: number) {
  return new Set(Array.from({ length: n }, (_, i) => first + i));
}
for (const [first, total] of [
  [10, 50],
  [5, 45],
] as const) {
  const report = availability(43200, slots(0, 10), slots(first, 40), new Set(), new Set());
  assert.equal(report.gatewayLost, 10);
  assert.equal(report.routeLost, total);
  assert.equal(report.gatewayCovered, 43200);
  assert.equal(report.routeCovered, 43200);
}
assert.equal(
  availability(1, new Set(), new Set(), new Set([0]), new Set()).gatewayAvailability,
  null,
);
assert.throws(() => availability(1, new Set([0]), new Set(), new Set([0]), new Set()));
console.log(
  "Readiness, probe isolation, attempt metrics, incident routing and interval coverage passed",
);

now = start + 60000;
const receiver = new Receiver(clock);
const receive = (event = observation) => receiver.receive(authority, event.id, event);
const id = observation.id;
let attempts = 0;
const exporter = new Exporter(clock, async (event) => {
  const ack = receive(event);
  if (++attempts === 1) throw new Error("synthetic");
  assert.deepEqual(ack, { id, state: "duplicate" });
  return ack;
});
assert.ok(exporter.enqueue(observation));
assert.equal(attempts, 0);
await exporter.tick();
await exporter.tick();
assert.equal(attempts, 1);
now += 2000;
await exporter.tick();
assert.equal(attempts, 2);
assert.deepEqual(exporter.status(), { buffered: 0, lost: 0, quarantined: null });
for (const grant of [null, undefined, {}, { ...authority, active: "true" }])
  assert.deepEqual(receiver.receive(grant, id, observation), { status: 403 });
for (const clock of [
  () => Number.NaN,
  () => {
    throw new Error("synthetic");
  },
]) {
  const invalid = new Receiver(clock);
  assert.deepEqual(invalid.receive(authority, id, observation), { status: 503 });
  assert.equal(invalid.current(), null);
}
for (const changed of [
  { active: false },
  { audience: "other" },
  { environment: "other" },
  { producer: "other" },
])
  assert.deepEqual(receiver.receive({ ...authority, ...changed }, id, observation), {
    status: 403,
  });
assert.deepEqual(receiver.receive(authority, "other", observation), { status: 422 });
const malformed = [
  { schema: "2.0" },
  { map: "future" },
  { revision: 2 },
  { series: "other" },
  { unsafe: "synthetic" },
];
for (const changed of malformed) {
  assert.deepEqual(receiver.receive(authority, id, { ...observation, ...changed }), {
    status: 422,
  });
  assert.ok(!exporter.enqueue({ ...observation, ...changed }));
}
assert.deepEqual(exporter.status(), { buffered: 0, lost: malformed.length, quarantined: null });
// Two JSON quotes and a two-byte code point. Exactly 8192 bytes reaches schema validation.
const boundaryInput = "ü".repeat(4095);
assert.deepEqual(receiver.receive(authority, id, boundaryInput), { status: 422 });
assert.deepEqual(receiver.receive(authority, id, `${boundaryInput}x`), { status: 413 });
assert.deepEqual(receive(bucket(start, empty())), { status: 409 });
const zero = bucket(start + 60000, empty());
assert.deepEqual(receive(zero), { status: 422 });
assert.equal(receiver.current(), null);
now = start + 120000;
assert.deepEqual(receiver.current(), observation.counts);
const withdrawn = new Receiver(clock);
assert.deepEqual(withdrawn.receive(authority, id, observation), { id, state: "stored" });
withdrawn.withdraw();
assert.equal(withdrawn.current(), null);
assert.deepEqual(withdrawn.receive(authority, id, observation), { id, state: "duplicate" });
assert.deepEqual(withdrawn.receive(authority, zero.id, zero), { status: 422 });
assert.equal(withdrawn.current(), null);
assert.deepEqual(receive(zero), { id: zero.id, state: "stored" });
now += 60000;
assert.deepEqual(receiver.current(), empty());
now += 60000;
assert.equal(receiver.current(), null);
now++;
const late = bucket(start + 120000, observation.counts);
assert.deepEqual(receive(late), { id: late.id, state: "stored" });
assert.equal(receiver.current(), null);
now = start + 86400000;
assert.deepEqual(new Receiver(clock).receive(authority, id, observation), { id, state: "stored" });
now++;
assert.deepEqual(new Receiver(clock).receive(authority, id, observation), {
  status: 422,
  error: "expired",
});
assert.deepEqual(receive(), { id, state: "duplicate" });
now = start + 60000 + 7 * 86400000;
assert.deepEqual(receive(), { id, state: "duplicate" });
now++;
assert.deepEqual(receive(), { status: 422, error: "expired" });

// The producer can admit a final-millisecond event that expires in transit.
now = start + 86400000;
const atReceiver = new Receiver(() => now + 1);
const crossingExpiry = new Exporter(clock, async (event) =>
  atReceiver.receive(authority, event.id, event),
);
assert.ok(crossingExpiry.enqueue(observation));
assert.ok(crossingExpiry.enqueue(zero));
await crossingExpiry.tick();
assert.deepEqual(crossingExpiry.status(), { buffered: 1, lost: 1, quarantined: null });
now += 500;
await crossingExpiry.tick();
assert.deepEqual(crossingExpiry.status(), { buffered: 0, lost: 1, quarantined: null });

for (const error of ["map", "version", "invalid", null, "EXPIRED"]) {
  const incompatible = new Exporter(clock, async () => ({ status: 422, error }));
  assert.ok(incompatible.enqueue(zero));
  await incompatible.tick();
  assert.equal(incompatible.status().quarantined, "incompatible");
}
for (const elapsed of [200, 201]) {
  now = start + 60000;
  const ack = new Exporter(clock, async (event) => {
    now += elapsed;
    return { id: event.id, state: "stored" };
  });
  assert.ok(ack.enqueue(observation));
  await ack.tick();
  assert.equal(ack.status().buffered, elapsed === 200 ? 0 : 1);
}

now = start + 60000;
let sends = 0;
let aborted = false;
const full = new Exporter(
  clock,
  (_, signal) =>
    new Promise(() => {
      sends++;
      signal.addEventListener("abort", () => {
        aborted = true;
      });
    }),
);
for (let i = 0; i < 60; i++) assert.ok(full.enqueue(bucket(start - i * 60000, empty())));
assert.ok(!full.enqueue(observation));
const stalled = full.tick();
assert.ok(!full.resume("scope"));
await Promise.all([stalled, full.tick()]);
assert.ok(aborted);
const stop = new AbortController();
const draining = full.drain(stop.signal);
stop.abort();
assert.equal(await draining, false);
assert.ok(!full.resume("scope"));
now += 5000;
await full.tick();
assert.equal(sends, 1);
now += 55000;
await full.tick();
assert.deepEqual(full.status(), { buffered: 0, lost: 61, quarantined: null });
let wrongAttempts = 0;
const wrong = new Exporter(clock, async () => {
  wrongAttempts++;
  return { id: "other", state: "stored" };
});
assert.ok(wrong.enqueue(observation));
for (const elapsed of [0, 2000, 5000, 5000]) {
  now += elapsed;
  await wrong.tick();
}
assert.equal(wrongAttempts, 3);
assert.deepEqual(wrong.status(), { buffered: 0, lost: 1, quarantined: null });
const conflict = new Exporter(clock, async () => ({ status: 409 }));
assert.ok(conflict.enqueue(observation));
await conflict.tick();
assert.equal(conflict.status().lost, 1);
console.log(
  "Aggregate-only export, lost acknowledgement, expired map, replay, backlog and silent gaps passed",
);

now = start + 120000;
const queuedAt = now;
const delivered: string[] = [];
const rollback = new Exporter(clock, async (event) => {
  delivered.push(event.id);
  return { id: event.id, state: "stored" };
});
assert.ok(rollback.enqueue(observation));
now++;
assert.ok(rollback.enqueue(zero));
for (now of [queuedAt - 1, Number.NaN, queuedAt]) {
  await rollback.tick();
  assert.deepEqual(delivered, []);
  assert.deepEqual(rollback.status(), { buffered: 2, lost: 0, quarantined: null });
}
now = queuedAt + 1;
await rollback.tick();
now += 500;
await rollback.tick();
assert.deepEqual(delivered, [id, zero.id]);
assert.deepEqual(rollback.status(), { buffered: 0, lost: 0, quarantined: null });
assert.ok(rollback.enqueue(zero));
const beforeRollback = now;
for (const bad of [Number.NaN, beforeRollback - 1]) {
  const guard = new Exporter(clock, async () => null);
  const stale = guard.sample();
  now = bad;
  // A JavaScript caller cannot substitute the last valid sample.
  assert.equal(Reflect.apply(guard.enqueue, guard, [observation, stale]), false);
  assert.deepEqual(guard.status(), { buffered: 0, lost: 1, quarantined: null });
  now = beforeRollback;
}
now--;
assert.ok(!rollback.enqueue(observation));
assert.deepEqual(rollback.status(), { buffered: 1, lost: 1, quarantined: null });
now = beforeRollback + 60000;
await rollback.tick();
assert.deepEqual(rollback.status(), { buffered: 0, lost: 2, quarantined: null });
assert.deepEqual(delivered, [id, zero.id]);

for (const broken of [queuedAt - 1, Number.NaN]) {
  now = queuedAt;
  const local = new Receiver(clock);
  const replies: unknown[] = [];
  const interrupted = new Exporter(clock, async (event) => {
    const reply = local.receive(authority, event.id, event);
    replies.push(reply);
    if (replies.length === 1) now = broken;
    return reply;
  });
  assert.ok(interrupted.enqueue(observation));
  await interrupted.tick();
  await interrupted.tick();
  assert.deepEqual(interrupted.status(), { buffered: 1, lost: 0, quarantined: null });
  now = queuedAt + 1999;
  await interrupted.tick();
  assert.deepEqual(replies, [{ id, state: "stored" }]);
  now++;
  await interrupted.tick();
  assert.deepEqual(replies, [
    { id, state: "stored" },
    { id, state: "duplicate" },
  ]);
  assert.deepEqual(interrupted.status(), { buffered: 0, lost: 0, quarantined: null });
}

const sparse = availability(1, new Set(), new Set(), new Set(), new Set([0]));
assert.equal(sparse.gatewayAvailability, 1);
assert.equal(sparse.routeAvailability, null);
const inherited = availability(2, new Set([0]), new Set([1]), new Set([1]), new Set([0]));
assert.equal(inherited.gatewayCovered, 1);
assert.equal(inherited.routeCovered, 2);
assert.equal(inherited.routeMissing, 1);
assert.equal(inherited.routeAvailability, 0);

const scoped = new Minute(start);
scoped.observe(terminal);
scoped.observe({ ...terminal, scope: "test-b" });
const independent = scoped.close(start + 60000, values);
assert.equal(independent.internal.eligible, 2);
assert.deepEqual(independent.observation, bucket(start, { ...empty(), ok: 2 }));
now = start;
const localReceiver = new Receiver(clock);
const sink = {
  environment: rehearsal.environment,
  accept: (value: typeof observation) =>
    Promise.resolve(localReceiver.receive(authority, value.id, value)),
};
assert.throws(() => worker({ ...rehearsal, environment: "ci" }).observations(clock, sink));
now = start - 60000;
let accountAvailable = false;
const site = observed(clock, sink, async () => accountAvailable);
await site.pulse(values);
await check(site.account, false);
await check(site.ingress, true);
accountAvailable = true;
now = start;
assert.equal((await site.pulse(values))?.internal.complete, false);
await site.tick();
await check(site.account, true);
assert.equal((await site.ingress.request("/health/ready")).status, 200);
for (let i = 0; i < 19; i++) await site.lab.provider(choice).bytes();
await assert.rejects(site.lab.provider({ ...choice, result: "interrupt" }).bytes(), /unknown/);
let incident: Awaited<ReturnType<typeof site.pulse>>;
for (now = start + 5000; now <= start + 60000; now += 5000) incident = await site.pulse(values);
assert.equal(incident?.internal.health, "degraded");
assert.equal(incident?.internal.firstMs.n, 20);
assert.equal(incident?.internal.durationMs.n, 20);
assert.deepEqual(incident?.internal.alerts, ["gateway", "reconciliation", "publication"]);
assert.equal(incident?.queued, true);
assert.equal(site.status().buffered, 1);
await site.tick();
assert.equal(site.status().buffered, 0);
assert.equal((await site.ingress.request("/health/ready")).status, 200);
now = start + 120000;
assert.deepEqual(localReceiver.current(), { ...empty(), ok: 19, uncertain: 1 });
assert.equal((await site.ingress.request("/health/ready")).status, 503);
assert.equal(site.lab.attempts(), 20);
now = start + 180000;
assert.equal((await site.pulse(values))?.missed, 1);
console.log("Simulator interruption reached private alerts and scoped local worker delivery");

const expires = new Exporter(clock, async (event) => ({ id: event.id, state: "stored" }));
for (let i = 1; i <= 60; i++) assert.ok(expires.enqueue(bucket(now - i * 60000, empty())));
now += 60000;
assert.ok(expires.enqueue(bucket(now - 60000, empty())));
assert.deepEqual(expires.status(), { buffered: 1, lost: 60, quarantined: null });
await expires.tick();
assert.equal(expires.status().buffered, 0);
let limited = 0;
const rateLimited = new Exporter(clock, async () => {
  limited++;
  return { status: 429, retryAfterSeconds: 86401 };
});
assert.ok(rateLimited.enqueue(observation));
await rateLimited.tick();
now += 2000;
await rateLimited.tick();
assert.equal(limited, 1);
for (const status of [429, 503]) {
  now = start + 120000;
  const sent: string[] = [];
  const missingDelay = new Exporter(clock, async (event) => {
    sent.push(event.id);
    return { status };
  });
  assert.ok(missingDelay.enqueue(observation));
  now += 59000;
  assert.ok(missingDelay.enqueue(zero));
  await missingDelay.tick();
  now += 1999;
  await missingDelay.tick();
  assert.deepEqual(missingDelay.status(), { buffered: 1, lost: 1, quarantined: null });
  assert.deepEqual(sent, [id]);
  now++;
  await missingDelay.tick();
  assert.deepEqual(sent, [id, zero.id]);

  let calls = 0;
  const retry = new Exporter(clock, async () => {
    calls++;
    return { status, retryAfterSeconds: 90 };
  });
  assert.ok(retry.enqueue(observation));
  await retry.tick();
  now += 59000;
  assert.ok(retry.enqueue(zero));
  now += 1000;
  await retry.tick();
  assert.equal(calls, 1);
  now += 30000;
  await retry.tick();
  assert.equal(calls, 2);
}
now = start;
const delayed = worker(rehearsal).observations(clock, sink);
now += 60001;
assert.ok(delayed.terminal({ ...terminal, ended: now }));
assert.equal(delayed.finish(values).internal.eligible, 0);
now += 60000;
assert.equal(delayed.finish(values).internal.eligible, 1);
const partial = worker(rehearsal).observations(clock, sink);
now += 60000;
assert.equal(partial.finish(values).internal.complete, false);

now = start - 60000;
const boundary = worker(rehearsal).observations(clock, sink);
now = start;
boundary.finish(values);
now = start + 60001;
const previous = { ...terminal, ended: start + 59999, result: "interrupted" };
assert.ok(boundary.terminal(previous));
assert.ok(
  boundary.terminal({ ...terminal, operation: "next", attempt: "next-attempt", ended: now }),
);
const prior = boundary.finish(values);
assert.equal(prior.internal.totals.interrupted, 1);
assert.ok(prior.internal.complete);
assert.ok(!boundary.terminal(previous));
assert.equal(boundary.status().rejected, 1);
now += 60000;
const next = boundary.finish(values);
assert.equal(next.internal.totals.ok, 1);
assert.ok(next.internal.complete);
assert.ok(!boundary.terminal({ ...terminal, ended: now + 1 }));
now += 60000;
assert.ok(!boundary.finish(values).internal.complete);

now = start;
const brokenGauge = observed(clock, sink);
for (let i = 0; i < 2; i++) {
  now += 60000;
  assert.equal(
    (await brokenGauge.pulse({ ...values, paymentLagMs: null }))?.internal.gaugesAvailable,
    false,
  );
  assert.equal((await brokenGauge.ingress.request("/health/ready")).status, 200);
}
now += 60000;
assert.equal((await brokenGauge.pulse(values))?.internal.gaugesAvailable, true);
const monotonic = new Readiness(clock);
assert.ok(await monotonic.refresh(async () => true));
now += 14999;
assert.ok(monotonic.ready());
now -= 13999;
assert.ok(!monotonic.ready());
assert.ok(await monotonic.refresh(async () => true));
for (const probePath of ["refresh", "ready"]) {
  for (const broken of [Number.NaN, now - 1]) {
    const delayedProbe = Promise.withResolvers<boolean>();
    const before = now;
    const started = Promise.withResolvers<void>();
    const refresh = monotonic.refresh(() => {
      started.resolve();
      return delayedProbe.promise;
    });
    await started.promise;
    now = broken;
    if (probePath === "refresh") assert.equal(await monotonic.refresh(async () => true), false);
    else assert.ok(!monotonic.ready());
    now = before;
    delayedProbe.resolve(true);
    assert.ok(!(await refresh));
    assert.ok(!monotonic.ready());
    assert.ok(await monotonic.refresh(async () => true));
  }
}
const stable = new Readiness(clock);
assert.ok(await stable.refresh(async () => true));
now += 16000;
assert.ok(!stable.ready());
now -= 15000;
assert.ok(!stable.ready());
let called = 0;
const badTime = new Exporter(clock, async () => {
  called++;
  now = Number.NaN;
  return { status: 429, retryAfterSeconds: 90 };
});
const goodTime = now;
assert.ok(badTime.enqueue(observation));
await badTime.tick();
now = goodTime + 1000;
assert.ok(badTime.enqueue(zero));
await badTime.tick();
assert.equal(called, 1);

now = start;
const capacity = observed(clock, sink);
const batch = Array.from({ length: 64 }, () => capacity.lab.provider(choice));
assert.equal(capacity.lab.provider(choice).status, 429);
await capacity.pulse(values);
assert.equal((await capacity.ingress.request("/health/ready")).status, 503);
await Promise.all(batch.map((r) => r.bytes()));
assert.equal(capacity.lab.provider({ ...choice, result: "throttle" }).status, 429);
now += 60000;
const metrics = (await capacity.pulse(values))?.internal;
assert.equal(metrics?.capacityRefusalMs.n, 1);
assert.equal(metrics?.eligible, 65);
assert.equal(metrics?.totals.throttle, 1);
assert.equal(metrics?.totals.ok, 64);
assert.ok(metrics?.alerts.includes("gateway"));
assert.equal((await capacity.ingress.request("/health/ready")).status, 200);

const delayedAck = Promise.withResolvers<unknown>();
const began = Promise.withResolvers<void>();
const live = new Exporter(clock, () => {
  began.resolve();
  return delayedAck.promise;
});
assert.ok(live.enqueue(observation));
now++;
for (let i = 1; i < 60; i++) assert.ok(live.enqueue(bucket(start - i * 60000, empty())));
now += 59998;
const sending = live.tick();
await began.promise;
now++;
assert.ok(live.enqueue(zero));
delayedAck.resolve({ id: observation.id, state: "stored" });
await sending;
assert.deepEqual(live.status(), { buffered: 60, lost: 1, quarantined: null });

for (const prune of [false, true]) {
  now = start + 120000;
  const deferred = Promise.withResolvers<unknown>();
  const late = new Exporter(clock, () => deferred.promise);
  assert.ok(late.enqueue(observation));
  await late.tick();
  if (prune) now += 60000;
  assert.ok(late.enqueue(zero));
  deferred.resolve({ status: prune ? 413 : 409 });
  assert.ok(await late.drain(AbortSignal.timeout(5000)));
  assert.deepEqual(late.status(), { buffered: 1, lost: 1, quarantined: null });
}
for (const status of [429, 503]) {
  now = start + 120000;
  const deferred = Promise.withResolvers<unknown>();
  let sends = 0;
  const late = new Exporter(clock, async (event) => {
    sends++;
    return sends === 1 ? deferred.promise : { id: event.id, state: "stored" };
  });
  assert.ok(late.enqueue(observation));
  await late.tick();
  now += 30000;
  const reliable = now;
  assert.ok(late.enqueue(zero));
  now = status === 429 ? Number.NaN : reliable - 1;
  deferred.resolve({ status, retryAfterSeconds: 10 });
  assert.ok(await late.drain(AbortSignal.timeout(5000)));
  now = reliable + 9999;
  await late.tick();
  assert.equal(sends, 1);
  now++;
  await late.tick();
  assert.equal(sends, 2);
}
for (const status of [403, 429]) {
  now = start + 120000;
  let sends = 0;
  const deferred = Promise.withResolvers<unknown>();
  const late = new Exporter(clock, () => {
    sends++;
    return deferred.promise;
  });
  assert.ok(late.enqueue(observation));
  await late.tick();
  now += 3000;
  deferred.resolve({ status, retryAfterSeconds: 10 });
  assert.ok(await late.drain(AbortSignal.timeout(5000)));
  await late.tick();
  assert.equal(sends, 1);
  assert.equal(late.status().quarantined, status === 403 ? "scope" : null);
  if (status === 403) assert.ok(late.resume("scope"));
  else now += 10000;
  await late.tick();
  assert.equal(sends, 2);
}
for (const initial of [true, false]) {
  now = start;
  const spanning = worker(rehearsal).observations(clock, sink);
  now += 60001;
  if (initial) assert.ok(spanning.capacityRefusal(now, 5));
  assert.ok(!spanning.capacityRefusal(now - 0.5, 5));
  spanning.finish(healthy);
  now += 60000;
  assert.equal(spanning.finish(healthy).internal.complete, false);
}
now = start;
const conflicting = worker(rehearsal).observations(clock, sink);
assert.ok(conflicting.terminal({ ...terminal, ended: now }));
now += 60000;
assert.ok(!conflicting.terminal({ ...terminal, ended: now }));
assert.ok(!conflicting.finish(values).internal.complete);
now += 60000;
assert.ok(!conflicting.finish(values).internal.complete);

for (const [status, reason] of [
  [401, "authentication"],
  [403, "scope"],
  [422, "incompatible"],
  [413, null],
  [409, null],
] as const) {
  now = start + 120000;
  const delivered: string[] = [];
  const paused = new Exporter(clock, async (event) => {
    delivered.push(event.id);
    if (delivered.length === 1) return { status, text: "synthetic" };
    return { id: event.id, state: "stored" };
  });
  assert.ok(paused.enqueue(observation));
  await paused.tick();
  assert.deepEqual(paused.status(), {
    buffered: reason ? 1 : 0,
    lost: reason ? 0 : 1,
    quarantined: reason,
  });
  assert.ok(paused.enqueue(zero));
  now += 500;
  await paused.tick();
  if (reason) {
    assert.deepEqual(delivered, [id]);
    assert.ok(!paused.resume("retry-after"));
    assert.ok(paused.resume(reason));
    await paused.tick();
    now += 500;
    await paused.tick();
    assert.deepEqual(delivered, [id, id, zero.id]);
  } else assert.deepEqual(delivered, [id, zero.id]);
  assert.equal(paused.status().buffered, 0);
}
for (const status of [429, 503]) {
  for (const retryAfterSeconds of [
    null,
    "1",
    false,
    -1,
    1.5,
    Number.NaN,
    86401,
    Number.MAX_SAFE_INTEGER,
    Number.MAX_SAFE_INTEGER + 1,
  ]) {
    now = start + 60000;
    let count = 0;
    const excessive = new Exporter(clock, async (event) => {
      if (++count === 1) return { status, retryAfterSeconds };
      return { id: event.id, state: "stored" };
    });
    assert.ok(excessive.enqueue(observation));
    await excessive.tick();
    now += 60000;
    assert.ok(excessive.enqueue(zero));
    await excessive.tick();
    assert.deepEqual(excessive.status(), { buffered: 1, lost: 1, quarantined: "retry-after" });
    assert.equal(count, 1);
    assert.ok(excessive.resume("retry-after"));
    await excessive.tick();
    assert.equal(count, 2);
  }
}
for (const failure of ["scope", "incompatible"] as const) {
  now = start;
  const restored = new Receiver(clock);
  let rollback = true;
  let count = 0;
  const monitor = worker(rehearsal).observations(clock, {
    environment: rehearsal.environment,
    accept: async (event) => {
      count++;
      const active = !rollback || failure !== "scope";
      const input = rollback && failure === "incompatible" ? { ...event, map: "older" } : event;
      return restored.receive({ ...authority, active }, event.id, input);
    },
  });
  now += 60000;
  monitor.finish(healthy);
  await monitor.tick();
  now += 60000;
  monitor.finish(healthy);
  await monitor.tick();
  assert.equal(count, 1);
  assert.equal(monitor.status().lost, 1);
  assert.equal(monitor.status().quarantined, failure);
  rollback = false;
  assert.ok(monitor.resume(failure));
  await monitor.tick();
  assert.equal(count, 2);
  now += 60000;
  assert.deepEqual(restored.current(), empty());
}

now = Number.NaN;
const noClock = worker(rehearsal).observations(clock, sink);
assert.equal(noClock.nextBoundary(), undefined);
assert.equal(noClock.terminal(terminal), false);
assert.equal(noClock.finishIfDue(healthy), undefined);
now = start;
assert.equal(noClock.finishIfDue(healthy), undefined);
assert.equal(noClock.nextBoundary(), start + 60000);
now += 60000;
assert.ok(!noClock.finish(healthy).internal.complete);
now += 86400000;
await noClock.tick();
now = start;
assert.equal(noClock.finishIfDue(healthy), undefined);
const oldWorker = worker(rehearsal).observations(clock, sink);
now += 60000;
assert.ok(oldWorker.finish(healthy).queued);
assert.equal(oldWorker.status().buffered, 1);
const restart = worker(rehearsal).observations(clock, sink);
now += 60000;
assert.ok(!restart.finish(healthy).internal.complete);
now += 60000;
assert.ok(restart.finish(healthy).internal.complete);

for (const replace of [false, true]) {
  now = start;
  const lagged = worker(rehearsal).observations(clock, sink);
  now += 60000;
  assert.ok(lagged.terminal({ ...terminal, ended: now }));
  assert.ok(lagged.capacityRefusal(now, 10));
  assert.ok(!lagged.capacityRefusal(now, -1));
  assert.equal(lagged.status().rejected, 1);
  now += 60000;
  if (replace) assert.ok(lagged.terminal({ ...terminal, ended: now }));
  assert.equal(lagged.finish(healthy).missed, 1);
  assert.equal(lagged.status().rejected, 3);
  now += 60000;
  const latest = lagged.finish(healthy);
  assert.equal(latest.internal.complete, false);
  assert.equal(latest.internal.eligible, Number(replace));
}

now = start;
const rejected = worker(rehearsal).observations(clock, sink);
now += 10;
assert.ok(rejected.terminal(terminal));
assert.ok(!rejected.terminal(terminal));
assert.equal(rejected.status().rejected, 0);
assert.ok(!rejected.terminal({ ...terminal, result: "timeout" }));
assert.equal(rejected.status().rejected, 1);
assert.ok(!rejected.terminal({ ...terminal, result: "malformed" }));
assert.equal(rejected.status().rejected, 2);
assert.ok(!rejected.capacityRefusal(now, -1));
assert.equal(rejected.status().rejected, 3);
now += 60000;
assert.equal(rejected.finish(healthy).internal.refusalLoss, 1);
assert.equal(rejected.status().rejected, 3);

for (const buffered of [false, true]) {
  now = start;
  const local = new Receiver(clock);
  const skipped = worker(rehearsal).observations(clock, {
    environment: rehearsal.environment,
    accept: async (event) => local.receive(authority, event.id, event),
  });
  now += 120000;
  if (buffered) assert.ok(skipped.terminal({ ...terminal, ended: now }));
  assert.equal(skipped.finish(healthy).missed, 1);
  await skipped.tick();
  now += 60000;
  const latest = skipped.finish(healthy);
  assert.equal(latest.internal.eligible, Number(buffered));
  assert.equal(latest.internal.complete, false);
  assert.ok(latest.queued);
  await skipped.tick();
  now += 60000;
  assert.equal(local.current(), null);
  assert.deepEqual(skipped.status(), { buffered: 0, lost: 0, quarantined: null, rejected: 0 });
  assert.ok(skipped.finish(healthy).internal.complete);
}

now = start;
const replayClock = worker(rehearsal).observations(clock, sink);
now += 60000;
const openAttempt = { ...terminal, ended: now };
assert.ok(replayClock.terminal(openAttempt));
now += 60000;
assert.ok(!replayClock.terminal(openAttempt));
assert.equal(replayClock.status().rejected, 0);
assert.equal(replayClock.finish(healthy).missed, 1);
assert.equal(replayClock.status().rejected, 1);

now = start;
const tickClock = worker(rehearsal).observations(clock, {
  environment: rehearsal.environment,
  accept: async (event) => ({ id: event.id, state: "stored" }),
});
now += 60000;
tickClock.finish(healthy);
await tickClock.tick();
now += 120000;
await tickClock.tick();
now -= 60000;
assert.throws(() => tickClock.finish(healthy), /Minute unavailable/);
assert.equal(tickClock.nextBoundary(), now);
assert.equal(tickClock.status().lost, 0);
now += 60000;
assert.equal(tickClock.finish(healthy).missed, 1);
assert.equal(tickClock.status().lost, 0);

now = start;
const rollbackClock = worker(rehearsal).observations(clock, sink);
now += 120000;
assert.ok(rollbackClock.terminal({ ...terminal, ended: now }));
now -= 60000;
assert.throws(() => rollbackClock.finish(healthy), /Minute unavailable/);
assert.ok(!rollbackClock.capacityRefusal(now, 5));
now += 60000;
assert.equal(rollbackClock.finish(healthy).missed, 1);
now += 60000;
assert.equal(rollbackClock.finish(healthy).internal.eligible, 1);

now = start;
let broken = false;
const unstableClock = worker(rehearsal).observations(() => {
  if (broken) throw new Error("synthetic");
  return now;
}, sink);
broken = true;
assert.throws(() => unstableClock.finish(healthy), /Minute unavailable/);
broken = false;
for (now of [start + 60000.5, Number.NaN, Number.MAX_SAFE_INTEGER]) {
  assert.throws(() => unstableClock.finish(healthy), /Minute unavailable/);
}
now = start + 60000;
unstableClock.finish(healthy);
now++;
for (const invalidEnd of [now - 0.5, 0, -1, Number.NaN, Number.MAX_SAFE_INTEGER + 1])
  assert.ok(!unstableClock.capacityRefusal(invalidEnd, 9));
now += 60000;
const recovered = unstableClock.finish(healthy);
assert.equal(recovered.internal.capacityRefusalMs.n, 0);
assert.equal(recovered.internal.complete, false);

// The terminal slot may have rolled over before a failed clock read. Coverage
// must remain incomplete even when the next minute has no collector yet.
for (const [reading, buffered, earlyRecovery] of [
  [Number.NaN, false, false],
  [Number.NaN, true, false],
  [Number.NaN, false, true],
  [Number.NaN, true, true],
  [start + 59999, false, true],
  [start + 59999, true, true],
] as const) {
  now = start;
  const lost = worker(rehearsal).observations(clock, sink);
  now = reading;
  assert.ok(!lost.terminal({ ...terminal, ended: start + 60000, result: "uncertain" }));
  if (earlyRecovery) {
    now = start + 59999;
    assert.equal(lost.finishIfDue(healthy), undefined);
    assert.equal(lost.nextBoundary(), start + 60000);
  }
  now = start + 61000;
  if (buffered) assert.ok(lost.capacityRefusal(now, 5));
  lost.finish(healthy);
  for (let i = 0; i < 20; i++)
    assert.ok(lost.terminal({ ...terminal, attempt: `ok-${i}`, ended: now }));
  now = start + 120000;
  const report = lost.finish(healthy).internal;
  assert.equal(lost.status().rejected, 1);
  assert.equal(report.eligible, 20);
  assert.equal(report.complete, false);
  assert.equal(report.health, "unknown");
  now += 60000;
  assert.ok(lost.finish(healthy).internal.complete);
}

now = start;
// Losing the clock during enqueue or immediately afterwards taints the new
// minute even if it ultimately receives enough successful attempts.
for (const failAt of [2, 3]) {
  for (const fault of [Number.NaN, start + 59999]) {
    now = start;
    let calls = 0;
    const interrupted = worker(rehearsal).observations(
      () => (now > start && ++calls === failAt ? fault : now),
      sink,
    );
    now += 60000;
    assert.equal(interrupted.finish(healthy).queued, failAt === 3);
    for (let i = 0; i < 20; i++)
      assert.ok(interrupted.terminal({ ...terminal, attempt: `attempt-${i}`, ended: now }));
    now += 60000;
    const report = interrupted.finish(healthy).internal;
    assert.equal(report.eligible, 20);
    assert.equal(report.complete, false);
    assert.equal(report.health, "unknown");
  }
}
now = start;
const reversed = observed(clock, sink);
now += 120000;
await reversed.tick();
now -= 60000;
assert.equal(await reversed.pulse(healthy), undefined);
now += 60000;
assert.equal((await reversed.pulse(healthy))?.missed, 1);

now = start;
// Move the minute boundary through every sample of a single pulse. A slot
// already counted as missed cannot close twice, and an open slot must close.
const seenMisses = new Set<number>();
for (let crossing = 0; crossing < 16; crossing++) {
  let samples = 0;
  const ticking = observed(() => {
    if (now > start && samples++ === crossing) now = start + 120000;
    return now;
  }, sink);
  now = start + 119999;
  const first = await ticking.pulse(healthy);
  assert.ok(first);
  now = start + 120000;
  const second = await ticking.pulse(healthy);
  seenMisses.add(first.missed);
  if (first.missed === 0) assert.equal(second?.missed, 0);
  else {
    assert.equal(first.missed, 1);
    assert.equal(second, undefined);
  }
  assert.equal(await ticking.pulse(healthy), undefined);
  assert.equal(ticking.status().buffered, 2 - first.missed);
  now = start;
}
assert.deepEqual(seenMisses, new Set([0, 1]));
const rollover = worker(rehearsal).observations(() => now++, sink);
now = start + 119999;
assert.equal(rollover.finish(healthy).missed, 1);
assert.equal(rollover.nextBoundary(), start + 180000);
now = start + 180000;
assert.equal(rollover.finish(healthy).missed, 0);

now = start;
const probe = Promise.withResolvers<boolean>();
const slow = observed(clock, sink, () => probe.promise);
now += 60000;
const pulsing = slow.pulse(healthy);
now += 60000;
probe.resolve(true);
assert.equal((await pulsing)?.missed, 1);
assert.equal(await slow.pulse(healthy), undefined);
now += 60000;
assert.equal((await slow.pulse(healthy))?.missed, 0);
console.log("Quarantine, controlled resume, restart gaps, delayed close and clock recovery passed");
