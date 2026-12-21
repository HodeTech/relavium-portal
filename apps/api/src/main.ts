import { host } from "./access/devices.ts";
import { staff } from "./access/staff.ts";

export { deliverNotices } from "./access/devices.ts";

import { scope } from "@portal/config";
import { decodeObject, envelope, read, revision } from "@portal/contracts";
import { Readiness } from "@portal/operations";
import { Hono } from "hono";
import { customer } from "./access/accounts.ts";
import { admin, portal } from "./access/auth.ts";
import { endpoint, type LocalServices } from "./access/common.ts";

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

export function privateAccounts(input: unknown, services: LocalServices) {
  const app = api(input);
  app.route("/private/v1/cli", endpoint(services, portal, host));
  app.route("/private/v1/account", endpoint(services, portal, customer));
  return app;
}

export function privateStaff(input: unknown, services: LocalServices) {
  const app = api(input);
  app.route("/private/v1/staff", endpoint(services, admin, staff));
  return app;
}
