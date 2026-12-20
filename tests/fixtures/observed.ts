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
  let next = monitor.nextBoundary();
  return {
    account,
    ingress,
    lab,
    async pulse(gauges: unknown) {
      await Promise.all([
        admission.refresh(async () => lab.available()),
        accounts.refresh(accountReady),
      ]);
      if (readUtc(clock) >= next) {
        const record = monitor.finish(gauges);
        const after = readUtc(clock);
        next = monitor.nextBoundary();
        if (Number.isFinite(after)) next = Math.max(next, (Math.floor(after / 60000) + 1) * 60000);
        return record;
      }
    },
    tick: monitor.tick,
    resume: monitor.resume,
    status: monitor.status,
  };
}
