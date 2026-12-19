import assert from "node:assert/strict";
import { environment } from "./environment.ts";

const config = environment();
for (const extra of [
  { environment: "production" },
  { transport: "https:" },
  { callback: "external" },
  { transport: undefined },
  { hostname: "external.invalid" },
  { socket: "/tmp" },
]) {
  assert.throws(() =>
    environment({ ...process.env, PORTAL_TEST: JSON.stringify({ ...config, ...extra }) }),
  );
}
console.log("Isolated inputs verified");
