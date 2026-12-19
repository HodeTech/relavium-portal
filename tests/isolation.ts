import assert from "node:assert/strict";
import { z } from "zod";

const local = z.strictObject({
  environment: z.literal("isolated"),
  transport: z.literal("memory"),
});
const config = { environment: "isolated", transport: "memory" };
assert.ok(local.safeParse(config).success);
for (const extra of [
  { environment: "production" },
  { transport: "https:" },
  { callback: "external" },
  { transport: undefined },
]) {
  assert.equal(local.safeParse({ ...config, ...extra }).success, false);
}
for (const key of Object.keys(process.env)) {
  assert.ok(
    ["PATH", "TMPDIR", "HOME", "TZ", "DO_NOT_TRACK", "__CF_USER_TEXT_ENCODING"].includes(key),
    "unexpected environment key",
  );
}
console.log("Isolated inputs verified");
