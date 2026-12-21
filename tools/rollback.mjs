import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, readFileSync, symlinkSync, unlinkSync, writeFileSync } from "node:fs";
import { scope } from "../packages/config/src/index.ts";
import { environment } from "../tests/environment.ts";
import { inspect, loadServers, provenance, validate } from "./artifacts.mjs";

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
const index = readFileSync(`${sample}index.html`, "utf8");
for (const markup of ["<script>alert(1)</script>", '<img src="https://other.invalid/">']) {
  writeFileSync(`${sample}index.html`, index + markup);
  assert.throws(() => inspect(sample, "portal"), /Unexpected preview document/);
}
writeFileSync(`${sample}index.html`, index);
const linked = `${work}/linked`;
symlinkSync(sample, linked);
assert.throws(() => inspect(`${linked}/`, "portal"), /Invalid release root/);
const empty = `${work}/empty-server/`;
cpSync("apps/api/dist", empty, { recursive: true });
unlinkSync(`${empty}main.js`);
writeFileSync(`${empty}artifact.json`, JSON.stringify({ ...validate("api"), files: {} }));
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

// Even a valid earlier module must stay unevaluated if the final bundle is stale.
for (const app of ["api", "gateway", "worker"]) {
  const dir = `${work}/${app}/dist/`;
  cpSync(`apps/${app}/dist`, dir, { recursive: true });
  const source = "globalThis.rollbackProbe = true;";
  writeFileSync(`${dir}main.js`, source);
  if (app !== "worker") {
    const release = validate(app);
    release.files["main.js"] = createHash("sha256").update(source).digest("hex");
    writeFileSync(`${dir}artifact.json`, JSON.stringify(release));
    inspect(dir, app);
  }
}
await assert.rejects(loadServers(work), assert.AssertionError);
assert.equal(globalThis.rollbackProbe, undefined);

const [{ api, projectAccount }, { gateway, lookup }, { worker, scheduleObservations }] =
  await loadServers();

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
assert.equal((await account.request("/private/v1/account", { method: "POST" })).status, 404);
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
function reload(target) {
  return JSON.parse(
    execFileSync(process.execPath, ["--no-env-file", "--no-install", "tools/reload.mjs", target], {
      timeout: 5000,
      encoding: "utf8",
    }),
  );
}
const server = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: stream.fetch });
try {
  const response = fetch(new URL("/sample", server.url), {
    redirect: "error",
    signal: AbortSignal.timeout(15000),
  });

  const writer = channel.writable.getWriter();
  const encoder = new TextEncoder();
  const ack = writer.write(encoder.encode("ack"));
  const reader = (await response).body.getReader();
  await ack;
  assert.equal(new TextDecoder().decode((await reader.read()).value), "ack");
  async function send(value) {
    const [frame] = await Promise.all([
      reader.read(),
      writer.write(new TextEncoder().encode(value)),
    ]);
    assert.equal(new TextDecoder().decode(frame.value), value);
  }

  const live = `${work}/current`;
  symlinkSync(`${process.cwd()}/apps/portal/dist`, live);
  assert.deepEqual(reload("portal"), { site: current, admin });
  symlinkSync(`${process.cwd()}/tests/prior/dist`, `${live}-prior`);
  const { renameSync } = await import("node:fs");
  renameSync(`${live}-prior`, live);
  const prior = validate("current", "prior");
  assert.deepEqual(reload("prior"), { site: prior, admin });
  await send("complete");
  await writer.close();
  assert.equal((await reader.read()).done, true);
} finally {
  await server.stop(true);
}
const prior = validate("current", "prior");
const extra = `${work}/prior-copy/`;
cpSync("tests/prior/dist", extra, { recursive: true });
assert.deepEqual(inspect(extra, "prior"), prior);
writeFileSync(`${extra}assets/artifact.json`, "{}");
assert.throws(() => inspect(extra, "prior"), assert.AssertionError);
const input = fixtures.examples[1];
const clock = Date.parse(input.asOf);
const wire = (value) => new TextEncoder().encode(JSON.stringify(value));
const invalidWire = (item) => [
  new TextEncoder().encode("{"),
  new Uint8Array([255]),
  new Uint8Array(8193),
  new TextEncoder().encode(JSON.stringify(item).replace("{", '{"asOf":null,')),
  wire({ ...item, version: "unknown" }),
  wire({ ...item, expires: item.asOf }),
];
assert.throws(() => projectAccount(wire(input), "other", clock, null));
for (const invalid of invalidWire(input))
  assert.throws(() => projectAccount(invalid, "owner-a", clock, null));
for (const previous of [{ ...input.body, revision: 2 }, fixtures.examples[0].body]) {
  assert.throws(() => projectAccount(wire(input), "owner-a", clock, previous));
}
assert.throws(() => projectAccount(input, "owner-a", clock, null));
const supplement = JSON.parse(readFileSync("docs/reference/pilot-2.json", "utf8"));
const compatible = supplement.examples.find(
  (x) => x.body.kind === "account" && x.body.short.state === "unopened" && x.body.plan === "plus",
);
const projected = projectAccount(wire(compatible), "owner-a", clock, null);
assert.deepEqual(projected, input);
writeFileSync(`${work}/snapshot`, JSON.stringify(projected));
const modern = supplement.examples.find(
  (x) => x.body.kind === "account" && x.body.short.state === "uncertain",
);
assert.deepEqual(projectAccount(wire(modern), "owner-a", clock, null, "pilot-2"), modern);
assert.throws(() => projectAccount(wire(modern), "owner-a", clock, null));
assert.equal(prior.name, "prior");
assert.equal(prior.contract, current.contract);
assert.notDeepEqual(prior.files, current.files);
assert.deepEqual(validate("admin"), admin);
assert.equal((await (await account.request("/version")).json()).revision, prior.contract);

console.log("Rollback compatible across five artifacts");

const session = { owner: "owner-a", device: "device-a", active: true, capability: "status" };
const [status, settled] = supplement.examples.filter((x) => x.body.kind === "status");
const request = supplement.examples.find((x) => x.body.kind === "lookup");
const query = wire(request),
  result = wire(status);
assert.equal(lookup(session, query, result, clock, null).action, "lookup");
const legacy = fixtures.examples.find((x) => x.body.kind === "lookup");
for (const rejected of [request, wire(legacy)])
  assert.equal(lookup(session, rejected, result, clock, null), "denied");
assert.equal(lookup(session, query, status, clock, null), "denied");
assert.equal(lookup(session, query, wire(settled), clock, status.body).action, "none");
assert.equal(lookup(session, query, result, clock, settled.body), "denied");
assert.equal(lookup({ ...session, active: false }, query, result, clock, null), "unauthenticated");
assert.equal(lookup({ ...session, owner: "owner-b" }, query, result, clock, null), "denied");
for (const invalid of invalidWire(request))
  assert.equal(lookup(session, invalid, result, clock, null), "denied");
for (const invalid of invalidWire(status))
  assert.equal(lookup(session, query, invalid, clock, null), "denied");
for (const change of [{ operation: "other" }, { attempt: "old" }, { owner: "owner-b" }]) {
  assert.equal(
    lookup(session, query, wire({ ...status, body: { ...status.body, ...change } }), clock, null),
    "denied",
  );
}
assert.equal(lookup(session, query, result, Date.parse(status.expires), null), "denied");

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
  const host = new AbortController();
  let deliveries = 0;
  const runtime = scheduleObservations(
    rehearsal,
    Date.now,
    {
      environment: rehearsal.environment,
      async accept() {
        deliveries++;
      },
    },
    {
      signal: host.signal,
      accounts: async () => true,
      admission: async () => true,
      gauges: () => ({ paymentLagMs: 0, reservationAgeMs: 0, releaseDrift: false }),
    },
  );
  const services = [api(rehearsal, runtime.accounts), gateway(rehearsal, runtime.admission)];
  try {
    await new Promise((resolve) => setTimeout(resolve, 0));
    for (const app of services) assert.equal((await app.request("/health/ready")).status, 200);
  } finally {
    host.abort();
    assert.ok(await runtime.stopped);
  }
  assert.equal(deliveries, 0);
  for (const app of services) assert.equal((await app.request("/health/ready")).status, 503);
  assert.equal(external, 0);
} finally {
  globalThis.fetch = fetchOutside;
}
