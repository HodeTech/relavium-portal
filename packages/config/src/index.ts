import { z } from "zod";
export const local = z.strictObject({
  environment: z.enum(["local", "ci", "staging-rehearsal"]),
  identity: z.literal("memory"),
  mail: z.literal("memory"),
  payment: z.literal("memory"),
  provider: z.literal("memory"),
  status: z.literal("memory"),
});
export function scope(input: unknown, service: "api" | "gateway" | "worker") {
  z.enum(["api", "gateway", "worker"]).parse(service);
  const { environment } = local.parse(input);
  return Object.freeze({ environment, service, namespace: `${environment}/${service}` });
}
