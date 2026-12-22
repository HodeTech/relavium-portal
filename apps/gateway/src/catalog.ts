import { modelId, plan } from "@portal/contracts/catalog";
import { z } from "zod";

const request = z.strictObject({
  operation: z.uuid().toLowerCase(),
  attempt: z.uuid().toLowerCase(),
  release: z.int().positive(),
  version: z.int().positive(),
  offer: modelId,
  input: z.int().positive(),
  output: z.int().positive(),
  funding: z.enum(["included", "extra"]),
  plan,
});
type Access = {
  scope: string;
  device: string;
  tenant: string;
  payer: string;
  plan: z.infer<typeof plan>;
  extra: boolean;
};
export type Start = z.infer<typeof request>;
type Identity = { scope: string; device: string; tenant: string; payer: string };
function same(a: Identity, b: Identity) {
  return (
    a.device === b.device && a.scope === b.scope && a.payer === b.payer && a.tenant === b.tenant
  );
}
// Called synchronously under the private authority lock. The session and grant come from the host.
export function streams<Rate>() {
  type Attempt = {
    data: string;
    identity: Identity;
    request: Start;
    route: string;
    rate: Rate;
    units?: number;
  };
  const operations = new Map<string, Attempt>();
  const attempts = new Set<string>();
  return {
    start(
      user: Access | undefined,
      input: unknown,
      resolve: (intent: Start) => { rate: Rate; route: string; data: string } | undefined,
    ) {
      const command = request.safeParse(input).data;
      if (
        !user ||
        !command ||
        command.plan !== user.plan ||
        command.attempt === command.operation ||
        operations.has(command.operation) ||
        attempts.has(command.attempt) ||
        (command.funding === "extra" && !user.extra)
      )
        return false;
      const binding = resolve(command);
      if (!binding) return false;
      operations.set(command.operation, {
        identity: { ...user },
        request: command,
        route: binding.route,
        data: binding.data,
        rate: structuredClone(binding.rate),
      });
      attempts.add(command.attempt);
      return true;
    },
    finish(owner: Identity, operation: string, attempt: string, units: number) {
      const item = operations.get(operation.toLowerCase());
      if (
        !item ||
        !same(item.identity, owner) ||
        item.request.attempt !== attempt.toLowerCase() ||
        !Number.isSafeInteger(units) ||
        units < 0 ||
        units > item.request.output
      )
        return;
      if (item.units !== undefined && item.units !== units) return;
      item.units = units;
      return structuredClone({
        release: item.request.release,
        data: item.data,
        rate: item.rate,
        route: item.route,
        units,
      });
    },
    get settled() {
      return [...operations.values()].filter((item) => item.units !== undefined).length;
    },
  };
}
