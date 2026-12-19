import { api } from "../../apps/api/src/main.ts";
import { gateway } from "../../apps/gateway/src/main.ts";
import { worker } from "../../apps/worker/src/main.ts";
import { Readiness } from "../../packages/operations/src/index.ts";
import { laboratory, rehearsal } from "./lab.ts";

// One private deployment under deterministic time. Drive pulse every five seconds.
// A blocked export is driven separately and never awaited on the request path.
export function observed(
  clock: () => number,
  receiver: Parameters<ReturnType<typeof worker>["observations"]>[1],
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
  let next = (Math.floor(clock() / 60000) + 1) * 60000;
  return {
    account,
    ingress,
    lab,
    async pulse(gauges: unknown) {
      const at = clock();
      await Promise.all([
        admission.refresh(async () => lab.available()),
        accounts.refresh(async () => platform.config.environment === rehearsal.environment),
      ]);
      let record: ReturnType<typeof monitor.finish> | undefined;
      if (at >= next) {
        record = monitor.finish(gauges);
        next = (Math.floor(at / 60000) + 1) * 60000;
      }
      return record;
    },
    tick: monitor.tick,
    status: monitor.status,
  };
}
