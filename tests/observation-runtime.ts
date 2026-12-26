import assert from "node:assert/strict";
import { api } from "../apps/api/src/main.ts";
import { gateway } from "../apps/gateway/src/main.ts";
import { scheduleObservations, worker } from "../apps/worker/src/main.ts";
import { schedule } from "../apps/worker/src/schedule.ts";
import { bucket, empty, type Traffic } from "../packages/contracts/src/index.ts";
import { Minute } from "../packages/operations/src/index.ts";
import { rehearsal } from "./fixtures/lab.ts";

const start = Date.UTC(2026, 11, 19);
const gauges = { paymentLagMs: 0, reservationAgeMs: 0, releaseDrift: false };
const event = {
  scope: "private-scope",
  operation: "private-operation",
  attempt: "private-attempt",
  ended: start,
  queueMs: 10,
  result: "ok",
};
const turn = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

async function separateSeries() {
  let now = start;
  const received: Traffic[] = [];
  const monitor = worker(rehearsal).observations(() => now, {
    environment: rehearsal.environment,
    async accept(value) {
      received.push(value);
      return { id: value.id, state: "stored" };
    },
  });
  now += 60000;
  monitor.finish(gauges);
  await monitor.tick();
  const ended = now;
  for (let i = 0; i < 20; i++) {
    const sample = { ...event, ended, attempt: `stream-${i}` };
    assert.ok(monitor.terminal(sample));
    assert.ok(
      monitor.terminalFor("route-b-stream", {
        ...sample,
        scope: "private-other",
        queueMs: 32,
        result: "timeout",
      }),
    );
    const image = { ...sample, attempt: `image-${i}`, queueMs: 64, result: i ? "ok" : "supplier" };
    assert.ok(monitor.terminalFor("route-a-image", image));
    assert.ok(!monitor.terminalFor("route-a-image", image));
  }
  now += 60000;
  const { internal } = monitor.finish(gauges);
  assert.equal(monitor.status().rejected, 0);
  assert.deepEqual(
    internal.bySeries.map((item) => [
      item.series,
      item.health,
      item.eligible,
      item.queueMs.p95,
      item.totals.ok,
    ]),
    [
      ["route-a-stream", "operational", 20, 10, 20],
      ["route-b-stream", "down", 20, 32, 0],
      ["route-a-image", "degraded", 20, 64, 19],
    ],
  );
  assert.deepEqual(internal.alerts, ["gateway"]);
  assert.ok(!JSON.stringify(internal).includes("private-"));
  await monitor.tick();
  assert.deepEqual(received, [
    bucket(start, empty(), false),
    bucket(ended, { ...empty(), ok: 20 }),
  ]);

  assert.ok(monitor.terminal({ ...event, ended: now }));
  now += 60000;
  assert.ok(!monitor.terminalFor("route-a-image", { ...event, ended: now }));
  assert.ok(!monitor.finish(gauges).internal.complete);
  // The receiving minute must remember the conflict after the original minute closes.
  assert.ok(!monitor.terminal({ ...event, ended: now }));
  now += 60000;
  assert.ok(!monitor.finish(gauges).internal.complete);

  for (const series of ["private-user-label", undefined, "route-b-stream"]) {
    const minute = new Minute(start);
    assert.ok(minute.observe(event));
    assert.equal(minute.recordFor(series, event), "rejected");
    assert.deepEqual(
      minute.close(start + 60000, gauges).observation,
      bucket(start, empty(), false),
    );
  }
}

function conflictingMinutes(reversed: boolean, invalidFirst: boolean) {
  for (const malformed of ["series", "sample"]) {
    const prior = new Minute(start);
    const next = new Minute(start + 60000);
    const [valid, invalid] = reversed ? [next, prior] : [prior, next];
    const conflict = {
      ...event,
      ended: invalid.start,
      attempt: "sample-1",
      operation: "changed",
      queueMs: malformed === "sample" ? -1 : 0,
    };
    const label = malformed === "series" ? "unregistered" : "route-b-stream";
    const reject = () => assert.equal(invalid.recordFor(label, conflict, valid), "rejected");
    if (invalidFirst) reject();
    for (let i = 0; i < 21; i++) {
      const accepted = valid.observe(
        { ...event, ended: valid.start, attempt: `sample-${i}` },
        invalid,
      );
      assert.equal(accepted, !invalidFirst || i !== 1);
    }
    if (!invalidFirst) reject();
    for (const slot of [prior, next]) {
      const closed = slot.close(start + 120000, gauges);
      assert.equal(closed.internal.health, "unknown");
      assert.deepEqual(closed.observation, bucket(slot.start, empty(), false));
    }
  }
}

function rejectedCapacity() {
  const damaged = new Minute(start);
  const following = new Minute(start + 60000);
  for (let i = 0; i <= 10000; i++) {
    assert.equal(damaged.recordFor("unknown", { ...event, attempt: `bad-${i}` }), "rejected");
  }
  assert.equal(damaged.collected, 0);
  assert.ok(
    !following.observe({ ...event, ended: following.start, attempt: "never-seen" }, damaged),
  );
  assert.equal(following.close(start + 120000, gauges).internal.complete, false);
  assert.equal(damaged.close(start + 120000, gauges).internal.complete, false);
}

async function overflow(first: "terminal" | "refusal" | "close") {
  let now = start;
  const sent: Traffic[] = [];
  const monitor = worker(rehearsal).observations(() => now, {
    environment: rehearsal.environment,
    async accept(value) {
      sent.push(value);
      return { id: value.id, state: "stored" };
    },
  });
  now += 60000;
  const ended = now;
  if (first === "terminal") assert.ok(monitor.terminal({ ...event, ended }));
  for (let i = 0; i <= 10000; i++)
    assert.ok(!monitor.terminalFor("unknown", { ...event, attempt: `reject-${i}` }));
  const refusals = first === "close" ? 0 : 1;
  if (refusals) assert.equal(monitor.capacityRefusal(ended, 5), false);
  assert.equal(monitor.status().rejected, 10001 + refusals);
  monitor.finish(gauges);
  await monitor.tick();
  assert.ok(monitor.terminal({ ...event, attempt: "fresh", ended }));
  now += 60000;
  const { internal } = monitor.finish(gauges);
  assert.equal(internal.refusalLoss, refusals);
  assert.equal(internal.complete, false);
  await monitor.tick();
  assert.deepEqual(sent.at(-1), bucket(ended, empty(), false));
}

async function scheduleFailure() {
  const controller = new AbortController();
  const monitor = worker(rehearsal).observations(() => start, {
    environment: rehearsal.environment,
    async accept() {
      return null;
    },
  });
  const tasks = new Map<number, () => void>();
  const run = schedule(
    {
      ...monitor,
      finishIfDue() {
        throw new Error("pulse");
      },
      tick() {
        return Promise.reject(new Error("tick"));
      },
    },
    {
      signal: controller.signal,
      accounts: () => Promise.resolve(true),
      admission: () => Promise.resolve(true),
      gauges: () => gauges,
      every(ms, task) {
        tasks.set(ms, task);
        return () => tasks.delete(ms);
      },
    },
  );
  tasks.get(500)?.();
  controller.abort();
  assert.equal(await run.stopped, false);
  assert.equal(run.status().failures, 2);
  assert.equal(tasks.size, 0);
}

async function lifecycle(stalled: boolean) {
  let now = start;
  const tasks = new Map<number, () => void>();
  const controller = new AbortController();
  const probe = Promise.withResolvers<boolean>();
  const reply = Promise.withResolvers<unknown>();
  let calls = 0;
  let checks = 0;
  let cancelled = false;
  const runtime = scheduleObservations(
    rehearsal,
    () => now,
    {
      environment: rehearsal.environment,
      async accept(value) {
        calls++;
        if (!stalled) return { id: value.id, state: "stored" };
        return reply.promise;
      },
    },
    {
      signal: controller.signal,
      every(ms, run) {
        tasks.set(ms, run);
        return () => tasks.delete(ms);
      },
      accounts(signal) {
        checks++;
        signal.addEventListener("abort", () => {
          cancelled = true;
        });
        return probe.promise;
      },
      admission: () => Promise.resolve(true),
      gauges() {
        throw new Error("private-diagnostic");
      },
    },
  );
  const account = api(rehearsal, runtime.accounts);
  const ingress = gateway(rehearsal, runtime.admission);
  const pulse = tasks.get(5000);
  const tick = tasks.get(500);
  assert.ok(pulse && tick);
  await turn();
  assert.equal((await account.request("/health/ready")).status, 503);
  assert.equal((await ingress.request("/health/ready")).status, 200);
  now += 60000;
  pulse();
  pulse();
  assert.equal(runtime.status().buffered, 1);
  const initial = runtime.status().latest;
  assert.ok(initial);
  assert.equal(initial.internal.gaugesAvailable, false);
  assert.equal(Date.parse(initial.start), start);
  assert.equal(Date.parse(initial.end), start + 60000);
  assert.ok(!JSON.stringify(runtime.status()).includes("private-"));
  tick();
  tick();
  await turn();
  assert.equal(checks, 1);
  assert.equal(calls, 1);
  if (!stalled) {
    now = Number.NaN;
    pulse();
    assert.equal(runtime.status().latest?.start, initial.start);
    now = start + 120000;
    pulse();
    const recovered = runtime.status().latest;
    assert.ok(recovered);
    assert.equal(recovered.start, initial.end);
    assert.equal(Date.parse(recovered.end), now);
    assert.equal(recovered.internal.complete, false);
    tick();
    await turn();
  }
  assert.ok(runtime.terminalFor("route-b-stream", { ...event, ended: now }));
  assert.ok(runtime.capacityRefusal(now, 4));
  controller.abort();
  assert.equal(tasks.size, 0);
  assert.ok(cancelled);
  probe.resolve(true);
  // Keep the outstanding bucket inside its one-minute retention window.
  now += 500;
  pulse();
  tick();
  assert.equal(await runtime.stopped, !stalled);
  await turn();
  assert.equal((await ingress.request("/health/ready")).status, 503);
  assert.equal((await account.request("/health/ready")).status, 503);
  assert.ok(!runtime.terminal({ ...event, ended: now }));
  assert.ok(!runtime.capacityRefusal(now, 1));
  assert.equal(runtime.status().unclosed, 2);
  assert.equal(runtime.status().buffered, Number(stalled));
  assert.equal(runtime.status().lost, 0);
  assert.equal(calls, stalled ? 1 : 2);
  reply.resolve(null);
}

export async function checkObservationRuntime() {
  await separateSeries();
  for (const reversed of [false, true]) {
    conflictingMinutes(reversed, false);
    conflictingMinutes(reversed, true);
  }
  rejectedCapacity();
  await overflow("terminal");
  await overflow("refusal");
  await overflow("close");
  await scheduleFailure();
  await lifecycle(false);
  await lifecycle(true);
}
