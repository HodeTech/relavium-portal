import { scope } from "@portal/config";
import { decodeObject, envelope, read, revision } from "@portal/contracts";
import { Readiness } from "@portal/operations";
import { Hono } from "hono";

export function api(input: unknown, health: Pick<Readiness, "response"> = new Readiness()) {
  scope(input, "api");
  const app = new Hono();
  app.get("/health/ready", () => health.response());
  app.get("/version", (c) => c.json({ revision }));
  app.onError((_, c) => c.body(null, 500));
  return app;
}

export function projectAccount(
  snapshot: Uint8Array,
  owner: string,
  clock: number,
  previous: unknown,
) {
  const value = snapshot instanceof Uint8Array ? decodeObject(snapshot) : undefined;
  const body = read(value, clock, owner, [revision], previous);
  if (typeof body === "string" || body.kind !== "account") throw new Error("unavailable");
  return envelope.parse(value);
}
