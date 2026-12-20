import { readClock } from "./clock.ts";

type Probe = (signal: AbortSignal) => Promise<boolean>;

// Refresh outside the HTTP handler. At most one uncooperative task can remain outstanding.
export class Readiness {
  private checked: number | null = null;
  private busy = false;
  private clockEpoch = 0;
  constructor(private readonly clock: () => number = () => performance.now()) {}
  private last = 0;
  private sample() {
    const now = readClock(this.clock);
    if (!Number.isFinite(now) || now < this.last) {
      this.checked = null;
      this.clockEpoch++;
      this.last = 0;
      return Number.NaN;
    }
    this.last = now;
    return now;
  }
  ready() {
    const now = this.sample();
    if (this.checked === null) return false;
    if (now - this.checked >= 15000) {
      this.checked = null;
      return false;
    }
    return true;
  }
  async refresh(check: Probe) {
    if (this.busy) return false;
    const start = this.sample();
    if (!Number.isFinite(start)) return false;
    const epoch = this.clockEpoch;
    this.busy = true;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const deadline = new Promise<false>((resolve) => {
      timer = setTimeout(() => {
        resolve(false);
        controller.abort();
      }, 250);
    });
    const result = Promise.resolve()
      .then(() => check(controller.signal))
      .catch(() => false)
      .finally(() => {
        this.busy = false;
      });
    try {
      const ok = await Promise.race([result, deadline]);
      const end = this.sample();
      this.checked =
        epoch === this.clockEpoch && ok === true && end >= start && end - start <= 250
          ? start
          : null;
      return this.ready();
    } finally {
      clearTimeout(timer);
    }
  }
  response() {
    const ready = this.ready();
    return Response.json(
      { ready },
      { status: ready ? 200 : 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
