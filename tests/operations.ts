import assert from "node:assert/strict";
import { environment } from "./environment.ts";
import { laboratory, rehearsal } from "./fixtures/lab.ts";

environment();
for (const key of ["payment", "mail", "identity", "provider", "status", "callback", "credential"]) {
  assert.throws(() => laboratory({ ...rehearsal, [key]: "live" }));
}
const shared = new Set<string>();
const stage = laboratory(rehearsal, shared);
const local = laboratory({ ...rehearsal, environment: "local" }, shared);
stage.capture("sample");
assert.ok(laboratory(rehearsal, shared).confirmed("sample"));
assert.notEqual(local.namespace, stage.namespace);
assert.ok(!local.confirmed("sample"));
const choice = { parts: 2, result: "complete" };
assert.throws(() => stage.provider({ ...choice, endpoint: "external" }));
assert.equal(stage.attempts(), 0);
const streams = Array.from({ length: 64 }, () => stage.provider(choice));
assert.equal(stage.provider(choice).status, 429);
await streams[0]?.body?.cancel();
await Promise.all(
  streams
    .slice(1)
    .map(async (response) => assert.deepEqual(await response.bytes(), new Uint8Array([1, 2]))),
);
assert.equal(stage.active(), 0);
const loss = stage.provider({ ...choice, result: "interrupt" });
await assert.rejects(loss.bytes(), /unknown/);
assert.equal(stage.active(), 0);
assert.equal(stage.attempts(), 65);
console.log("Private simulator passed admission, saturation, cancellation and interruption");
