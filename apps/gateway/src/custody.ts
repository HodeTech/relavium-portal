import { modelId } from "@portal/contracts/catalog";
import { z } from "zod";
import type { Result, Submission } from "./dispatch.ts";
import type { Scheduler, Transport } from "./schedule.ts";

const handle = z.strictObject({
  host: modelId,
  region: z.enum(["eu", "us"]),
  revision: z.int().positive(),
  reference: modelId,
});
type Handle = z.infer<typeof handle>;
// The isolated vault returns a bound send capability. The scheduler never reads
// credential bytes. No vault lookup for a queued, refused or superseded request.
export function install(
  scheduler: Scheduler<Submission, Result>,
  input: unknown,
  open: (handle: Readonly<Handle>) => Transport<Submission, Result> | undefined,
) {
  const binding = Object.freeze(handle.parse(input));
  return scheduler.rotate(
    binding.host,
    binding.region,
    binding.revision,
    (deployment, request, report) => {
      let send: Transport<Submission, Result> | undefined;
      try {
        send = open(binding);
      } catch {
        send = undefined;
      }
      if (!send) {
        report("unauthorized");
        return Promise.resolve({
          state: "void",
          reason: "auth",
          proof: `vault-${request.attempt}`,
        } as const);
      }
      return send(deployment, request, report);
    },
  );
}
