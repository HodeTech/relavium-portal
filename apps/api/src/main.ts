import { scope } from "@portal/config";
import { revision } from "@portal/contracts";
import { Hono } from "hono";
export function api(input: unknown) {
  scope(input, "api");
  const app = new Hono();
  app.get("/version", (c) => c.json({ revision }));
  app.onError((_, c) => c.body(null, 500));
  return app;
}
