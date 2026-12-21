import { scope } from "@portal/config";
import { read, ref, revision } from "@portal/contracts";
import { Readiness } from "@portal/operations";
import { Hono } from "hono";
import { z } from "zod";

export function gateway(input: unknown, health: Pick<Readiness, "response"> = new Readiness()) {
  scope(input, "gateway");
  const app = new Hono();
  app.get("/health/ready", () => health.response());
  app.get("/version", (c) => c.json({ revision }));
  app.onError((_, c) => c.body(null, 500));
  return app;
}

const reader = z.strictObject({
  owner: ref,
  device: ref,
  active: z.literal(true),
  capability: z.literal("status"),
});
// The adapter supplies a fresh trusted session and its own scoped record, never client claims.
export function lookup(
  session: unknown,
  request: Uint8Array,
  record: Uint8Array,
  clock: number,
  previous: unknown,
) {
  const grant = reader.safeParse(session);
  if (!grant.success) return "unauthenticated";
  if (!(request instanceof Uint8Array && record instanceof Uint8Array)) return "denied";
  const query = read(request, clock, grant.data.owner, ["pilot-2"], null);
  const state = read(record, clock, grant.data.owner, ["pilot-2"], previous);
  if (
    typeof query === "string" ||
    query.kind !== "lookup" ||
    !("attempt" in query) ||
    typeof state === "string" ||
    state.kind !== "status"
  )
    return "denied";
  if (query.operation !== state.operation || query.attempt !== state.attempt) return "denied";
  return state;
}
