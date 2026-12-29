import {
  type Address,
  type Admission,
  type Authority,
  address,
  hostView,
  type Intent,
  intent,
  type Report,
  report,
  type Transfer,
  ticket,
  type View,
} from "@portal/contracts/gateway";
import { z } from "zod";
import { type Lease, type Scheduler, type Wait, waitMs } from "./schedule.ts";

export type Frame =
  | { event: "waiting"; wait: Wait }
  | { event: "ack"; id: Address; model: string }
  | { event: "progress"; bytes: Uint8Array }
  | { event: "usage"; view: View }
  | { event: "terminal"; status: Outcome["state"] };
export type Host = { signal: AbortSignal; emit: (frame: Frame) => void };
export type Outcome =
  | View
  | { state: "lookup" | "interrupted" | "timeout"; id: Address }
  | { state: "denied" | "cancelled" | "expired" | "busy" | "unavailable" };
export type Submission = {
  attempt: string;
  body: Uint8Array;
  format: Intent["format"];
  cache: Intent["cache"];
  output: number;
  reasoning: number;
  tool: number;
  deadline: number;
  signal: AbortSignal;
  accepted: () => Promise<void>;
  outputBytes: (chunk: Uint8Array) => void;
};
export type Result = Report | { state: "accepted" };
export type { Sample } from "./observation.ts";

import type { Sample } from "./observation.ts";

type Fleet = Scheduler<Submission, Reply>;
type Control = (
  id: Address,
  cancel: boolean,
  signal: AbortSignal,
  write: (bytes: Uint8Array) => void,
) => Promise<Reply>;
type RecordSample = (value: Sample) => void | Promise<void>;
const chunkLimit = 1024 * 1024;
const bytes = z
  .instanceof(Uint8Array)
  .refine((b) => b.byteLength > 0 && b.byteLength <= chunkLimit);
const key = (id: Address) => [id.scope, id.operation, id.attempt].join("/");
function matches(v: Address, id: Address) {
  return v.scope === id.scope && v.operation === id.operation && v.attempt === id.attempt;
}
function checked(raw: unknown, id: Omit<Address, "attempt"> & { attempt?: string }) {
  const v = hostView.parse(raw);
  if (
    v.scope !== id.scope ||
    v.operation !== id.operation ||
    (id.attempt && id.attempt !== v.attempt)
  )
    throw new Error("Address");
  return v;
}
const receipt = z.strictObject({
  attempt: address.shape.attempt,
  result: z.union([report, z.strictObject({ state: z.literal("accepted") })]),
});
export type Reply = z.infer<typeof receipt>;
function resultOf(raw: unknown, id: Address) {
  const response = receipt.parse(raw);
  if (response.attempt !== id.attempt) throw new Error("Attempt");
  return response.result;
}
const lookup = (id: Address): Outcome => ({ state: "lookup", id });
const never = () => undefined;
function emit(host: Host, frame: Frame) {
  if (host.signal.aborted) return false;
  try {
    host.emit(frame);
    return true;
  } catch {
    return false;
  }
}
function delivery(host: Host, state: Outcome) {
  if ("usage" in state && state.usage) emit(host, { event: "usage", view: structuredClone(state) });
  emit(host, { event: "terminal", status: state.state });
  return state;
}
function deadline(signal: AbortSignal, ms: number) {
  const timer = new AbortController();
  const stop = setTimeout(() => timer.abort(), ms);
  return { signal: AbortSignal.any([timer.signal, signal]), clear: () => clearTimeout(stop) };
}
async function bounded<T>(result: Promise<T>, signal: AbortSignal) {
  const interrupted = Promise.withResolvers<never>();
  const abort = () => interrupted.reject(new Error("Interrupted"));
  signal.addEventListener("abort", abort, { once: true });
  if (signal.aborted) abort();
  try {
    return await Promise.race([result, interrupted.promise]);
  } finally {
    signal.removeEventListener("abort", abort);
  }
}
type Call = {
  token: string;
  r: Intent;
  body: Uint8Array;
  host: Host;
  signal: AbortSignal;
  until: number;
};
type AttemptResult = { value: Outcome; replace?: string };
// All scoped service adapters sharing a scheduler also share outstanding work.
const maxTransfer = 10 * chunkLimit;
function stopped(c: Call, signal: AbortSignal): AttemptResult {
  if (c.host.signal.aborted) return { value: { state: "cancelled" } };
  return { value: { state: signal.aborted ? "expired" : "denied" } };
}
type Progress = {
  first?: number;
  accepted: boolean;
  closed: boolean;
  bytes: number;
  lost: boolean;
};
type Timing = { at: number; queueMs: number; model: string };
function interruption(c: Call, progress: Progress, now: number): Sample["result"] {
  if (now >= c.r.deadline || (c.signal.aborted && !c.host.signal.aborted)) return "timeout";
  if (progress.first !== undefined) return "interrupted";
  return c.host.signal.aborted ? "cancel" : "uncertain";
}
function outcomeOf(proof: Extract<Report, { state: "settled" }>): Sample["result"] {
  if (proof.outcome === "success") return "ok";
  return proof.outcome === "cancelled" ? "cancel" : "supplier";
}
function finalReceipt(
  proof: Extract<Report, { state: "settled" }>,
  canReplace: boolean,
): Extract<Report, { state: "settled" }> {
  if (canReplace || !proof.safeFailure) return proof;
  const { safeFailure: _, ...ordinary } = proof;
  return ordinary;
}
// Transient request copies and pending media have separate scheduler-wide budgets.
class BufferBudget {
  constructor(
    private readonly perScope: number,
    private readonly limit: number,
  ) {}
  #total = 0;
  readonly #scopes = new Map<string, number>();
  reserve(scope: string, size: number) {
    const n = Math.max(size, 65536); // Also cap the number of tiny concurrent preparations.
    const used = this.#scopes.get(scope) ?? 0;
    if (used + n > this.perScope || this.#total + n > this.limit) return;
    this.#scopes.set(scope, used + n);
    this.#total += n;
    return () => {
      this.#total -= n;
      const left = (this.#scopes.get(scope) ?? 0) - n;
      if (left) this.#scopes.set(scope, left);
      else this.#scopes.delete(scope);
    };
  }
}
// Only a single, bounded terminal response can deliver a job. Provisional
// responses never expose a partial file or carry bytes across polls.
class MediaTransfer {
  readonly #chunks: Uint8Array[] = [];
  #size = 0;
  #closed = false;
  #invalid = false;
  #release: (() => void) | undefined;
  constructor(private readonly signal: AbortSignal) {}
  reserve(budget: BufferBudget, scope: string) {
    this.signal.throwIfAborted();
    this.#release = budget.reserve(scope, maxTransfer);
    if (!this.#release) return false;
    this.signal.addEventListener("abort", this.dispose, { once: true });
    return true;
  }
  dispose = () => {
    this.signal.removeEventListener("abort", this.dispose);
    this.#chunks.length = 0;
    this.#release?.();
    this.#release = undefined;
  };
  get seen() {
    return this.#size > 0 || this.#invalid;
  }
  get available() {
    return this.#size > 0 && !this.#invalid && !this.signal.aborted;
  }
  receive = (chunk: Uint8Array) => {
    if (this.#closed) throw new Error("Transfer ended");
    if (
      !this.#release ||
      this.signal.aborted ||
      !bytes.safeParse(chunk).success ||
      this.#size + chunk.length > maxTransfer
    ) {
      this.#invalid = true;
      return;
    }
    if (this.#invalid) return;
    // Coalesce tiny writes so each transfer retains at most ten buffers.
    let offset = 0;
    while (offset < chunk.length) {
      const used = this.#size % chunkLimit;
      const index = Math.floor(this.#size / chunkLimit);
      this.#chunks[index] ??= new Uint8Array(chunkLimit);
      const page = this.#chunks[index];
      const count = Math.min(chunkLimit - used, chunk.length - offset);
      page.set(chunk.subarray(offset, offset + count), used);
      offset += count;
      this.#size += count;
    }
  };
  close() {
    this.#closed = true;
  }
  forward(host: Host) {
    if (!this.available) return false;
    let remaining = this.#size;
    for (const chunk of this.#chunks) {
      const data = remaining < chunkLimit ? chunk.slice(0, remaining) : chunk;
      if (!emit(host, { event: "progress", bytes: data }) || this.signal.aborted) return false;
      remaining -= data.length;
    }
    return remaining === 0;
  }
}
class Coordination {
  readonly bodies = new BufferBudget(8 * chunkLimit, 32 * chunkLimit);
  readonly media = new BufferBudget(2 * maxTransfer, 4 * maxTransfer);
  readonly tail = new Map<string, Promise<void>>();
  readonly pending = new Map<string, () => void>();
  readonly active = new Set<string>();
  readonly checking = new Set<string>();
}
const coordinators = new WeakMap<Fleet, Coordination>();
export class Dispatch {
  readonly #shared: Coordination;
  constructor(
    private readonly authority: Authority,
    private readonly scheduler: Fleet,
    private readonly time: () => number,
    private readonly control: Control,
    private readonly observe: RecordSample,
  ) {
    this.#shared = coordinators.get(scheduler) ?? new Coordination();
    coordinators.set(scheduler, this.#shared);
  }
  #sample(s: Sample) {
    try {
      void Promise.resolve(this.observe(s)).catch(never);
    } catch {
      /* Independent local observation. */
    }
  }
  // Serialize only the transition through first confirmed send. Streams run concurrently.
  async #turn(scope: string, signal: AbortSignal) {
    const prev = this.#shared.tail.get(scope) ?? Promise.resolve();
    const next = Promise.withResolvers<void>();
    this.#shared.tail.set(scope, next.promise);
    const leave = () => {
      next.resolve();
      if (this.#shared.tail.get(scope) === next.promise) this.#shared.tail.delete(scope);
    };
    try {
      await bounded(prev, signal);
      return leave;
    } catch (error) {
      void prev.then(leave);
      throw error;
    }
  }
  async run(token: string, raw: unknown, input: unknown, host: Host): Promise<Outcome> {
    const r = intent.safeParse(raw).data;
    const now = this.time();
    if (
      !r ||
      !bytes.safeParse(input).success ||
      !(input instanceof Uint8Array) ||
      r.deadline <= now ||
      r.deadline > now + 3600000
    )
      return delivery(host, { state: "denied" });
    const release = this.#shared.bodies.reserve(r.scope, input.length);
    if (!release) return delivery(host, { state: "busy" });
    const timer = deadline(host.signal, r.deadline - now);
    const call = {
      token,
      r,
      body: new Uint8Array(input),
      host,
      signal: timer.signal,
      until: Math.min(now + waitMs[r.kind], r.deadline),
    };
    try {
      const first = await this.#attempt(call, null);
      if (
        first.replace &&
        r.alternatives.length &&
        !timer.signal.aborted &&
        this.time() < call.until
      ) {
        if ("usage" in first.value && first.value.usage)
          emit(host, { event: "usage", view: structuredClone(first.value) });
        const second = await this.#attempt(call, first.replace);
        if ("attempt" in second.value || "id" in second.value) return delivery(host, second.value);
        emit(host, { event: "terminal", status: first.value.state });
        return first.value;
      }
      return delivery(host, first.value);
    } finally {
      release();
      timer.clear();
    }
  }
  async #attempt(c: Call, previous: string | null): Promise<AttemptResult> {
    const { r, signal } = c;
    const id = { scope: r.scope, operation: r.operation, attempt: `a-${crypto.randomUUID()}` };
    const queued = this.time();
    const wait = deadline(signal, Math.max(0, c.until - queued));
    try {
      signal.throwIfAborted();
      const permit = await bounded(
        this.authority.prepare(c.token, r, c.body.length, id.attempt, c.until, previous),
        wait.signal,
      );
      const t = ticket.parse(permit.ticket);
      if (
        !matches(t, id) ||
        t.until !== c.until ||
        t.region !== r.region ||
        (t.model !== r.offer && !r.alternatives.includes(t.model))
      )
        throw new Error("Ticket");
      const slot = await this.scheduler.acquire(
        {
          scope: id.scope,
          kind: r.kind,
          plan: r.plan,
          ...(t.capacity ? { capacity: t.capacity } : {}),
          quota: t.quota,
          host: t.host,
          region: t.region,
          deployment: t.deployment,
          until: t.until,
          tokens: c.body.length + r.output + r.reasoning + r.tool,
        },
        signal,
        (wait) => emit(c.host, { event: "waiting", wait }),
      );
      if (typeof slot === "string") return { value: { state: slot } };
      return await this.#launch(c, id, permit, slot, wait, queued, t.model);
    } catch {
      return stopped(c, wait.signal);
    } finally {
      wait.clear();
    }
  }
  async #launch(
    c: Call,
    id: Address,
    permit: Admission,
    slot: Lease<Submission, Reply>,
    wait: ReturnType<typeof deadline>,
    queued: number,
    model: string,
  ): Promise<AttemptResult> {
    let leave: () => void = never;
    let held = false;
    const handoff: { reply?: Promise<Reply>; at: number } = { at: 0 };
    this.#shared.active.add(key(id));
    try {
      if (this.#shared.tail.has(id.scope)) {
        emit(c.host, {
          event: "waiting",
          wait: {
            reason: "account",
            estimateMs: Math.max(0, Math.min(1000, c.until - this.time())),
          },
        });
      }
      leave = await this.#turn(id.scope, wait.signal);
      wait.signal.throwIfAborted();
      const queueMs = this.time() - queued;
      if (this.time() >= c.until) return { value: { state: "expired" } };
      held = true;
      await permit.hold();
      wait.signal.throwIfAborted();
      if (!(await permit.arm())) throw new Error("Denied");
      const upstream = this.#submission(c, permit, leave);
      // The callback is synchronous under the authority lock. Observe the promise
      // immediately, but do not wait on provider I/O inside the transaction.
      await permit.start((at) => {
        wait.signal.throwIfAborted();
        const send = slot.start(upstream.input, at);
        if (!send) return false;
        handoff.at = at;
        handoff.reply = send.reply;
        this.#track(id, slot, send.reply);
        emit(c.host, { event: "ack", id: { ...id }, model });
        return true;
      });
      wait.clear();
      if (!handoff.reply) throw new Error("Not submitted");
      return await this.#finish(c, id, handoff.reply, upstream, { at: handoff.at, queueMs, model });
    } catch {
      if (handoff.reply) return { value: lookup(id) };
      if (held && !(await this.#abandon(permit))) return { value: lookup(id) };
      return stopped(c, wait.signal);
    } finally {
      this.#shared.active.delete(key(id));
      slot.close();
      leave();
    }
  }
  #track(id: Address, slot: Lease<Submission, Reply>, reply: Promise<Reply>) {
    const k = key(id);
    this.#shared.pending.set(k, slot.reconciled);
    // #launch closes after processing the immediate receipt. On disconnect
    // the scheduler itself releases the closed lease when transport ends.
    const finished = () => this.#shared.pending.delete(k);
    void reply.then(finished, finished);
  }

  async #abandon(permit: Admission) {
    try {
      await permit.abandon();
      return true;
    } catch {
      return false;
    }
  }
  #submission(c: Call, a: Admission, leave: () => void) {
    const { signal, r, host } = c;
    const progress: Progress = {
      lost: false,
      accepted: false,
      closed: false,
      bytes: 0,
    };
    let acknowledgement: Promise<void> | undefined;
    const input: Submission = {
      attempt: a.ticket.attempt,
      body: new Uint8Array(c.body),
      format: r.format,
      cache: r.cache,
      output: r.output,
      reasoning: r.reasoning,
      tool: r.tool,
      signal,
      deadline: r.deadline,
      accepted: () => {
        acknowledgement ??= a.sent().then(() => {
          progress.accepted = true;
          leave();
        });
        return acknowledgement;
      },
      outputBytes: (chunk) => {
        if (
          !progress.accepted ||
          progress.closed ||
          signal.aborted ||
          this.time() >= r.deadline ||
          r.format === "image"
        )
          throw new Error("Unexpected frame");
        if (progress.lost) return;
        if (
          !bytes.safeParse(chunk).success ||
          progress.bytes + chunk.length > maxTransfer ||
          !emit(host, { event: "progress", bytes: new Uint8Array(chunk) })
        ) {
          progress.lost = true;
          return;
        }
        progress.bytes += chunk.length;
        progress.first ??= this.time();
      },
    };
    return { input, progress };
  }
  #release(id: Address) {
    this.#shared.pending.get(key(id))?.();
    this.#shared.pending.delete(key(id));
  }
  async #finish(
    c: Call,
    id: Address,
    reply: Promise<Reply>,
    upstream: { progress: Progress },
    timing: Timing,
  ): Promise<AttemptResult> {
    const p = upstream.progress;
    const metric: { result: Sample["result"]; output: number; finished?: number } = {
      result: "uncertain",
      output: 0,
    };
    try {
      const response = await bounded(reply, c.signal);
      metric.finished = this.time();
      p.closed = true;
      const proof = resultOf(response, id);
      if (proof.state === "accepted") {
        if (!p.accepted || c.r.format !== "image") throw new Error("Invalid job");
        metric.result = "accepted";
        return { value: await this.#status(c.token, id) };
      }
      if (proof.state === "void") {
        if (p.accepted) throw new Error("Conflicting evidence");
        await this.authority.record(id, proof);
        metric.result = proof.reason === "throttle" ? "throttle" : "supplier";
        return { value: await this.#status(c.token, id), replace: id.attempt };
      }
      return await this.#settle(c, id, proof, p, metric);
    } catch {
      if (metric.result === "uncertain") metric.result = interruption(c, p, this.time());
      return { value: lookup(id) };
    } finally {
      p.closed = true;
      this.#observeEnd(c, id, p, timing, metric);
    }
  }
  #observeEnd(
    c: Call,
    id: Address,
    p: Progress,
    timing: Timing,
    metric: { result: Sample["result"]; output: number; finished?: number },
  ) {
    const ended = metric.finished ?? this.time();
    this.#sample({
      ...id,
      result: metric.result,
      model: timing.model,
      ended,
      kind: c.r.format,
      queueMs: timing.queueMs,
      durationMs: ended - timing.at,
      ...(p.first !== undefined ? { firstMs: p.first - timing.at } : {}),
      ...(p.first !== undefined && ended > p.first && metric.output
        ? { tokensPerSecond: (1000 * metric.output) / (ended - p.first) }
        : {}),
    });
  }
  async #settle(
    c: Call,
    id: Address,
    proof: Extract<Report, { state: "settled" }>,
    p: Progress,
    metric: { result: Sample["result"]; output: number; finished?: number },
  ): Promise<AttemptResult> {
    const missing =
      proof.outcome === "success" &&
      (c.r.format === "image" || (proof.actual.output > 0 && !p.bytes));
    let transfer: Transfer | undefined;
    if ((metric.finished ?? 0) >= c.r.deadline) transfer = "timeout";
    else if (p.lost || missing) transfer = "interrupted";
    else if (p.bytes) transfer = "delivered";
    const bill = finalReceipt(proof, !transfer);
    await this.authority.record(id, bill, transfer);
    metric.output = proof.actual.output;
    if (transfer === "timeout" || transfer === "interrupted") {
      metric.result = transfer;
      return { value: { state: transfer, id } };
    }
    metric.result = outcomeOf(proof);
    const value = await this.#status(c.token, id);
    return bill.safeFailure ? { value, replace: id.attempt } : { value };
  }
  async #status(token: string, id: Address) {
    return checked(await this.authority.status(token, id), id);
  }
  async status(token: string, raw: unknown): Promise<Outcome> {
    try {
      const full = address.safeParse(raw).data;
      const id = full ?? address.omit({ attempt: true }).parse(raw);
      const result = full
        ? await this.#status(token, full)
        : checked(await this.authority.recover(token, id), id);
      if (!result.pending) this.#release(result);
      return result;
    } catch {
      return { state: "denied" };
    }
  }
  async poll(token: string, raw: unknown, cancel: boolean, host: Host): Promise<Outcome> {
    const id = address.safeParse(raw).data;
    if (!id || typeof cancel !== "boolean" || this.#shared.checking.has(key(id)))
      return { state: "denied" };
    if (this.#shared.active.has(key(id))) return this.status(token, id);
    this.#shared.checking.add(key(id));
    const timer = deadline(host.signal, 30000);
    const task = this.#controlJob(token, id, cancel, host, timer.signal);
    const done = () => this.#shared.checking.delete(key(id));
    void task.then(done, done);
    try {
      return await bounded(task, timer.signal);
    } catch {
      return lookup(id);
    } finally {
      timer.clear();
    }
  }
  async #controlJob(
    token: string,
    id: Address,
    cancel: boolean,
    host: Host,
    signal: AbortSignal,
  ): Promise<Outcome> {
    let authorized = false;
    const media = new MediaTransfer(signal);
    let started: Promise<Reply> | undefined;
    try {
      const initial = await this.#status(token, id);
      if (!initial.pending) this.#release(id);
      if (!initial.pending || initial.state === "reserved") return initial;
      authorized = true;
      if (initial.format === "image" && !cancel && !media.reserve(this.#shared.media, id.scope))
        return { state: "busy" };
      await this.authority.withStatus(token, id, (raw) => {
        const view = checked(raw, id);
        signal.throwIfAborted();
        if (!view.pending || this.#shared.active.has(key(id))) return;
        started = this.control({ ...id }, cancel, signal, media.receive);
        void started.catch(never);
      });
      if (!started) return this.status(token, id);
      // Keep the control lock until the underlying operation actually settles,
      // even if the caller has already returned on abort.
      const proof = resultOf(await started, id);
      media.close();
      if (proof.state === "accepted") return this.#status(token, id);
      return await this.#completeJob(token, id, host, media, proof, initial.format);
    } catch {
      return authorized ? lookup(id) : { state: "denied" };
    } finally {
      media.close();
      media.dispose();
    }
  }
  async #completeJob(
    token: string,
    id: Address,
    host: Host,
    media: MediaTransfer,
    proof: Report,
    format: Intent["format"],
  ): Promise<Outcome> {
    if (proof.state === "void" && media.seen) return lookup(id);
    const job = format === "image" && proof.state === "settled" && proof.outcome === "success";
    const result = proof.state === "settled" ? finalReceipt(proof, false) : proof;
    const missing = job && !media.available;
    await this.authority.record(id, result, missing ? "interrupted" : undefined);
    this.#release(id);
    let outcome: Outcome = lookup(id);
    let forwarded: View | undefined;
    try {
      await this.authority.withStatus(token, id, (raw) => {
        const value = checked(raw, id);
        if (!job) {
          outcome = value;
          return;
        }
        if (missing || value.state !== "success" || !media.forward(host)) {
          outcome = { state: "interrupted", id };
          return;
        }
        forwarded = value;
      });
    } catch {
      return { state: "denied" };
    }
    if (forwarded && proof.state === "settled") {
      // Persist only after every chunk was accepted under the device lock.
      // A lost acknowledgement leaves the bill intact and cannot replay bytes.
      await this.authority.mediaDelivered(id, proof.receipt);
      this.#sample({
        ...id,
        kind: "image",
        model: forwarded.model,
        result: "completed",
        queueMs: 0,
        durationMs: 0,
        ended: this.time(),
      });
      outcome = { ...forwarded, delivery: "delivered" };
    }
    return delivery(host, outcome);
  }
}
