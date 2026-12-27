// Optional paired test. Reuse the producer's disposable PostgreSQL launcher and mTLS fixture.
// No target, service token or connection string is accepted from the shell.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { git } from "./source.mjs";

assert.ok(
  process.argv.length === 3 && process.argv[2] === "../HodeConnect",
  "Expected ../HodeConnect",
);
const root = fileURLToPath(new URL("../../HodeConnect", import.meta.url));
assert.equal(realpathSync(root), root);
assert.equal(git(root, "rev-parse", "--show-toplevel").trim(), root);
assert.equal(git(root, "rev-parse", "HEAD").trim(), "7937775cd39571388b7abdc15ee44fdae268b1ed");
assert.equal(git(root, "status", "--porcelain"), "");
const lab = mkdtempSync(join(tmpdir(), "portal-pair-"));
try {
  mkdirSync(join(lab, "dist/test"), { recursive: true });
  for (const path of [
    "db",
    "scripts",
    "dist/src",
    "dist/scripts",
    "node_modules",
    "contracts",
    "package.json",
  ]) {
    symlinkSync(join(root, path), join(lab, path));
  }
  const source = new URL("..", import.meta.url).href;
  writeFileSync(
    join(lab, "dist/test/integration.test.js"),
    `import {rest} from "${source}apps/api/src/mail/rest.ts";
import * as copy from "${source}apps/api/src/mail/content.ts";
import {pair} from "${source}tests/fixtures/hodeconnect-lab.mjs";
await pair({rest,copy},process.env);`,
  );
  execFileSync(process.execPath, ["scripts/local.mjs", "integration"], {
    cwd: lab,
    stdio: "inherit",
    env: { PATH: process.env.PATH, HOME: process.env.HOME },
  });
} finally {
  rmSync(lab, { recursive: true, force: true });
}
