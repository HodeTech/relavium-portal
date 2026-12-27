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
import { pathToFileURL } from "node:url";
import { merge, nodeLines, report, verifyWorkspace } from "./lines.mjs";
import { pnpm } from "./runtime.mjs";
import { git, sourceState } from "./source.mjs";

function toolCoverage(directory) {
  const files = new Map();
  const sources = new Map();
  for (const name of readdirSync("tools")) {
    // The Bun-only adapter has no Node V8 profile.
    if (name === "coverage.test.mjs" || !name.endsWith(".mjs")) continue;
    const file = join("tools", name);
    sources.set(pathToFileURL(file).href, { file, source: readFileSync(file, "utf8") });
  }
  for (const name of readdirSync(directory)) {
    assert.match(name, /^coverage-\d+-\d+-\d+\.json$/);
    const profile = JSON.parse(readFileSync(join(directory, name), "utf8"));
    for (const entry of profile.result) {
      const script = sources.get(entry.url);
      if (script) nodeLines(files, entry, script.file, script.source);
    }
  }
  for (const name of ["accounts", "browser", "check-coverage", "isolated", "lines"])
    assert.ok(files.has(`tools/${name}.mjs`), `Missing ${name} profile`);
  return report(files);
}

const destination = resolve("coverage");
mkdirSync(destination, { recursive: true });
assert.ok(lstatSync(destination).isDirectory());
const output = join(destination, "lcov.info");
rmSync(output, { force: true });
const scratch = mkdtempSync(join(destination, "run-"));
try {
  const { metadata } = sourceState();
  const directory = join(scratch, "node");
  execFileSync(process.execPath, [pnpm(process.env.npm_execpath), "run", "ci"], {
    env: { ...process.env, PORTAL_REPORTS: scratch, NODE_V8_COVERAGE: directory },
    stdio: "inherit",
  });
  assert.deepEqual(sourceState().metadata, metadata, "Source changed during coverage");
  const files = new Map();
  for (const name of ["browser", "portal", "admin", "review"])
    assert.ok(lstatSync(join(scratch, name)).isDirectory());

  for (const part of readdirSync(scratch)) {
    if (part === "node") continue;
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
  verifyWorkspace(
    files,
    git(
      process.cwd(),
      "ls-files",
      "-z",
      "--cached",
      "--others",
      "--exclude-standard",
      "--",
      "apps",
      "packages",
    ).split("\0"),
  );
  const { lcov, hit, total } = report(files);
  const tools = toolCoverage(directory);
  writeFileSync(join(scratch, "lcov.info"), lcov + tools.lcov);
  renameSync(join(scratch, "lcov.info"), output);
  console.log(`Measured Node tool lines: ${tools.hit}/${tools.total}`);
  console.log(
    `Measured workspace lines: ${hit}/${total} (${((hit * 100) / total).toFixed(2)}%) across ${files.size} files`,
  );
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
