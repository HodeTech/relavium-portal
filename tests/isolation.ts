import assert from "node:assert/strict";
import { environment, isolated } from "./environment.ts";

const config = environment();
for (const extra of [
  { environment: "production" },
  { transport: "https:" },
  { callback: "external" },
  { transport: undefined },
  { hostname: "external.invalid" },
  { socket: "/tmp" },
]) {
  assert.equal(isolated.safeParse({ ...config, ...extra }).success, false);
}
console.log("Isolated inputs verified");
