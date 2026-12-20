import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { lstatSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { root, runtime } from "./runtime.mjs";

const digest = (data) => createHash("sha256").update(data).digest("hex");
const inputs = [
  "apps",
  "packages",
  "tests",
  "tools",
  "*.json",
  "pnpm-lock.yaml",
  "pnpm-workspace.yaml",
  ":!docs/analysis/private",
];
function git(cwd, ...args) {
  return execFileSync("/usr/bin/git", args, { cwd, encoding: "utf8" });
}
function stamp(path) {
  const stat = lstatSync(path, { bigint: true });
  assert.ok(stat.isFile(), "Unexpected build input type");
  return [stat.dev, stat.ino, stat.ctimeNs, stat.mtimeNs, stat.size].join(":");
}

// ctime and inode are local build guards, never part of reproducible content hashes.
export function sourceState(cwd = root) {
  const source = git(cwd, "rev-parse", "HEAD").trim();
  const list = (...flags) =>
    git(cwd, "ls-files", "-z", ...flags, "--", ...inputs)
      .split("\0")
      .filter(Boolean);
  const deleted = new Set(list("--deleted"));
  const files = list("--cached", "--others", "--exclude-standard")
    .filter((path) => !deleted.has(path))
    .sort();
  const hash = createHash("sha256");
  const changes = createHash("sha256");
  for (const path of files) {
    const file = resolve(cwd, path);
    const before = stamp(file);
    const content = readFileSync(file);
    assert.equal(stamp(file), before, "Build input changed while reading");
    hash.update(path).update("\0").update(createHash("sha256").update(content).digest());
    changes.update(before).update("\0");
  }
  const metadata = {
    dirty: Boolean(git(cwd, "status", "--porcelain").trim()),
    contract: "pilot-1",
    inputs: hash.digest("hex"),
    source,
    lock: digest(readFileSync(resolve(cwd, "pnpm-lock.yaml"))),
    runtime,
  };
  assert.equal(git(cwd, "rev-parse", "HEAD").trim(), source, "Commit changed during capture");
  return { metadata, changes: changes.digest("hex") };
}
export function verifySource(before, cwd = root) {
  assert.deepEqual(sourceState(cwd), before, "Build inputs changed during compilation");
}
