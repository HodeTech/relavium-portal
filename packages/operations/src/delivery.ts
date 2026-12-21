import { type Traffic, traffic } from "@portal/contracts";
import { z } from "zod";
import { readUtc } from "./clock.ts";

const receipt = z.strictObject({ id: z.string(), state: z.enum(["stored", "duplicate"]) });
const rejection = z.object({
  status: z.int().min(400).max(599),
  error: z.unknown().optional(),
  retryAfterSeconds: z.unknown().optional(),
});
const retryDelay = z.int().min(0).max(86400).optional();
type Quarantine = "authentication" | "scope" | "incompatible" | "retry-after";
type Sink = (event: Traffic, signal: AbortSignal) => Promise<unknown>;
type Entry = { event: Traffic; tries: number; queued: number; next: number };

// Driven only by the background worker. Keep at most one stalled transport alive.
export class Exporter {
  private readonly queue: Entry[] = [];
  private busy = false;
  private sending: Promise<unknown> | undefined;
  private epoch = 0;
  private loss = 0;
  private lastUtc = 0;
  private allowed = 0;
  private quarantined: Quarantine | null = null;
  constructor(
    private readonly clock: () => number,
    private readonly send: Sink,
  ) {}
  status() {
    return { buffered: this.queue.length, lost: this.loss, quarantined: this.quarantined };
  }
  // The worker owner must restore the compatible pair and reconcile the reported reason.
  resume(reason: Quarantine) {
    if (!this.quarantined || this.quarantined !== reason || this.busy || this.sending) return false;
    this.quarantined = null;
    return true;
  }
  // A timed-out transport may still be applying its final response policy.
  // Wait only for that send, with a caller-owned shutdown deadline.
  async drain(signal: AbortSignal) {
    if (!this.sending) return true;
    if (signal.aborted) return false;
    const deadline = Promise.withResolvers<false>();
    const stop = () => deadline.resolve(false);
    signal.addEventListener("abort", stop, { once: true });
    try {
      return await Promise.race([this.sending.then(() => true), deadline.promise]);
    } finally {
      signal.removeEventListener("abort", stop);
    }
  }
  get clockEpoch() {
    return this.epoch;
  }
  // A wall-clock correction cannot establish either elapsed time or delivery eligibility.
  sample() {
    const now = readUtc(this.clock);
    if (!Number.isSafeInteger(now) || now < this.lastUtc) {
      this.epoch++;
      return Number.NaN;
    }
    this.lastUtc = now;
    return now;
  }
  enqueue(value: unknown) {
    const now = this.sample();
    if (!Number.isSafeInteger(now)) {
      this.loss++;
      return false;
    }
    this.prune(now);
    const item = traffic.safeParse(value);
    if (
      !item.success ||
      this.queue.length >= 60 ||
      Date.parse(item.data.observed) > now ||
      now - Date.parse(item.data.start) > 86400000
    ) {
      this.loss++;
      return false;
    }
    this.queue.push({ event: item.data, tries: 0, queued: now, next: now });
    return true;
  }
  private expired(entry: Entry, now: number) {
    return now - entry.queued >= 60000 || now - Date.parse(entry.event.start) > 86400000;
  }
  private drop() {
    this.queue.shift();
    this.loss++;
  }
  private prune(now: number) {
    if (!Number.isSafeInteger(now)) return;
    for (let i = this.queue.length - 1; i >= 0; i--) {
      const entry = this.queue[i];
      if (entry && this.expired(entry, now)) {
        this.queue.splice(i, 1);
        this.loss++;
      }
    }
  }
  private responsePolicy(result: unknown, tries: number) {
    const error = rejection.safeParse(result).data;
    const status = error?.status;
    const delay = retryDelay.safeParse(error?.retryAfterSeconds);
    const transient = status === 429 || (status !== undefined && status >= 500);
    // The single registered series is validated before send. A bare 422 may mean
    // the reader rolled back to an unsupported map or schema.
    if (status === 401) this.quarantined = "authentication";
    else if (status === 403) this.quarantined = "scope";
    else if (status === 422 && error?.error !== "expired") this.quarantined = "incompatible";
    else if (transient && !delay.success) this.quarantined = "retry-after";

    const wait = Math.max(tries === 1 ? 2000 : 5000, (delay.data ?? 0) * 1000);
    // Late responses can arrive after a timeout and intervening samples. Never
    // anchor a queue-wide delay before the last reliable clock reading.
    const next = this.lastUtc + wait;
    if (!Number.isSafeInteger(next)) this.quarantined = "retry-after";
    if (!this.quarantined && transient) this.allowed = Math.max(this.allowed, next);
    return { permanent: status !== undefined && !transient && !this.quarantined, next };
  }
  async tick() {
    if (this.busy) return;
    const now = this.sample();
    if (!Number.isSafeInteger(now)) return;
    this.prune(now);
    const entry = this.queue[0];
    if (!entry || this.quarantined || this.sending || now < this.allowed || now < entry.next)
      return;
    this.busy = true;
    entry.tries++;
    this.allowed = now + 500;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const deadline = new Promise<null>((resolve) => {
      timer = setTimeout(() => {
        resolve(null);
        controller.abort();
      }, 200);
    });
    try {
      // A late reply can still pause the entire series, but cannot settle an expired send.
      const sent = Promise.resolve()
        .then(() => this.send(structuredClone(entry.event), controller.signal))
        .catch(() => null)
        .then((result) => {
          const end = this.sample();
          const outcome = this.responsePolicy(result, entry.tries);
          if (controller.signal.aborted && outcome.permanent && this.queue[0] === entry)
            this.drop();
          return { result, end, outcome };
        })
        .finally(() => {
          this.sending = undefined;
        });
      this.sending = sent;
      const reply = await Promise.race([sent, deadline]);
      if (this.queue[0] !== entry) return;
      const end = reply?.end ?? this.sample();
      const ack = receipt.safeParse(reply?.result);
      if (
        ack.success &&
        ack.data.id === entry.event.id &&
        end >= now &&
        end - now <= 200 &&
        !this.expired(entry, end)
      ) {
        this.queue.shift();
        return;
      }
      const { permanent, next } = reply?.outcome ?? this.responsePolicy(null, entry.tries);
      if (permanent || entry.tries >= 3 || this.expired(entry, end)) this.drop();
      else if (!this.quarantined) entry.next = next;
    } finally {
      clearTimeout(timer);
      this.busy = false;
    }
  }
}
