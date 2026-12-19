import { scope } from "@portal/config";
import { revision } from "@portal/contracts";
import { Readiness } from "@portal/operations";
import { Hono } from "hono";
export function gateway(input: unknown, health = new Readiness()) {
  scope(input, "gateway");
  const app = new Hono();
  app.get("/health/ready", () => health.response());
  app.get("/version", (c) => c.json({ revision }));
  app.onError((_, c) => c.body(null, 500));
  return app;
}

import { message, ref } from "@portal/contracts";
import { z } from "zod";

const reader = z.strictObject({
  owner: ref,
  device: ref,
  active: z.literal(true),
  capability: z.literal("status"),
});
// The adapter supplies a fresh trusted session and its own scoped record, never client claims.
export function lookup(session: unknown, request: unknown, record: unknown) {
  const grant = reader.safeParse(session);
  if (!grant.success) return "unauthenticated";
  const query = message.safeParse(request);
  const state = message.safeParse(record);
  if (
    !query.success ||
    query.data.kind !== "lookup" ||
    !state.success ||
    state.data.kind !== "status"
  )
    return "denied";
  if (
    grant.data.owner !== query.data.owner ||
    state.data.owner !== grant.data.owner ||
    query.data.operation !== state.data.operation ||
    query.data.attempt !== state.data.attempt
  )
    return "denied";
  return state.data;
}
