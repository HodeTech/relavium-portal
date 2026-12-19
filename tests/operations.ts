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

environment();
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
for (const service of [api, gateway]) {
  now = start;
  const health = new Readiness(clock);
  const app = service(rehearsal, health);
  async function check(ready: boolean) {
    const response = await app.request("/health/ready");
    assert.equal(response.status, ready ? 200 : 503);
    assert.equal(response.headers.get("Cache-Control"), "no-store");
    assert.ok(!response.headers.has("Set-Cookie"));
    assert.equal(await response.text(), JSON.stringify({ ready }));
  }
  await check(false);
  assert.ok(await health.refresh(async () => true));
  now += 14999;
  await check(true);
  now++;
  await check(false);
  assert.equal(
    await health.refresh(async () => {
      throw Error("synthetic");
    }),
    false,
  );
  await check(false);
  let cancelled = false;
  const stuck = health.refresh(
    (signal) =>
      new Promise(() => {
        signal.addEventListener("abort", () => {
          cancelled = true;
        });
      }),
  );
  await check(false);
  assert.ok(!cancelled);
  assert.equal(await stuck, false);
  assert.ok(cancelled);
  assert.equal(await health.refresh(async () => true), false);
  await check(false);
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
    minute.observe({ ...terminal, operation: `op-${i}`, firstMs: i + 1, ended: start + 100 }),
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
assert.deepEqual(internal.firstMs, { n: 20, p50: 9, p95: 18 });
assert.deepEqual(
  observation,
  bucket(start, { ...empty(), ok: 19, uncertain: 1, limit: 2, balance: 1 }),
);
assert.ok(!minute.observe(terminal));
assert.throws(() => minute.close(start + 60000, values));
const down = new Minute(start);
for (let i = 0; i < 20; i++)
  down.observe({ ...terminal, attempt: `try-${i}`, result: i < 16 ? "interrupted" : "ok" });
assert.equal(down.close(start + 60000, values).internal.health, "down");
const gap = new Minute(start);
gap.observe(terminal);
assert.ok(!gap.observe({ ...terminal, result: "timeout" }));
assert.ok(!gap.observe({ ...terminal, unsafe: "synthetic" }));
const invalid = new Minute(start).close(start + 60000, { ...values, unsafe: "synthetic" }).internal;
assert.equal(invalid.gaugesAvailable, false);
assert.equal(invalid.releaseDrift, null);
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
  if (++attempts === 1) throw Error("synthetic");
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
assert.deepEqual(exporter.status(), { buffered: 0, lost: 0 });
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
for (const changed of [
  { schema: "2.0" },
  { map: "future" },
  { revision: 2 },
  { series: "other" },
  { unsafe: "synthetic" },
]) {
  assert.deepEqual(receiver.receive(authority, id, { ...observation, ...changed }), {
    status: 422,
  });
  assert.ok(!exporter.enqueue({ ...observation, ...changed }));
}
assert.deepEqual(receiver.receive(authority, id, { unsafe: "x".repeat(8193) }), { status: 413 });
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
assert.deepEqual(new Receiver(clock).receive(authority, id, observation), { status: 422 });
assert.deepEqual(receive(), { id, state: "duplicate" });
now += 7 * 86400000;
assert.deepEqual(receive(), { status: 422 });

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
await Promise.all([full.tick(), full.tick()]);
assert.ok(aborted);
now += 5000;
await full.tick();
assert.equal(sends, 1);
now += 55000;
await full.tick();
assert.deepEqual(full.status(), { buffered: 0, lost: 61 });
const wrong = new Exporter(clock, async () => ({ id: "other", state: "stored" }));
assert.ok(wrong.enqueue(observation));
for (const elapsed of [0, 2000, 5000]) {
  now += elapsed;
  await wrong.tick();
}
assert.deepEqual(wrong.status(), { buffered: 0, lost: 1 });
const conflict = new Exporter(clock, async () => ({ status: 409 }));
assert.ok(conflict.enqueue(observation));
await conflict.tick();
assert.equal(conflict.status().lost, 1);
console.log(
  "Aggregate-only export, lost acknowledgement, expired map, replay, backlog and silent gaps passed",
);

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
  accept: async (value: typeof observation) => localReceiver.receive(authority, value.id, value),
};
assert.throws(() => worker({ ...rehearsal, environment: "ci" }).observations(clock, sink));
const site = observed(clock, sink);
await site.pulse(values);
assert.equal((await site.ingress.request("/health/ready")).status, 200);
for (let i = 0; i < 19; i++) await site.lab.provider(choice).bytes();
await assert.rejects(site.lab.provider({ ...choice, result: "interrupt" }).bytes(), /unknown/);
let incident: Awaited<ReturnType<typeof site.pulse>>;
for (now = start + 5000; now <= start + 60000; now += 5000) incident = await site.pulse(values);
assert.equal(incident?.internal.health, "degraded");
assert.equal(incident?.internal.firstMs.n, 20);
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
assert.deepEqual(expires.status(), { buffered: 1, lost: 60 });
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

now = start;
const boundary = worker(rehearsal).observations(clock, sink);
now = start + 60001;
const previous = { ...terminal, ended: start + 59999, result: "interrupted" };
assert.ok(boundary.terminal(previous));
assert.ok(boundary.terminal({ ...terminal, operation: "next", ended: now }));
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
const live = new Exporter(clock, () => delayedAck.promise);
assert.ok(live.enqueue(observation));
now++;
for (let i = 1; i < 60; i++) assert.ok(live.enqueue(bucket(start - i * 60000, empty())));
now += 59998;
const sending = live.tick();
await Promise.resolve();
now++;
assert.ok(live.enqueue(zero));
delayedAck.resolve({ id: observation.id, state: "stored" });
await sending;
assert.deepEqual(live.status(), { buffered: 60, lost: 1 });

now = start;
const conflicting = worker(rehearsal).observations(clock, sink);
assert.ok(conflicting.terminal({ ...terminal, ended: now }));
now += 60000;
assert.ok(!conflicting.terminal({ ...terminal, ended: now }));
assert.ok(!conflicting.finish(values).internal.complete);
now += 60000;
assert.ok(!conflicting.finish(values).internal.complete);
