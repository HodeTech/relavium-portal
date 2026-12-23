import assert from "node:assert/strict";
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
  const scheduler = new Scheduler<number, number>([{ ...pool, ...changes }], () => now);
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
  assert.deepEqual(await Promise.all(slots.map((x) => x.start(2)?.reply)), Array(peak).fill(2));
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
  assert.equal(await old.start(1)?.reply, 1);
  assert.equal(old.start(2), undefined);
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
const started = old.start(42);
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
assert.equal(prepared.start(0), undefined);
prepared.close();
const replacement = await slot(vault, other);
assert.equal(await replacement.start(0)?.reply, 2);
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
assert.equal(await ref.start(1)?.reply, 2);
ref.close();
assert.equal(await vault.acquire(job, signal), "unavailable");
assert(!vault.rotate("sample", "eu", 2, async () => 2));
const us = await slot(vault, { ...job, region: "us", deployment: "remote" });
assert.equal(await us.start(5)?.reply, 4);
vault.drain("sample", "us");
us.close();
assert.equal(
  await vault.acquire({ ...job, region: "us", deployment: "remote" }, signal),
  "unavailable",
);
console.log("Private gateway pools, six plan ranges and five queue deadlines passed");
