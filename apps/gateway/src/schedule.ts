import { planName } from "@portal/contracts/access";
import { modelId } from "@portal/contracts/catalog";
import { concurrency } from "@portal/contracts/checkout";
import { jobClass } from "@portal/contracts/gateway";
import { z } from "zod";

export const waitMs = {
  chat: 15000,
  agent: 30000,
  subagent: 60000,
  workflow: 120000,
  background: 300000,
};
const priority = { chat: 3, agent: 2, subagent: 1, workflow: 1, background: 0 };
const number = z.int().positive();
const destination = z.strictObject({
  host: modelId,
  region: z.enum(["eu", "us"]),
  deployments: z.array(modelId).min(1).max(256),
  streams: number.max(1024),
  rpm: number.max(100000),
  tpm: number,
});

import { termCapacity } from "@portal/contracts/gateway";

const demand = destination.pick({ host: true, region: true }).extend({
  deployment: modelId,
  scope: z.uuid().toLowerCase(),
  plan: planName,
  capacity: termCapacity.optional(),
  kind: jobClass,
  tokens: number,
  quota: number,
  until: number,
});
export type Demand = z.infer<typeof demand>;
export type Pool = z.infer<typeof destination>;
export type Wait = {
  reason: "account" | "deployment" | "capacity" | "cooldown" | "throughput";
  estimateMs: number;
};
type Feedback = "unauthorized" | "throttle";
export type Transport<I, O> = (
  deployment: string,
  input: I,
  feedback: (cause: Feedback, delayMs?: number) => void,
) => Promise<O>;
export type Lease<I, O> = {
  start(input: I, dispatchAt: number): { reply: Promise<O> } | undefined;
  close(): void;
  reconciled(): void;
};
type Ticket<I, O> = Lease<I, O> | "cancelled" | "expired" | "unavailable" | "busy";
type Usage = { tokens: number; sent?: number };
type Generation<I, O> = { revision: number; attach: Transport<I, O> };
type Lane<I, O> = Pool & {
  active: number;
  until: number;
  revision: number;
  key: Generation<I, O> | undefined;
  sent: Set<Usage>;
  tokens: number;
  preparing: number;
};
type Waiting<I, O> = {
  request: Demand;
  pool: Lane<I, O>;
  at: number;
  signal: AbortSignal;
  complete: (value: Ticket<I, O>) => void;
};
function rank(request: Demand, at: number, now: number) {
  return priority[request.kind] + Math.floor((now - at) / 5000);
}
function prune<I, O>(p: Lane<I, O>, now: number) {
  // Insert in send order. Preparation consumes the same quota until abandoned.
  for (const entry of p.sent) {
    const end = (entry.sent ?? Infinity) + 60000;
    if (end > now) return end;
    p.sent.delete(entry);
    p.tokens -= entry.tokens;
  }
  return Infinity;
}

// Waking on the first expiry is cheap. Estimate actual room only for a waiting host.
function estimate<I, O>(pool: Lane<I, O>, demand: Demand, now: number, wait: Wait) {
  if (wait.reason !== "throughput") return wait.estimateMs;
  let tokens = pool.tokens,
    requests = pool.sent.size + pool.preparing;
  for (const item of pool.sent) {
    tokens -= item.tokens;
    requests--;
    if (tokens <= pool.tpm - demand.tokens && requests < pool.rpm && item.sent !== undefined)
      return item.sent + 60000 - now;
  }
  return 1000;
}

// One coordinator per isolated environment. A slot protects capacity only.
// Supply a generation-bound vault adapter, never a key or a caller-provided URL.
export class Scheduler<I, O> {
  readonly #pools = new Map<string, Lane<I, O>>();
  readonly #accounts = new Map<string, number>();
  readonly #routes = new Map<string, number>();
  readonly #waiting = new Set<Waiting<I, O>>();
  #peak = false;
  #resumeAt: number | undefined;
  #timer: ReturnType<typeof setTimeout> | undefined;
  #last = 0;
  constructor(
    pools: Pool[],
    private readonly time: () => number,
    startup: "empty" | "restart",
  ) {
    if (startup !== "empty")
      this.#resumeAt = this.#now() === undefined ? Infinity : this.#last + 300000;
    for (const raw of pools) {
      const p = destination.parse(raw);
      const id = `${p.host}/${p.region}`;
      if (this.#pools.has(id)) throw new Error("Duplicate pool");
      this.#pools.set(id, {
        ...p,
        active: 0,
        revision: 0,
        key: undefined,
        sent: new Set(),
        tokens: 0,
        preparing: 0,
        until: 0,
      });
    }
  }
  #now() {
    let value: number;
    try {
      value = this.time();
    } catch {
      return;
    }
    if (!Number.isSafeInteger(value) || value < this.#last) return;
    this.#last = value;
    return value;
  }
  // The isolated supervisor must inspect every scope served by this instance.
  // Wait out the longest cooldown as well as the rolling quota before reopening.
  async resume(drained: () => Promise<boolean>) {
    const now = this.#now();
    if (
      this.#resumeAt === undefined ||
      now === undefined ||
      now < this.#resumeAt ||
      !(await drained())
    )
      return false;
    this.#resumeAt = undefined;
    return true;
  }
  rotate(host: string, region: Pool["region"], revision: number, attach: Transport<I, O>) {
    const p = this.#pools.get(`${host}/${region}`);
    if (
      !p ||
      typeof attach !== "function" ||
      !Number.isSafeInteger(revision) ||
      revision <= p.revision
    )
      return false;
    p.key = { revision, attach };
    p.revision = revision;
    this.tick();
    return true;
  }
  drain(host: string, region: Pool["region"]) {
    const p = this.#pools.get(`${host}/${region}`);
    if (p) p.key = undefined;
    this.tick();
  }
  capacity(burst: boolean) {
    this.#peak = burst;
    this.tick();
  }
  #wait(p: Lane<I, O>, d: Demand, now: number): Wait | undefined {
    if (p.until > now) return { reason: "cooldown", estimateMs: p.until - now };
    const max = (d.capacity ?? concurrency[d.plan])[this.#peak ? 1 : 0];
    if ((this.#accounts.get(d.scope) ?? 0) >= max) return { reason: "account", estimateMs: 1000 };
    if ((this.#routes.get(d.deployment) ?? 0) >= d.quota)
      return { reason: "deployment", estimateMs: 1000 };
    if (p.active >= p.streams) return { reason: "capacity", estimateMs: 1000 };
    const reset = prune(p, now);
    if (p.sent.size + p.preparing >= p.rpm || p.tokens > p.tpm - d.tokens)
      return { reason: "throughput", estimateMs: Number.isFinite(reset) ? reset - now : 1000 };
  }
  async acquire(
    raw: Demand,
    signal: AbortSignal,
    notify?: (w: Wait) => void,
  ): Promise<Ticket<I, O>> {
    const d = demand.parse(raw);
    const pool = this.#pools.get(`${d.host}/${d.region}`);
    if (
      this.#resumeAt !== undefined ||
      !pool?.key ||
      !pool.deployments.includes(d.deployment) ||
      d.tokens > pool.tpm
    )
      return "unavailable";
    if (signal.aborted) return "cancelled";
    const now = this.#now();
    if (now === undefined) return "unavailable";
    d.until = Math.min(d.until, now + waitMs[d.kind]);
    if (now >= d.until) return "expired";
    if (this.#full(d.scope)) {
      if (this.#wait(pool, d, now)) return "busy";
      return this.#lease({ request: d, pool, signal });
    }
    const pending = Promise.withResolvers<Ticket<I, O>>();
    const abort = () => this.tick();
    const ticket: Waiting<I, O> = {
      request: d,
      pool,
      at: now,
      signal,
      complete: (result) => {
        this.#waiting.delete(ticket);
        signal.removeEventListener("abort", abort);
        pending.resolve(result);
      },
    };
    signal.addEventListener("abort", abort, { once: true });
    this.#waiting.add(ticket);
    this.tick();
    if (this.#waiting.has(ticket) && notify) {
      const wait = this.#wait(pool, d, now);
      if (wait) {
        try {
          notify({ ...wait, estimateMs: Math.min(estimate(pool, d, now, wait), d.until - now) });
        } catch {
          // Notifications are advisory. AbortSignal owns cancellation.
        }
      }
    }
    return pending.promise;
  }
  #full(scope: string) {
    if (this.#waiting.size < 64) return false;
    this.tick();
    return (
      this.#waiting.size >= 512 ||
      [...this.#waiting].filter((t) => t.request.scope === scope).length >= 64
    );
  }
  tick() {
    clearTimeout(this.#timer);
    const now = this.#now();
    if (now === undefined) {
      for (const t of this.#waiting) t.complete("unavailable");
      return;
    }
    let delay = Infinity;
    const score = (t: Waiting<I, O>) => rank(t.request, t.at, now);
    for (const t of [...this.#waiting].sort((a, b) => score(b) - score(a))) {
      if (t.signal.aborted) t.complete("cancelled");
      else if (now >= t.request.until) t.complete("expired");
      else if (!t.pool.key) t.complete("unavailable");
      else {
        const w = this.#wait(t.pool, t.request, now);
        if (!w) t.complete(this.#lease(t));
        else delay = Math.min(delay, t.request.until - now, w.estimateMs);
      }
    }
    if (Number.isFinite(delay)) this.#timer = setTimeout(() => this.tick(), delay);
  }
  #lease(t: Pick<Waiting<I, O>, "pool" | "request" | "signal">): Lease<I, O> {
    const { pool: p, request: d } = t;
    const key = p.key;
    const unit: Usage = { tokens: d.tokens };
    p.preparing++;
    p.tokens += unit.tokens;
    p.active++;
    const adjust = (map: Map<string, number>, id: string, delta: number) => {
      const count = (map.get(id) ?? 0) + delta;
      if (count) map.set(id, count);
      else map.delete(id);
    };
    const count = (delta: number) => {
      adjust(this.#accounts, d.scope, delta);
      adjust(this.#routes, d.deployment, delta);
    };
    count(1);
    let closed = false;
    let running = false;
    let released = false;
    const release = () => {
      if (released) return;
      released = true;
      p.active--;
      count(-1);
      this.tick();
    };
    const feedback = (cause: Feedback, ms = 1000) => {
      if (cause === "unauthorized" && p.key === key) p.key = undefined;
      if (cause === "throttle" && p.key === key) {
        const delay = Number.isSafeInteger(ms) && ms > 0 ? Math.min(ms, 300000) : 1000;
        const at = this.#now();
        if (at === undefined) p.key = undefined;
        else p.until = Math.max(p.until, Math.min(Number.MAX_SAFE_INTEGER, at + delay));
      }
      this.tick();
    };
    const close = () => {
      if (closed) return;
      closed = true;
      t.signal.removeEventListener("abort", close);
      if (unit.sent === undefined) {
        p.preparing--;
        p.tokens -= unit.tokens;
      }
      if (!running) release();
    };
    t.signal.addEventListener("abort", close, { once: true });
    return {
      start: (input, dispatchAt) => {
        const now = this.#now();
        if (
          now === undefined ||
          dispatchAt !== now ||
          closed ||
          unit.sent !== undefined ||
          !key ||
          p.key !== key ||
          t.signal.aborted ||
          now >= d.until ||
          p.until > now
        )
          return;
        t.signal.removeEventListener("abort", close);
        unit.sent = now;
        p.preparing--;
        p.sent.add(unit);
        running = true;
        const send = async () => {
          try {
            return await key.attach(d.deployment, input, feedback);
          } catch {
            throw new Error("Unknown delivery");
          } finally {
            running = false;
            if (closed) release();
          }
        };
        return { reply: send() };
      },
      close,
      // Only a verified terminal receipt can free an abandoned transport early.
      reconciled: () => {
        close();
        release();
      },
    };
  }
}
