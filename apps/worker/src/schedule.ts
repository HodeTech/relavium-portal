import { Readiness } from "@portal/operations";
import type { worker } from "./main.ts";

type Monitor = ReturnType<ReturnType<typeof worker>["observations"]>;
type Probe = Parameters<Readiness["refresh"]>[0];
type Every = (ms: number, task: () => void) => () => void;
export type Schedule = {
  signal: AbortSignal;
  accounts: Probe;
  admission: Probe;
  gauges: () => unknown;
  every?: Every;
};

const interval: Every = (ms, task) => {
  const timer = setInterval(task, ms);
  return () => clearInterval(timer);
};

function snapshot(read: Schedule["gauges"]) {
  try {
    return read();
  } catch {
    return undefined;
  }
}

// One monitor per isolated host. Never await probes or delivery on the ingestion path.
export function schedule(monitor: Monitor, options: Schedule) {
  const { signal, every = interval } = options;
  signal.throwIfAborted();
  const accounts = new Readiness();
  const admission = new Readiness();
  const done = Promise.withResolvers<boolean>();
  let latest: ReturnType<Monitor["finishIfDue"]>;
  let sending: Promise<void> | undefined;
  let failures = 0;
  function pulse() {
    if (signal.aborted) return;
    void accounts.refresh(options.accounts);
    void admission.refresh(options.admission);
    const gauges = snapshot(options.gauges);
    try {
      if (!signal.aborted) latest = monitor.finishIfDue(gauges) ?? latest;
    } catch {
      failures++;
    }
  }
  function tick() {
    if (signal.aborted || sending) return;
    sending = monitor
      .tick()
      .catch(() => {
        failures++;
      })
      .finally(() => {
        sending = undefined;
      });
  }
  const cancelPulse = every(5000, pulse);
  const cancelTick = every(500, tick);
  async function stop() {
    cancelPulse();
    cancelTick();
    accounts.stop();
    admission.stop();
    // Tick has its own 200 ms limit. A timed-out receiver may still be running.
    // Keep the deadline alive even when stopping removed the last interval.
    const deadline = new AbortController();
    const timer = setTimeout(() => deadline.abort(), 500);
    try {
      await sending;
      const drained = await monitor.drain(deadline.signal);
      done.resolve(drained && failures === 0);
    } catch {
      failures++;
      done.resolve(false);
    } finally {
      clearTimeout(timer);
    }
  }
  signal.addEventListener("abort", stop, { once: true });
  pulse();
  return {
    accounts: { response: () => accounts.response() },
    admission: { response: () => admission.response() },
    terminal: (value: unknown) => !signal.aborted && monitor.terminal(value),
    terminalFor: (series: unknown, value: unknown) =>
      !signal.aborted && monitor.terminalFor(series, value),
    capacityRefusal: (ended: number, delay: number) =>
      !signal.aborted && monitor.capacityRefusal(ended, delay),
    resume: (reason: Parameters<Monitor["resume"]>[0]) => !signal.aborted && monitor.resume(reason),
    status: () => ({ ...monitor.status(), unclosed: monitor.unclosed(), latest, failures }),
    stopped: done.promise,
  };
}
