import { scope } from "@portal/config";
import { revision } from "@portal/contracts";
import { Readiness } from "@portal/operations";
import { Hono } from "hono";
export function api(input: unknown, health = new Readiness()) {
  scope(input, "api");
  const app = new Hono();
  app.get("/health/ready", () => health.response());
  app.get("/version", (c) => c.json({ revision }));
  app.onError((_, c) => c.body(null, 500));
  return app;
}

import { envelope } from "@portal/contracts";
export function projectAccount(snapshot: unknown, owner: string, clock: number) {
  const value = envelope.parse(snapshot);
  if (
    value.body.kind !== "account" ||
    value.body.owner !== owner ||
    !Number.isFinite(clock) ||
    clock < Date.parse(value.asOf) ||
    clock >= Date.parse(value.expires)
  )
    throw Error("unavailable");
  return value;
}
