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
  target: "pilot-1" | "pilot-2" = "pilot-1",
) {
  const value = snapshot instanceof Uint8Array ? decodeObject(snapshot) : undefined;
  if (!value || typeof value !== "object") throw new Error("unavailable");
  const body = read(
    value,
    clock,
    owner,
    target === "pilot-1" ? ["pilot-1", "pilot-2"] : [target],
    previous,
  );
  if (typeof body === "string" || body.kind !== "account") throw new Error("unavailable");
  // Never drop an attempt or rewrite the original start to hide a paused window.
  const projection = envelope.safeParse({ ...value, version: target });
  if (!projection.success) throw new Error("unavailable");
  return projection.data;
}
