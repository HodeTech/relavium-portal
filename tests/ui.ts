import assert from "node:assert/strict";
import { z } from "zod";
import { account, windowState } from "../packages/contracts/src/index.ts";
import { asOf, plans, samples } from "../packages/ui/src/samples.ts";

const owner = { kind: "account", owner: "sample", term: "sample", revision: 1 };
assert.equal(samples.length, plans.length);
for (const [index, short] of samples.entries()) {
  if ("start" in short) assert.ok(short.start <= asOf(short) && asOf(short) < short.reset);
  windowState.parse(short);
  account.parse({ ...owner, plan: plans[index]?.toLowerCase(), short });
}
const active = samples[0];
assert.equal(active?.state, "active");
assert.throws(() => windowState.parse({ ...active, reset: active.start }), z.ZodError);
assert.throws(() => account.parse({ ...owner, plan: "ultra", short: active }), z.ZodError);
assert.throws(
  () => account.parse({ ...owner, plan: "plus", short: { state: "absent" } }),
  z.ZodError,
);
console.log("Ten UI samples validated against account and window rules");
