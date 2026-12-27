// Optional paired test. Reuse the producer's disposable PostgreSQL launcher and mTLS fixture.
// No target, service token or connection string is accepted from the shell.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { git, sourceState, verifySource } from "./source.mjs";

assert.ok(
  process.argv.length === 3 && process.argv[2] === "../HodeConnect",
  "Expected ../HodeConnect",
);
const root = fileURLToPath(new URL("../../HodeConnect", import.meta.url));
assert.equal(realpathSync(root), root);
assert.equal(git(root, "rev-parse", "--show-toplevel").trim(), root);
const producer = "5380b20ad756aad5bf9e99445b99a0d989e9ae8f";
const archiveDigest = "953bb94951d4bc85a601f2b65a060d4365c559ed2d65f7eddae9a57601530174";
const schemaDigest = "910e986c465db221a78cb42680043b0cac8d5ab6aaabe4d472336a6b06013488";
const sha256 = (file) => createHash("sha256").update(readFileSync(file)).digest("hex");
assert.equal(git(root, "rev-parse", "HEAD").trim(), producer);
assert.ok(!git(root, "status", "--porcelain"), "Expected a clean producer checkout");
const portal = sourceState();
assert.equal(portal.metadata.dirty, false, "Expected a clean Portal checkout");
const lab = mkdtempSync(join(tmpdir(), "portal-pair-"));
try {
  const env = { HOME: process.env.HOME, PATH: process.env.PATH, COREPACK_ENABLE_NETWORK: "0" };
  assert.ok(env.HOME && env.PATH, "A trusted home and executable path are required");
  const archive = join(lab, "source.tar");
  git(root, "archive", "--format=tar", `--output=${archive}`, producer);
  assert.equal(sha256(archive), archiveDigest, "Unexpected HodeConnect archive");
  const tar = ["/usr/bin/tar", "/bin/tar"].find(existsSync);
  assert.ok(tar, "A local tar installation is required");
  execFileSync(tar, ["-xf", archive], {
    cwd: lab,
    timeout: 30000,
    env: { PATH: "/usr/bin:/bin" },
  });
  assert.equal(sha256(join(lab, "contracts/v2.openapi.json")), schemaDigest, "Unexpected OpenAPI");
  // Require the producer's pinned PostgreSQL image locally before Docker can attempt a pull.
  // Match the pinned producer's CLI selection for preflight and execution.
  const dockerBinary = [
    "/usr/bin/docker",
    "/bin/docker",
    "/usr/local/bin/docker",
    "/opt/homebrew/bin/docker",
  ].find(existsSync);
  assert.ok(dockerBinary, "A local Docker installation is required");
  const docker = (...args) =>
    execFileSync(dockerBinary, args, {
      encoding: "utf8",
      timeout: 10000,
      env: { HOME: env.HOME, PATH: "/usr/bin:/bin" },
    });
  assert.ok(
    docker("context", "inspect", "--format", "{{.Endpoints.docker.Host}}").startsWith("unix://"),
  );
  const script = readFileSync(join(lab, "scripts/local.mjs"), "utf8");
  const image = /postgres@sha256:[a-f0-9]{64}/.exec(script)?.[0];
  assert.ok(image);
  // The image ID hashes the configuration, not the pinned manifest.
  const digests = JSON.parse(
    docker("image", "inspect", "--format", "{{json .RepoDigests}}", image),
  );
  assert.ok(digests.some((digest) => [image, `docker.io/library/${image}`].includes(digest)));
  // Do not consume ignored dependencies or precompiled files from the sibling checkout.
  const pnpm = join(dirname(process.execPath), "../lib/node_modules/corepack/dist/pnpm.js");
  const options = { cwd: lab, timeout: 120000, env, stdio: "inherit" };
  execFileSync(
    process.execPath,
    [pnpm, "install", "--offline", "--ignore-scripts", "--frozen-lockfile"],
    options,
  );
  execFileSync(process.execPath, [pnpm, "build"], options);
  const fixture = new URL("../tests/fixtures/hodeconnect-lab.mjs", import.meta.url);
  const { isolatedDatabase } = await import("./isolated.mjs");
  await isolatedDatabase(async (socket, run) => {
    writeFileSync(
      join(lab, "dist/test/integration.test.js"),
      `import {pair} from ${JSON.stringify(fixture.href)};
await pair(process.env, ${JSON.stringify(socket)});`,
    );
    await run(process.execPath, ["scripts/local.mjs", "integration"], { cwd: lab, env }, 180000);
  });
  verifySource(portal);
} finally {
  rmSync(lab, { recursive: true, force: true });
}
