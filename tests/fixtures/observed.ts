import { api } from "../../apps/api/src/main.ts";
import { gateway } from "../../apps/gateway/src/main.ts";
import { worker } from "../../apps/worker/src/main.ts";
import { Readiness, readUtc } from "../../packages/operations/src/index.ts";
import { laboratory, rehearsal } from "./lab.ts";

// One private deployment under deterministic time. Drive pulse every five seconds.
// A blocked export is driven separately and never awaited on the request path.
export function observed(
  clock: () => number,
  receiver: Parameters<ReturnType<typeof worker>["observations"]>[1],
  accountReady: Parameters<Readiness["refresh"]>[0] = async () => true,
) {
  const platform = worker(rehearsal);
  const monitor = platform.observations(clock, receiver);
  const admission = new Readiness(clock);
  const accounts = new Readiness(clock);
  const lab = laboratory(rehearsal, new Set(), {
    clock,
    terminal: monitor.terminal,
    capacityRefusal: monitor.capacityRefusal,
  });
  const ingress = gateway(rehearsal, admission);
  const account = api(rehearsal, accounts);
  return {
    account,
    ingress,
    lab,
    async pulse(gauges: unknown) {
      await Promise.all([
        admission.refresh(async () => lab.available()),
        accounts.refresh(accountReady),
      ]);
      // finish advances the worker's boundary using the post-enqueue clock.
      // Never skip a still-open minute with a later, independent clock sample.
      if (readUtc(clock) >= monitor.nextBoundary()) return monitor.finish(gauges);
    },
    tick: monitor.tick,
    resume: monitor.resume,
    status: monitor.status,
  };
}
