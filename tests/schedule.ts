import assert from "node:assert/strict";
import { observations } from "../apps/gateway/src/observation.ts";
import { type Demand, type Pool, Scheduler, type Wait } from "../apps/gateway/src/schedule.ts";
import { environment } from "./environment.ts";

environment();
let now = 1;
const pool: Pool = {
  host: "sample",
  region: "eu",
  deployments: ["primary", "secondary"],
  rpm: 600,
  tpm: 6000,
  streams: 90,
};
const job: Demand = {
  scope: crypto.randomUUID(),
  plan: "Free",
  kind: "chat",
  deployment: "primary",
  host: "sample",
  region: "eu",
  quota: 90,
  tokens: 5,
  until: 10000000,
};
const signal = new AbortController().signal;
function create(changes: Partial<Pool> = {}) {
  const scheduler = new Scheduler<number, number>([{ ...pool, ...changes }], () => now, "empty");
  assert(scheduler.rotate("sample", "eu", 1, async (_, n) => n));
  return scheduler;
}
type Clock = ReturnType<typeof create>;
async function slot(s: Clock, d = job) {
  const result = await s.acquire(d, signal);
  assert(typeof result !== "string");
  return result;
}
for (const [plan, normal, peak] of [
  ["Free", 1, 2],
  ["One", 3, 10],
  ["Plus", 5, 15],
  ["Pro", 10, 20],
  ["Ultra", 20, 40],
  ["Max", 35, 70],
] as const) {
  const s = create();
  const d = { ...job, plan };
  const slots = await Promise.all(Array.from({ length: normal }, () => slot(s, d)));
  const control = new AbortController();
  const reason: Wait[] = [];
  const blocked = s.acquire({ ...d, deployment: "secondary" }, control.signal, (w) =>
    reason.push(w),
  );
  assert.equal(reason[0]?.reason, "account");
  control.abort();
  assert.equal(await blocked, "cancelled");
  s.capacity(true);
  while (slots.length < peak) slots.push(await slot(s, d));
  const next = s.acquire(d, signal, (w) => reason.push(w));
  assert.equal(reason.length, 2);
  s.capacity(false);
  assert.deepEqual(
    await Promise.all(slots.map((x) => x.start(2, now)?.reply)),
    new Array(peak).fill(2),
  );
  while (slots.length >= normal) slots.pop()?.close();
  const extra = await next;
  assert(typeof extra !== "string");
  extra.close();
  for (const x of slots) x.close();
}
for (const [kind, limit] of [
  ["chat", 15],
  ["agent", 30],
  ["subagent", 60],
  ["workflow", 120],
  ["background", 300],
] as const) {
  const s = create();
  const active = await slot(s);
  const queue = s.acquire({ ...job, kind }, signal);
  now += limit * 1000;
  active.close();
  assert.equal(await queue, "expired");
  const blocker = await slot(s);
  const almost = slot(s, { ...job, kind });
  now += limit * 1000 - 1;
  blocker.close();
  (await almost).close();
}
for (const age of [0, 20000]) {
  const s = create();
  const active = await slot(s);
  const idle = slot(s, { ...job, kind: "background" });
  now += age;
  const chat = slot(s);
  active.close();
  assert.equal(
    await Promise.race([idle.then(() => "idle"), chat.then(() => "chat")]),
    age ? "idle" : "chat",
  );
  (await (age ? idle : chat)).close();
  (await (age ? chat : idle)).close();
}
for (const changes of [{ rpm: 1 }, { tpm: 9 }]) {
  const s = create(changes);
  const d = { ...job, kind: "background" } as const;
  const old = await slot(s, d);
  assert.equal(await old.start(1, now)?.reply, 1);
  assert.equal(old.start(2, now), undefined);
  old.close();
  old.close();
  s.rotate("sample", "eu", 2, async () => 3);
  now += 59999;
  const log: Wait[] = [];
  const next = s.acquire(d, signal, (w) => log.push(w));
  assert.deepEqual(log, [{ reason: "throughput", estimateMs: 1 }]);
  now++;
  s.tick();
  const lease = await next;
  assert(typeof lease !== "string");
  lease.close();
}
const vault = new Scheduler<number, number>(
  [pool, { ...pool, region: "us", deployments: ["remote"] }],
  () => now,
  "empty",
);
const stream = Promise.withResolvers<number>();
let reads = 0;
vault.rotate("sample", "eu", 1, async (_, _n, feedback) => {
  reads++;
  await stream.promise;
  feedback("unauthorized");
  return 1;
});
vault.rotate("sample", "us", 1, async () => 4);
assert.equal(await vault.acquire({ ...job, region: "us" }, signal), "unavailable");
const old = await slot(vault);
assert.equal(reads, 0);
const started = old.start(42, now);
assert.equal(reads, 1);
const other = { ...job, scope: crypto.randomUUID() };
const prepared = await slot(vault, other);
assert(
  vault.rotate("sample", "eu", 2, async (_, n, feedback) => {
    if (n === 0) feedback("throttle", 5000);
    else feedback("unauthorized");
    return 2;
  }),
);
assert.equal(prepared.start(0, now), undefined);
prepared.close();
const replacement = await slot(vault, other);
assert.equal(await replacement.start(0, now)?.reply, 2);
replacement.close();
stream.resolve(1);
assert.equal(await started?.reply, 1);
old.close();
const log: Wait[] = [];
const wait = vault.acquire(job, signal, (w) => log.push(w));
assert.deepEqual(log, [{ reason: "cooldown", estimateMs: 5000 }]);
now += 5000;
vault.tick();
const ref = await wait;
assert(typeof ref !== "string");
assert.equal(await ref.start(1, now)?.reply, 2);
ref.close();
assert.equal(await vault.acquire(job, signal), "unavailable");
assert(!vault.rotate("sample", "eu", 2, async () => 2));
const us = await slot(vault, { ...job, region: "us", deployment: "remote" });
assert.equal(await us.start(5, now)?.reply, 4);
vault.drain("sample", "us");
us.close();
assert.equal(
  await vault.acquire({ ...job, region: "us", deployment: "remote" }, signal),
  "unavailable",
);

{
  const s = create();
  const first = await slot(s);
  const abort = new AbortController();
  const queued = Array.from({ length: 64 }, () => s.acquire(job, abort.signal));
  assert.equal(await s.acquire(job, signal), "busy");
  const second = await slot(s, other);
  second.close();
  abort.abort();
  assert.deepEqual(await Promise.all(queued), new Array(64).fill("cancelled"));
  const remaining = s.acquire(job, signal);
  now--;
  first.close();
  assert.equal(await remaining, "unavailable");
  assert.equal(await s.acquire(job, signal), "unavailable");
  now++;
  (await slot(s)).close();
}
{
  const s = create({ streams: 1 });
  const gate = Promise.withResolvers<number>();
  s.rotate("sample", "eu", 2, () => gate.promise);
  const a = await slot(s);
  const begun = a.start(1, now);
  assert(begun);
  a.close();
  const notes: Wait[] = [];
  const next = s.acquire(other, signal, (w) => notes.push(w));
  assert.equal(notes[0]?.reason, "capacity");
  gate.reject(new Error("private metadata"));
  await assert.rejects(begun.reply, { message: "Unknown delivery" });
  const b = await next;
  assert(typeof b !== "string");
  b.close();
  s.rotate("sample", "eu", 3, () => {
    throw new Error("private metadata");
  });
  const c = await slot(s);
  const started = c.start(1, now);
  assert(started);
  await assert.rejects(started.reply, { message: "Unknown delivery" });
  c.close();
}

{
  const s = create({ tpm: 10 });
  const first = await slot(s, { ...job, tokens: 1 });
  await first.start(1, now)?.reply;
  first.close();
  now += 59000;
  const next = await slot(s, { ...job, tokens: 9 });
  await next.start(1, now)?.reply;
  next.close();
  now += 999;
  const log: Wait[] = [];
  const waiting = s.acquire({ ...job, tokens: 9, kind: "workflow" }, signal, (w) => log.push(w));
  assert.deepEqual(log, [{ reason: "throughput", estimateMs: 59001 }]);
  now += 59001;
  s.tick();
  const result = await waiting;
  assert(typeof result !== "string");
  result.close();
}
{
  const s = create({ rpm: 1, tpm: 5 });
  const abort = new AbortController();
  const first = await s.acquire({ ...job, quota: 1 }, abort.signal);
  assert(typeof first !== "string");
  const log: Wait[] = [];
  const queued = s.acquire({ ...other, quota: 1 }, signal, (w) => log.push(w));
  assert.equal(log[0]?.reason, "deployment");
  abort.abort();
  const granted = await queued;
  assert(typeof granted !== "string");
  assert.equal(first.start(1, now), undefined);
  first.close();
  assert.equal(await granted.start(2, now)?.reply, 2);
  granted.close();
}
{
  const s = create({ streams: 1 });
  const hold = await slot(s);
  const signalGroup = new AbortController();
  const blocked = Array.from({ length: 8 }, () => crypto.randomUUID());
  const waiting = Array.from({ length: 512 }, (_, i) =>
    s.acquire({ ...job, scope: blocked[i % 8] ?? job.scope }, signalGroup.signal),
  );
  assert.equal(await s.acquire(other, signal), "busy");
  signalGroup.abort();
  assert((await Promise.all(waiting)).every((t) => t === "cancelled"));
  const next = s.acquire(other, signal, () => {
    throw new Error("observer");
  });
  hold.close();
  const ready = await next;
  assert(typeof ready !== "string");
  assert.equal(ready.start(1, now - 1), undefined);
  assert.equal(ready.start(1, now + 1), undefined);
  assert.equal(await ready.start(1, now)?.reply, 1);
  ready.close();
}
{
  const s = new Scheduler<number, number>([pool], () => now, "restart");
  s.rotate("sample", "eu", 1, async (_, n) => n);
  assert.equal(await s.acquire(job, signal), "unavailable");
  assert.equal(await s.resume(() => Promise.resolve(true)), false);
  now += 300000;
  assert.equal(await s.resume(() => Promise.resolve(false)), false);
  assert.equal(await s.acquire(job, signal), "unavailable");
  assert(await s.resume(() => Promise.resolve(true)));
  (await slot(s)).close();
}
{
  const s = create();
  const gate = Promise.withResolvers<void>();
  s.rotate("sample", "eu", 2, async (_, n, report) => {
    await gate.promise;
    report("throttle", Number.MAX_SAFE_INTEGER);
    return n;
  });
  const old = await slot(s);
  const running = old.start(1, now);
  assert(running);
  s.rotate("sample", "eu", 3, async (_, n) => n);
  now--;
  gate.resolve();
  assert.equal(await running.reply, 1);
  now++;
  old.close();
  (await slot(s)).close();
}
for (const delay of [Number.MAX_SAFE_INTEGER, Number.NaN, Infinity, -1]) {
  const s = create();
  s.rotate("sample", "eu", 2, async (_, n, report) => {
    report("throttle", delay);
    return n;
  });
  const lease = await slot(s);
  await lease.start(1, now)?.reply;
  lease.close();
  const expected = delay === Number.MAX_SAFE_INTEGER ? 300000 : 1000;
  const waits: Wait[] = [];
  const abort = new AbortController();
  const waiting = s.acquire({ ...job, kind: "background" }, abort.signal, (w) => waits.push(w));
  assert.deepEqual(waits, [{ reason: "cooldown", estimateMs: expected }]);
  abort.abort();
  assert.equal(await waiting, "cancelled");
  now += expected;
  (await slot(s)).close();
}
{
  const start = Date.UTC(2026, 11, 22);
  const sample = {
    scope: job.scope,
    operation: "request",
    attempt: "a-one",
    model: "one",
    queueMs: 0,
    firstMs: 1,
    durationMs: 10,
    kind: "stream",
    result: "ok",
    tokensPerSecond: 2,
    ended: start + 40,
  } as const;
  const minute = observations(start, () => true);
  minute.observe(sample);
  minute.observe({ ...sample });
  const { internal } = minute.close(start + 60000);
  assert(internal.complete);
  assert.equal(internal.generation.samples, 1);
  minute.observe({ ...sample, attempt: "late" });
  for (const other of [
    { tokensPerSecond: 3 },
    { tokensPerSecond: Number.NaN },
    { ended: start + 60000 },
    { firstMs: 11 },
  ]) {
    const invalid = observations(start, () => true);
    invalid.observe(sample);
    invalid.observe({ ...sample, ...other });
    assert(!invalid.close(start + 60000).internal.complete);
  }
}
console.log("Private gateway pools, six plan ranges and five queue deadlines passed");
