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
      if (sink.environment !== config.environment) throw new Error("Wrong observation audience");
      const exporter = new Exporter(clock, (value, signal) => sink.accept(value, signal));
      const created = exporter.sample();
      let current = new Minute(Math.floor(created / 60000) * 60000);
      // A new process cannot prove uninterrupted coverage of volatile observations.
      current.invalidate();
      let following: Minute | undefined;
      let rejected = 0;
      function advance(slot: number) {
        if (following?.start === slot) return following;
        if (following) rejected += following.collected;
        return new Minute(slot);
      }
      function select(ended: number | undefined) {
        const now = exporter.sample();
        if (
          !Number.isSafeInteger(now) ||
          ended === undefined ||
          !Number.isSafeInteger(ended) ||
          ended <= 0 ||
          ended > now
        ) {
          current.invalidate();
          const slot = Math.floor(now / 60000) * 60000;
          if (slot > current.start && (!following || slot > following.start))
            following = advance(slot);
          following?.invalidate();
          rejected++;
          return undefined;
        }
        const slot = Math.floor(ended / 60000) * 60000;
        if (slot === current.start) return current;
        if (slot === following?.start) return following;
        // Only an open minute may change. Never attribute a late callback to its arrival minute.
        if (
          slot < (following?.start ?? current.start) ||
          slot !== Math.floor(now / 60000) * 60000
        ) {
          rejected++;
          return undefined;
        }
        following = advance(slot);
        return following;
      }
      return {
        terminal(value: unknown) {
          const slot = select(terminalTime(value));
          const outcome = slot?.record(value, slot === current ? following : current);
          if (outcome === "rejected") rejected++;
          return outcome === "collected";
        },
        capacityRefusal(ended: number, delay: number) {
          const accepted = select(ended)?.capacityRefusal(delay);
          if (accepted === false) rejected++;
          return accepted ?? false;
        },
        nextBoundary: () => current.start + 60000,
        finish(gauges: unknown) {
          const now = exporter.sample();
          let next = Math.floor(now / 60000) * 60000;
          if (
            !Number.isSafeInteger(now) ||
            next <= current.start ||
            (following && next < following.start)
          )
            throw new Error("Minute unavailable");
          const { internal, observation } = current.close(now, gauges);
          const queued = exporter.enqueue(observation, now);
          const after = exporter.sample();
          if (Number.isSafeInteger(after)) next = Math.max(next, Math.floor(after / 60000) * 60000);
          const missed = (next - current.start) / 60000 - 1;
          current = advance(next);
          if (missed > 0) current.invalidate();
          following = undefined;
          return { internal, missed, queued };
        },
        tick: () => exporter.tick(),
        resume: (reason: Parameters<Exporter["resume"]>[0]) => exporter.resume(reason),
        status: () => ({ ...exporter.status(), rejected }),
      };
    },
  };
}
