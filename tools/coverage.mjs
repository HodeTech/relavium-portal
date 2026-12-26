import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { merge, report } from "./lines.mjs";
import { pnpm } from "./runtime.mjs";
import { sourceState } from "./source.mjs";

const destination = resolve("coverage");
mkdirSync(destination, { recursive: true });
assert.ok(lstatSync(destination).isDirectory());
const output = join(destination, "lcov.info");
rmSync(output, { force: true });
const scratch = mkdtempSync(join(destination, "run-"));
try {
  const { metadata } = sourceState();
  execFileSync(process.execPath, [pnpm(process.env.npm_execpath), "run", "ci"], {
    env: { ...process.env, PORTAL_REPORTS: scratch },
    stdio: "inherit",
  });
  assert.deepEqual(sourceState().metadata, metadata, "Source changed during coverage");
  const files = new Map();
  for (const name of ["browser", "portal", "admin", "review"])
    assert.ok(lstatSync(join(scratch, name)).isDirectory());

  for (const part of readdirSync(scratch)) {
    const data = readFileSync(join(scratch, part, "lcov.info"), "utf8");
    assert.ok(data.includes("SF:"), "Empty coverage shard");
    merge(files, data);
  }
  for (const name of ["api", "worker", "gateway", "portal", "admin"]) {
    assert.ok(
      [...files].some(
        ([file, lines]) => file.startsWith(`apps/${name}/src/`) && [...lines.values()].includes(1),
      ),
      `Missing ${name} coverage`,
    );
  }
  const { lcov, hit, total } = report(files);
  writeFileSync(join(scratch, "lcov.info"), lcov);
  renameSync(join(scratch, "lcov.info"), output);
  console.log(
    `Measured workspace lines: ${hit}/${total} (${((hit * 100) / total).toFixed(2)}%) across ${files.size} files`,
  );
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
