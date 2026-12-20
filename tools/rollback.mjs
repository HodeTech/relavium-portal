import assert from "node:assert/strict";
import { cpSync, readFileSync, symlinkSync, unlinkSync, writeFileSync } from "node:fs";
import { api, projectAccount } from "../apps/api/dist/main.js";
import { gateway, lookup } from "../apps/gateway/dist/main.js";
import { worker } from "../apps/worker/dist/main.js";
import { scope } from "../packages/config/src/index.ts";
import { environment } from "../tests/environment.ts";
import { inspect, provenance, validate } from "./artifacts.mjs";

const work = environment().socket;
const config = {
  environment: "local",
  mail: "memory",
  provider: "memory",
  payment: "memory",
  identity: "memory",
  status: "memory",
};
assert.throws(() => scope(config, "other"), /Invalid option/);
const admin = validate("admin");
const current = validate("portal");
const sample = `${work}/preview-files/`;
cpSync("apps/portal/dist", sample, { recursive: true });
assert.deepEqual(inspect(sample, "portal"), current);
const index = readFileSync(sample + "index.html", "utf8");
for (const markup of ["<script>alert(1)</script>", '<img src="https://other.invalid/">']) {
  writeFileSync(sample + "index.html", index + markup);
  assert.throws(() => inspect(sample, "portal"), /Unexpected preview document/);
}
writeFileSync(sample + "index.html", index);
const linked = work + "/linked";
symlinkSync(sample, linked);
assert.throws(() => inspect(linked + "/", "portal"), /Invalid release root/);
const empty = work + "/empty-server/";
cpSync("apps/api/dist", empty, { recursive: true });
unlinkSync(empty + "main.js");
writeFileSync(empty + "artifact.json", JSON.stringify({ ...validate("api"), files: {} }));
assert.throws(() => inspect(empty, "api"), assert.AssertionError);
assert.throws(() => provenance({ ...admin, unexpected: true }, "admin"), assert.AssertionError);
writeFileSync(`${sample}private.json`, "{}");
assert.throws(() => inspect(sample, "portal"));
unlinkSync(`${sample}private.json`);
const asset = Object.keys(current.files).find((name) => name.endsWith(".js"));
writeFileSync(sample + asset, "changed");
assert.throws(() => inspect(sample, "portal"));
unlinkSync(sample + asset);
symlinkSync(`${process.cwd()}/apps/portal/dist/${asset}`, sample + asset);
assert.throws(() => inspect(sample, "portal"));
console.log("Static preview roots rejected extra files, changed bytes and symbolic links");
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
const live = `${work}/current`;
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
  `${work}/snapshot`,
  JSON.stringify([
    ...fixtures.examples
      .filter((x) => x.body.kind === "account")
      .map((x) => projectAccount(x, "owner-a", clock)),
    { ...input, version: "future" },
    { ...input, body: { ...input.body, owner: "other" } },
    { ...input, expires: "2026-12-19T14:00:00Z" },
    { ...input, asOf: "2026-12-19T14:00:01Z" },
    { ...input, extra: true },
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
    throw new Error("external route disabled");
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
