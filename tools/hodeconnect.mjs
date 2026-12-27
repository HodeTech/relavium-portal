// Optional paired test. Reuse the producer's disposable PostgreSQL launcher and mTLS fixture.
// No target, service token or connection string is accepted from the shell.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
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
const producer = "7937775cd39571388b7abdc15ee44fdae268b1ed";
assert.equal(git(root, "rev-parse", "HEAD").trim(), producer);
assert.equal(git(root, "status", "--porcelain"), "");
const lab = mkdtempSync(join(tmpdir(), "portal-pair-"));
try {
  const env = { HOME: process.env.HOME, PATH: process.env.PATH, COREPACK_ENABLE_NETWORK: "0" };
  assert.ok(env.HOME && env.PATH, "A trusted home and executable path are required");
  const archive = join(lab, "source.tar");
  git(root, "archive", "--format=tar", `--output=${archive}`, producer);
  execFileSync("/usr/bin/tar", ["-xf", archive], {
    cwd: lab,
    timeout: 30000,
    env: { PATH: "/usr/bin:/bin" },
  });
  // Do not consume ignored dependencies or precompiled files from the sibling checkout.
  const pnpm = join(dirname(process.execPath), "../lib/node_modules/corepack/dist/pnpm.js");
  const options = { cwd: lab, timeout: 120000, env, stdio: "inherit" };
  execFileSync(
    process.execPath,
    [pnpm, "install", "--offline", "--ignore-scripts", "--frozen-lockfile"],
    options,
  );
  execFileSync(process.execPath, [pnpm, "build"], options);
  const source = new URL("..", import.meta.url).href;
  writeFileSync(
    join(lab, "dist/test/integration.test.js"),
    `import {rest} from "${source}apps/api/src/mail/rest.ts";
import * as copy from "${source}apps/api/src/mail/content.ts";
import {pair} from "${source}tests/fixtures/hodeconnect-lab.mjs";
await pair({rest,copy},process.env);`,
  );
  execFileSync(process.execPath, ["scripts/local.mjs", "integration"], {
    ...options,
    timeout: 180000,
  });
} finally {
  rmSync(lab, { recursive: true, force: true });
}
