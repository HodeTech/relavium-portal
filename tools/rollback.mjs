import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { api, projectAccount } from "../apps/api/dist/main.js";
import { gateway, lookup } from "../apps/gateway/dist/main.js";
import { worker } from "../apps/worker/dist/main.js";
import { fingerprint } from "./source.mjs";

const config = {
  environment: "local",
  mail: "memory",
  provider: "memory",
  payment: "memory",
  identity: "memory",
  status: "memory",
};
const expected = {
  dirty: Boolean(execFileSync("git", ["status", "--porcelain"], { encoding: "utf8" }).trim()),
  contract: "pilot-1",
  inputs: fingerprint(),
  source: execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim(),
  lock: createHash("sha256").update(readFileSync("pnpm-lock.yaml")).digest("hex"),
};
function provenance(release, app) {
  for (const [key, value] of Object.entries({ ...expected, name: app }))
    assert.equal(release[key], value);
}
function validate(app, expectedName = app) {
  const base = app === "current" ? `${process.env.HOME}/current/` : `apps/${app}/dist/`;
  const release = JSON.parse(readFileSync(`${base}artifact.json`, "utf8"));
  provenance(release, expectedName);
  const actual = readdirSync(base, { recursive: true, withFileTypes: true })
    .filter((x) => x.isFile() && x.name !== "artifact.json")
    .map((x) => `${x.parentPath.replace(/\/$/, "")}/${x.name}`);
  assert.deepEqual(
    actual.sort(),
    Object.keys(release.files)
      .map((x) => base + x)
      .sort(),
  );
  for (const [file, digest] of Object.entries(release.files)) {
    assert.equal(
      createHash("sha256")
        .update(readFileSync(base + file))
        .digest("hex"),
      digest,
    );
  }
  return release;
}
const admin = validate("admin");
const current = validate("portal");
for (const field of ["source", "inputs", "contract", "lock", "name", "dirty"])
  assert.throws(() => provenance({ ...admin, [field]: "mixed" }, "admin"));

for (const app of ["api", "gateway", "worker"]) assert.equal(validate(app).lock, current.lock);
for (const factory of [api, gateway, worker]) {
  for (const extra of [
    { provider: undefined },
    { payment: "live" },
    { callback: "external" },
    { environment: "production" },
  ])
    assert.throws(() => factory({ ...config, ...extra }));
}
const account = api(config);
const stream = gateway(config);
const task = worker(config);
const fixtures = JSON.parse(readFileSync("docs/reference/pilot-1.json", "utf8"));
assert.equal(task.decode(fixtures.controls.notifications[0]).revision, 2);
assert.throws(() => task.decode({}));
assert.equal((await account.request("/version")).status, 200);
const channel = new TransformStream();
stream.get("/sample", () => new Response(channel.readable));
for (const service of [account, stream]) {
  const response = await service.request("/health/ready");
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { ready: false });
}
const reader = (await stream.request("/sample")).body.getReader();
const writer = channel.writable.getWriter();
async function send(value) {
  const [frame] = await Promise.all([reader.read(), writer.write(new TextEncoder().encode(value))]);
  assert.equal(new TextDecoder().decode(frame.value), value);
}
await send("ack");
const live = `${process.env.HOME}/current`;
symlinkSync(`${process.cwd()}/apps/portal/dist`, live);
assert.deepEqual(validate("current", "portal"), current);
symlinkSync(`${process.cwd()}/tests/prior/dist`, `${live}-prior`);
const { renameSync } = await import("node:fs");
renameSync(`${live}-prior`, live);
const prior = validate("current", "prior");
const input = fixtures.examples[1];
const clock = Date.parse(input.asOf);
assert.throws(() => projectAccount(input, "other", clock));
writeFileSync(
  `${process.env.HOME}/snapshot`,
  JSON.stringify([
    ...fixtures.examples
      .filter((x) => x.body.kind === "account")
      .map((x) => projectAccount(x, "owner-a", clock)),
    { ...input, version: "future" },
  ]),
);
assert.equal(prior.name, "prior");
assert.equal(prior.contract, current.contract);
assert.notDeepEqual(prior.files, current.files);
assert.deepEqual(validate("admin"), admin);
assert.equal((await (await account.request("/version")).json()).revision, prior.contract);
await send("complete");
await writer.close();
assert.equal((await reader.read()).done, true);
console.log("Rollback compatible across five artifacts");

const session = { owner: "owner-a", device: "device-a", active: true, capability: "status" };
const messages = fixtures.examples.map((item) => item.body);
const status = messages.find((m) => m.kind === "status");
const request = messages.find((m) => m.kind === "lookup");
assert.equal(lookup(session, request, status).action, "lookup");
assert.equal(lookup({ ...session, active: false }, request, status), "unauthenticated");
assert.equal(lookup({ ...session, owner: "owner-b" }, request, status), "denied");
assert.equal(lookup(session, { ...request, operation: "other" }, status), "denied");

assert.equal(
  lookup(session, request, { ...status, attempt: "old", state: "settled", action: "none" }),
  "denied",
);

const rehearsal = { ...config, environment: "staging-rehearsal" };
const fetchOutside = globalThis.fetch;
let external = 0;
try {
  globalThis.fetch = () => {
    external++;
    throw Error("external route disabled");
  };
  for (const factory of [api, gateway, worker]) {
    for (const key of [
      "identity",
      "mail",
      "payment",
      "provider",
      "status",
      "credentials",
      "callback",
    ]) {
      assert.throws(() => factory({ ...rehearsal, [key]: "live" }));
    }
  }
  for (const app of [api(rehearsal), gateway(rehearsal)]) {
    for (const path of ["/checkout", "/callbacks", "/inference"])
      assert.equal((await app.request(path, { method: "POST" })).status, 404);
  }
  assert.notEqual(worker(rehearsal).config.namespace, task.config.namespace);
  assert.equal(external, 0);
} finally {
  globalThis.fetch = fetchOutside;
}
