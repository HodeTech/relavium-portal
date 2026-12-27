// Optional paired test. Reuse the producer's disposable PostgreSQL launcher and mTLS fixture.
// No target, service token or connection string is accepted from the shell.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { git } from "./source.mjs";

assert.ok(
  process.argv.length === 3 && process.argv[2] === "../HodeConnect",
  "Expected ../HodeConnect",
);
const root = fileURLToPath(new URL("../../HodeConnect", import.meta.url));
assert.equal(realpathSync(root), root);
assert.equal(git(root, "rev-parse", "--show-toplevel").trim(), root);
const producer = "3d318314961e6823193362546b8082c391443c13";
const archiveDigest = "0f118f6f382d2460241e241d1b288afbc5eaf1a36381fbec14faba083b251736";
const schemaDigest = "12be93e7d30f95e460d43f186c764a755900e35f1edeb3140cd13913e61318eb";
const sha256 = (file) => createHash("sha256").update(readFileSync(file)).digest("hex");
assert.equal(git(root, "rev-parse", "HEAD").trim(), producer);
assert.ok(!git(root, "status", "--porcelain"), "Expected a clean producer checkout");
const lab = mkdtempSync(join(tmpdir(), "portal-pair-"));
try {
  const env = { HOME: process.env.HOME, PATH: process.env.PATH, COREPACK_ENABLE_NETWORK: "0" };
  assert.ok(env.HOME && env.PATH, "A trusted home and executable path are required");
  const archive = join(lab, "source.tar");
  git(root, "archive", "--format=tar", `--output=${archive}`, producer);
  assert.equal(sha256(archive), archiveDigest, "Unexpected HodeConnect archive");
  execFileSync("/usr/bin/tar", ["-xf", archive], {
    cwd: lab,
    timeout: 30000,
    env: { PATH: "/usr/bin:/bin" },
  });
  assert.equal(sha256(join(lab, "contracts/v2.openapi.json")), schemaDigest, "Unexpected OpenAPI");
  // Require the producer's pinned PostgreSQL image locally before Docker can attempt a pull.
  const docker = (...args) =>
    execFileSync("docker", args, {
      encoding: "utf8",
      timeout: 10000,
      env: { HOME: env.HOME, PATH: "/usr/bin:/bin:/usr/local/bin:/opt/homebrew/bin" },
    });
  assert.ok(
    docker("context", "inspect", "--format", "{{.Endpoints.docker.Host}}").startsWith("unix://"),
  );
  const [image] =
    readFileSync(join(lab, "scripts/local.mjs"), "utf8").match(/postgres@sha256:[a-f0-9]{64}/) ??
    [];
  assert.ok(
    image && docker("image", "inspect", "--format", "{{.Id}}", image).startsWith("sha256:"),
  );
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
} finally {
  rmSync(lab, { recursive: true, force: true });
}
