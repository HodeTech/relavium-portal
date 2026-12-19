import { scope } from "@portal/config";
import { notice, type Traffic } from "@portal/contracts";
import { Exporter, Minute, terminalTime } from "@portal/operations";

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
      let rejected = 0;
      function select(ended: number | undefined) {
        const now = clock();
        if (!Number.isSafeInteger(now) || ended === undefined || ended > now) {
          current.invalidate();
          rejected++;
          return undefined;
        }
        const slot = Math.floor(ended / 60000) * 60000;
        if (slot === current.start) return current;
        // Only an open minute may change. Never attribute a late callback to its arrival minute.
        if (slot < current.start || slot !== Math.floor(now / 60000) * 60000) {
          rejected++;
          return undefined;
        }
        if (!following || slot > following.start) following = new Minute(slot);
        return following;
      }
      return {
        terminal(value: unknown) {
          const slot = select(terminalTime(value));
          return slot?.observe(value, slot === current ? following : current) ?? false;
        },
        capacityRefusal(ended: number, delay: number) {
          return select(ended)?.capacityRefusal(delay) ?? false;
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
        status: () => ({ ...exporter.status(), rejected }),
      };
    },
  };
}
