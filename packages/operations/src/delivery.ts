import { type Traffic, traffic } from "@portal/contracts";
import { z } from "zod";

const receipt = z.strictObject({ id: z.string(), state: z.enum(["stored", "duplicate"]) });
const rejection = z.strictObject({
  status: z.int().min(400).max(599),
  retryAfterSeconds: z.int().min(0).optional(),
});
type Sink = (event: Traffic, signal: AbortSignal) => Promise<unknown>;
type Entry = { event: Traffic; tries: number; queued: number; next: number };

// Driven only by the background worker. Keep at most one stalled transport alive.
export class Exporter {
  private readonly queue: Entry[] = [];
  private busy = false;
  private sending = false;
  private loss = 0;
  private allowed = 0;
  constructor(
    private readonly clock: () => number,
    private readonly send: Sink,
  ) {}
  status() {
    return { buffered: this.queue.length, lost: this.loss };
  }
  enqueue(value: unknown) {
    const now = this.clock();
    this.prune(now);
    const item = traffic.safeParse(value);
    if (
      !item.success ||
      this.queue.length >= 60 ||
      !Number.isSafeInteger(now) ||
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
    return (
      !Number.isSafeInteger(now) ||
      now < entry.queued ||
      now - entry.queued >= 60000 ||
      now - Date.parse(entry.event.start) > 86400000
    );
  }
  private drop() {
    this.queue.shift();
    this.loss++;
  }
  private prune(now: number) {
    for (let i = this.queue.length - 1; i >= 0; i--) {
      const entry = this.queue[i];
      if (entry && this.expired(entry, now)) {
        this.queue.splice(i, 1);
        this.loss++;
      }
    }
  }
  async tick() {
    if (this.busy) return;
    const now = this.clock();
    this.prune(now);
    const entry = this.queue[0];
    if (!entry || this.sending || now < this.allowed || now < entry.next) return;
    this.busy = true;
    this.sending = true;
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
      const sent = Promise.resolve()
        .then(() => this.send(structuredClone(entry.event), controller.signal))
        .catch(() => null)
        .finally(() => {
          this.sending = false;
        });
      const result = await Promise.race([sent, deadline]);
      const end = this.clock();
      const ack = receipt.safeParse(result);
      if (
        this.queue[0] === entry &&
        ack.success &&
        ack.data.id === entry.event.id &&
        end >= now &&
        end - now <= 200 &&
        !this.expired(entry, end)
      ) {
        this.queue.shift();
        return;
      }
      const error = rejection.safeParse(result);
      const permanent = error.success && error.data.status < 500 && error.data.status !== 429;
      const wait = Math.max(
        entry.tries === 1 ? 2000 : 5000,
        error.success ? (error.data.retryAfterSeconds ?? 0) * 1000 : 0,
      );
      if (
        error.success &&
        (error.data.status === 429 || (error.data.retryAfterSeconds !== undefined && !permanent))
      )
        this.allowed = Math.max(
          this.allowed,
          (Number.isSafeInteger(end) ? Math.max(end, now) : now) + wait,
        );
      if (this.queue[0] !== entry) return;
      if (permanent || entry.tries >= 3 || end < now || this.expired(entry, end)) this.drop();
      else entry.next = end + wait;
    } finally {
      clearTimeout(timer);
      this.busy = false;
    }
  }
}
