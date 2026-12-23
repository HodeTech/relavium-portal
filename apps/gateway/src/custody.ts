import { modelId } from "@portal/contracts/catalog";
import { z } from "zod";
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
export function install<I, O>(
  scheduler: Scheduler<I, O>,
  input: unknown,
  open: (handle: Readonly<Handle>) => Transport<I, O> | undefined,
) {
  const binding = Object.freeze(handle.parse(input));
  return scheduler.rotate(
    binding.host,
    binding.region,
    binding.revision,
    (deployment, request, report) => {
      const send = open(binding);
      if (!send) {
        report("unauthorized");
        throw new Error("Vault unavailable");
      }
      return send(deployment, request, report);
    },
  );
}
