import { scope } from "@portal/config";
import { notice, type Traffic } from "@portal/contracts";
import { Exporter, Minute, primarySeries, terminalTime } from "@portal/operations";

import { type Schedule, schedule } from "./schedule.ts";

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
      // Bootstrap only once UTC is known. A new process cannot prove prior coverage.
      function initial(now: number) {
        if (!Number.isSafeInteger(now)) return;
        const first = new Minute(Math.floor(now / 60000) * 60000);
        first.invalidate();
        return first;
      }
      let current = initial(exporter.sample());
      let following: Minute | undefined;
      let recoverAt: number | undefined;
      let rejected = 0;
      function advance(slot: number, lostIdentities = current?.lostIdentities) {
        if (following?.start === slot) return following;
        if (following) rejected += following.collected;
        const minute = new Minute(slot);
        if (lostIdentities && current && slot === current.start + 60000) minute.invalidate();
        return minute;
      }
      function sample() {
        const now = exporter.sample();
        current ??= initial(now);
        // An invalid reading cannot tell us whether the rejected observation
        // crossed a boundary. Resolve that gap before choosing or closing a slot.
        if (recoverAt !== undefined && current && now >= recoverAt) {
          const slot = Math.floor(now / 60000) * 60000;
          if (slot > current.start) {
            following = advance(slot);
            following.invalidate();
          }
          recoverAt = undefined;
        }
        return now;
      }
      function rememberLoss(start: number, ended: number | undefined, now: number) {
        // A rejected terminal can taint the adjacent minute but cannot move our clock.
        // Keep that gap even when a trusted reading recovers just before the boundary.
        if (ended !== undefined && Math.floor(ended / 60000) * 60000 === start + 60000)
          recoverAt = start + 60000;
        else if (!Number.isSafeInteger(now)) recoverAt ??= start;
      }
      function select(ended: number | undefined) {
        const now = sample();
        if (!current) {
          rejected++;
          return;
        }
        if (
          !Number.isSafeInteger(now) ||
          ended === undefined ||
          !Number.isSafeInteger(ended) ||
          ended <= 0 ||
          ended > now
        ) {
          current.invalidate();
          rememberLoss(current.start, ended, now);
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
      function finishIfDue(gauges: unknown) {
        const now = sample();
        if (!current) return;
        let next = Math.floor(now / 60000) * 60000;
        if (!Number.isSafeInteger(now)) {
          current.invalidate();
          following?.invalidate();
          return;
        }
        if (next <= current.start || (following && next < following.start)) return;
        const epoch = exporter.clockEpoch;
        const lostIdentities = current.lostIdentities;
        const { internal, observation } = current.close(now, gauges);
        const queued = exporter.enqueue(observation);
        const after = exporter.sample();
        if (Number.isSafeInteger(after)) next = Math.max(next, Math.floor(after / 60000) * 60000);
        const missed = (next - current.start) / 60000 - 1;
        current = advance(next, lostIdentities);
        if (missed > 0 || epoch !== exporter.clockEpoch) current.invalidate();
        following = undefined;
        return { start: observation.start, end: observation.observed, internal, missed, queued };
      }
      function terminalFor(series: unknown, value: unknown) {
        const slot = select(terminalTime(value));
        const outcome = slot?.recordFor(series, value, slot === current ? following : current);
        if (outcome === "rejected") rejected++;
        return outcome === "collected";
      }
      return {
        terminal: (value: unknown) => terminalFor(primarySeries, value),
        terminalFor,
        capacityRefusal(ended: number, delay: number) {
          const slot = select(ended);
          const accepted = slot?.capacityRefusal(delay, slot === current ? following : current);
          if (accepted === false) rejected++;
          return accepted ?? false;
        },
        unclosed: () => (current?.collected ?? 0) + (following?.collected ?? 0),
        nextBoundary: () => (current ? current.start + 60000 : undefined),
        finishIfDue,
        finish(gauges: unknown) {
          const result = finishIfDue(gauges);
          if (!result) throw new Error("Minute unavailable");
          return result;
        },
        drain: (signal: AbortSignal) => exporter.drain(signal),
        tick: () => exporter.tick(),
        resume: (reason: Parameters<Exporter["resume"]>[0]) => exporter.resume(reason),
        status: () => ({ ...exporter.status(), rejected }),
      };
    },
  };
}

// Explicit private host entry. Importing the worker never starts timers or transport.
export function scheduleObservations(
  input: unknown,
  clock: () => number,
  sink: Receiver,
  options: Schedule,
) {
  return schedule(worker(input).observations(clock, sink), options);
}

export { scheduleMail } from "./mail.ts";
export { scheduleSubscriptions } from "./subscriptions.ts";
