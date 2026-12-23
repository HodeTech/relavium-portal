import {
  type Address,
  type Admission,
  type Authority,
  address,
  type Intent,
  intent,
  type Report,
  report,
  type View,
} from "@portal/contracts/gateway";
import { z } from "zod";
import { type Scheduler, type Wait, waitMs } from "./schedule.ts";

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
export type Sample = Address & {
  model: string;
  ended: number;
  queueMs: number;
  durationMs: number;
  firstMs?: number;
  tokensPerSecond?: number;
  kind: Intent["format"];
  result:
    | "ok"
    | "supplier"
    | "throttle"
    | "timeout"
    | "interrupted"
    | "uncertain"
    | "cancel"
    | "accepted"
    | "completed";
};
type Fleet = Scheduler<Submission, Result>;
type Control = (
  id: Address,
  cancel: boolean,
  signal: AbortSignal,
  write: (bytes: Uint8Array) => void,
) => Promise<Result>;
type RecordSample = (value: Sample) => void;
const bytes = z.instanceof(Uint8Array).refine((b) => b.byteLength > 0 && b.byteLength <= 1048576);
const key = (id: Address) => [id.scope, id.operation, id.attempt].join("/");
const lookup = (id: Address): Outcome => ({ state: "lookup", id });
const never = () => undefined;
function emit(host: Host, frame: Frame) {
  if (host.signal.aborted) return;
  try {
    host.emit(frame);
  } catch {
    /* A disconnected host cannot roll back a posting. */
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
class Coordination {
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
      timer.clear();
    }
  }
  async #attempt(c: Call, previous: string | null): Promise<AttemptResult> {
    const { r, signal } = c;
    const id = { scope: r.scope, operation: r.operation, attempt: `a-${crypto.randomUUID()}` };
    const queued = this.time();
    const wait = deadline(signal, Math.max(0, c.until - queued));
    try {
      if (signal.aborted) return { value: { state: "cancelled" } };
      const permit = await bounded(
        this.authority.prepare(c.token, r, c.body.length, id.attempt, c.until, previous),
        wait.signal,
      );
      const t = permit.ticket;
      const slot = await this.scheduler.acquire(
        {
          scope: id.scope,
          kind: r.kind,
          plan: r.plan,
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

      let leave: () => void = never;
      let armed = false;
      let started = false;
      try {
        if (this.#shared.tail.has(r.scope))
          emit(c.host, {
            event: "waiting",
            wait: {
              reason: "account",
              estimateMs: Math.max(0, Math.min(1000, c.until - this.time())),
            },
          });
        leave = await this.#turn(r.scope, wait.signal);
        wait.signal.throwIfAborted();
        const queueMs = this.time() - queued;
        if (this.time() >= c.until) return { value: { state: "expired" } };
        armed = true;
        await permit.hold();
        wait.signal.throwIfAborted();
        const at = (await permit.arm()) ? await permit.ready() : undefined;
        if (at === undefined) throw new Error("Denied");
        wait.signal.throwIfAborted();
        wait.clear();
        const timing = { at, queueMs, model: t.model };
        const upstream = this.#submission(c, permit, leave);
        const send = slot.start(upstream.input, at);
        if (!send) throw new Error("Not submitted");
        started = true;
        this.#shared.active.add(key(id));
        this.#shared.pending.set(key(id), slot.reconciled);
        emit(c.host, { event: "ack", id: { ...id }, model: t.model });
        return await this.#finish(c, id, send.reply, upstream, timing);
      } catch {
        if (started) return { value: lookup(id) };
        if (armed) {
          try {
            await permit.abandon();
          } catch {
            return { value: lookup(id) };
          }
        }
        if (!c.host.signal.aborted && (wait.signal.aborted || this.time() >= c.until))
          return { value: { state: "expired" } };
        return { value: { state: signal.aborted ? "cancelled" : "denied" } };
      } finally {
        wait.clear();
        this.#shared.active.delete(key(id));
        if (!started) slot.close();
        leave();
      }
    } catch {
      if (c.host.signal.aborted) return { value: { state: "cancelled" } };
      return { value: { state: wait.signal.aborted ? "expired" : "denied" } };
    } finally {
      wait.clear();
    }
  }
  #submission(c: Call, a: Admission, leave: () => void) {
    const { signal, r, host } = c;
    const progress = {
      first: undefined as number | undefined,
      accepted: false,
      closed: false,
      bytes: 0,
    };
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
      accepted: async () => {
        if (progress.accepted || progress.closed) throw new Error("Unexpected confirmation");
        await a.sent();
        progress.accepted = true;
        leave();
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
        progress.bytes += bytes.parse(chunk).length;
        if (progress.bytes > 10485760) throw new Error("Output limit");
        progress.first ??= this.time();
        host.emit({ event: "progress", bytes: new Uint8Array(chunk) });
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
    reply: Promise<Result>,
    upstream: { progress: { first: number | undefined; closed: boolean; accepted: boolean } },
    timing: { at: number; queueMs: number; model: string },
  ): Promise<AttemptResult> {
    const { r, signal } = c;
    const p = upstream.progress;
    let result: Sample["result"] = "uncertain";
    let output = 0;
    let finished: number | undefined;
    try {
      const response = await bounded(reply, signal);
      finished = this.time();
      p.closed = true;
      if (response.state === "accepted" && p.accepted && r.format === "image") {
        result = "accepted";
        return { value: await this.authority.status(c.token, id) };
      }
      const proof = report.parse(response);
      if (r.format === "image" && proof.state === "settled" && proof.outcome === "success")
        throw new Error("Expected a media job");
      if (proof.state === "void" && p.accepted) throw new Error("Conflicting evidence");
      await this.authority.record(id, proof);
      this.#release(id);
      if (proof.state === "void") {
        result = proof.reason === "throttle" ? "throttle" : "supplier";
        const value = await this.authority.status(c.token, id);
        return { value, replace: id.attempt };
      }
      output = proof.actual.output;
      if (finished >= r.deadline) {
        result = "timeout";
        return { value: { state: "timeout", id } };
      }
      if (proof.outcome === "success" && output > 0 && p.first === undefined) {
        result = "interrupted";
        return { value: { state: "interrupted", id } };
      }
      result =
        proof.outcome === "success" ? "ok" : proof.outcome === "cancelled" ? "cancel" : "supplier";
      const value = await this.authority.status(c.token, id);
      return proof.safeFailure && p.first === undefined
        ? { value, replace: id.attempt }
        : { value };
    } catch {
      if (result !== "uncertain") return { value: lookup(id) };
      if (this.time() >= r.deadline || (signal.aborted && !c.host.signal.aborted))
        result = "timeout";
      else if (p.first !== undefined) result = "interrupted";
      else if (c.host.signal.aborted) result = "cancel";
      return { value: lookup(id) };
    } finally {
      p.closed = true;
      const ended = finished ?? this.time();
      this.#sample({
        ...id,
        result,
        model: timing.model,
        ended,
        kind: r.format,
        queueMs: timing.queueMs,
        durationMs: ended - timing.at,
        ...(p.first !== undefined ? { firstMs: p.first - timing.at } : {}),
        ...(p.first !== undefined && ended > p.first && output
          ? { tokensPerSecond: (1000 * output) / (ended - p.first) }
          : {}),
      });
    }
  }
  async status(token: string, raw: unknown): Promise<Outcome> {
    try {
      const full = address.safeParse(raw).data;
      const result = full
        ? await this.authority.status(token, full)
        : await this.authority.recover(token, address.omit({ attempt: true }).parse(raw));
      if (!result.pending) this.#release(result);
      return result;
    } catch {
      return { state: "denied" };
    }
  }
  async poll(token: string, raw: unknown, cancel: boolean, host: Host): Promise<Outcome> {
    const id = address.safeParse(raw).data;
    if (!id || this.#shared.checking.has(key(id))) return { state: "denied" };
    if (this.#shared.active.has(key(id))) return this.status(token, id);
    this.#shared.checking.add(key(id));
    const timer = deadline(host.signal, 30000);
    let active = false,
      authorized = false,
      size = 0;
    try {
      const view = await this.authority.status(token, id);
      if (!view.pending) this.#release(id);
      if (!view.pending || view.state === "reserved") return view;
      authorized = true;
      active = true;
      timer.signal.throwIfAborted();
      const reply = await bounded(
        this.control({ ...id }, cancel, timer.signal, (chunk) => {
          size += bytes.parse(chunk).length;
          if (
            !active ||
            view.format !== "image" ||
            cancel ||
            timer.signal.aborted ||
            size > 10485760
          )
            throw new Error("Unexpected output");
          host.emit({ event: "progress", bytes: new Uint8Array(chunk) });
        }),
        timer.signal,
      );
      active = false;
      if (reply.state === "accepted") return view;
      const proof = report.parse(reply);
      if (
        view.format === "image" &&
        proof.state === "settled" &&
        proof.outcome === "success" &&
        !size
      )
        throw new Error("Missing output");
      await this.authority.record(id, proof);
      this.#release(id);
      if (view.format === "image" && proof.state === "settled" && proof.outcome === "success")
        this.#sample({
          ...id,
          kind: "image",
          model: view.model,
          result: "completed",
          queueMs: 0,
          durationMs: 0,
          ended: this.time(),
        });
      return delivery(host, await this.authority.status(token, id));
    } catch {
      return authorized ? lookup(id) : { state: "denied" };
    } finally {
      active = false;
      this.#shared.checking.delete(key(id));
      timer.clear();
    }
  }
}
