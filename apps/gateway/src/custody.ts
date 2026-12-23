import { modelId } from "@portal/contracts/catalog";
import { z } from "zod";
import type { Reply, Submission } from "./dispatch.ts";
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
  scheduler: Scheduler<Submission, Reply>,
  input: unknown,
  open: (handle: Readonly<Handle>, deployment: string) => Transport<Submission, Reply> | undefined,
) {
  const binding = Object.freeze(handle.parse(input));
  return scheduler.rotate(
    binding.host,
    binding.region,
    binding.revision,
    (deployment, request, report) => {
      let send: Transport<Submission, Reply> | undefined;
      try {
        send = open(binding, deployment);
      } catch {
        // A vault outage does not establish provider credential revocation.
        send = undefined;
      }
      if (typeof send !== "function") {
        // Reject an accidentally asynchronous resolver without leaking its error.
        void Promise.resolve(send).catch(() => undefined);
        return Promise.resolve({
          attempt: request.attempt,
          result: { state: "void", reason: "unavailable", proof: `vault-${request.attempt}` },
        } as const);
      }
      return send(deployment, request, report);
    },
  );
}
