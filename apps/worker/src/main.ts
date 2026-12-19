import { scope } from "@portal/config";
import { notice, type Traffic } from "@portal/contracts";
import { Exporter, Minute } from "@portal/operations";

// Supplied by the private harness. A serialized service setting cannot install a sink.
type Receiver = {
  environment: string;
  accept: (value: Traffic, signal: AbortSignal) => Promise<unknown>;
};

export function worker(input: unknown) {
  const config = scope(input, "worker");
  return {
    config,
    decode: (value: unknown) => notice.parse(value),
    observations(clock: () => number, sink: Receiver) {
      if (sink.environment !== config.environment) throw Error("Wrong observation audience");
      const exporter = new Exporter(clock, (value, signal) => sink.accept(value, signal));
      const created = clock();
      let current = new Minute(Math.floor(created / 60000) * 60000);
      if (created !== current.start) current.invalidate();
      let following: Minute | undefined;
      return {
        terminal(value: unknown) {
          const slot = Math.floor(clock() / 60000) * 60000;
          if (slot <= current.start) return current.observe(value);
          // A terminal callback may beat the minute-close timer. Keep both windows bounded.
          if (!following || slot > following.start) following = new Minute(slot);
          return following.observe(value);
        },
        finish(gauges: unknown) {
          const now = clock();
          const { internal, observation } = current.close(now, gauges);
          const next = Math.floor(now / 60000) * 60000;
          const missed = (next - current.start) / 60000 - 1;
          current = following?.start === next ? following : new Minute(next);
          following = undefined;
          return { internal, missed, queued: exporter.enqueue(observation) };
        },
        tick: () => exporter.tick(),
        status: () => exporter.status(),
      };
    },
  };
}
