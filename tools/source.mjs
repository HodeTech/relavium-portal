import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { lstatSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { root, runtime } from "./runtime.mjs";

const digest = (data) => createHash("sha256").update(data).digest("hex");
const inputs = [
  "apps",
  "packages",
  "tests",
  "tools",
  "*.json",
  ".gitignore",
  ".gitattributes",
  "pnpm-lock.yaml",
  "pnpm-workspace.yaml",
  ":!docs/analysis/private",
];
export function git(cwd, ...args) {
  return execFileSync("/usr/bin/git", ["--no-optional-locks", "--no-replace-objects", ...args], {
    cwd,
    encoding: "utf8",
    env: {
      PATH: "/usr/bin:/bin",
      GIT_CONFIG_NOSYSTEM: "1",
      GIT_CONFIG_GLOBAL: "/dev/null",
      GIT_NO_LAZY_FETCH: "1",
      GIT_TERMINAL_PROMPT: "0",
    },
  });
}
function checkParents(cwd, path) {
  let current = cwd;
  for (const part of dirname(path).split("/")) {
    current = resolve(current, part);
    const stat = lstatSync(current, { throwIfNoEntry: false });
    if (!stat) break;
    assert.ok(stat.isDirectory(), "Unexpected build input directory");
  }
}
function stamp(path) {
  const stat = lstatSync(path, { bigint: true });
  assert.ok(stat.isFile(), "Unexpected build input type");
  return [stat.dev, stat.ino, stat.ctimeNs, stat.mtimeNs, stat.size].join(":");
}

// ctime and inode are local build guards, never part of reproducible content hashes.
export function sourceState(cwd = root, copy = null) {
  cwd = realpathSync(cwd);
  const source = git(cwd, "rev-parse", "HEAD").trim();
  const list = (...flags) =>
    git(cwd, "ls-files", "-z", ...flags, "--", ...inputs)
      .split("\0")
      .filter(Boolean);
  const deleted = new Set(list("--deleted"));
  for (const path of deleted) checkParents(cwd, path);
  const files = list("--cached", "--others", "--exclude-standard")
    .filter((path) => !deleted.has(path))
    // A reproducible digest needs ordinal paths, independent of the host locale.
    .sort((a, b) => Number(a > b) - Number(a < b));
  const hash = createHash("sha256");
  const changes = createHash("sha256");
  // Compile in a separate workspace so even transient additions under app roots
  // can be detected without concurrent builds mutating those same directories.
  const directories = new Set([cwd]);
  let contract;
  for (const path of files) {
    assert.ok(!path.split("/").includes("node_modules"), "Dependency tree in source inputs");
    for (let parent = dirname(path); parent !== "."; parent = dirname(parent)) {
      directories.add(resolve(cwd, parent));
    }
    checkParents(cwd, path);
    const file = resolve(cwd, path);
    const before = stamp(file);
    const mode = lstatSync(file).mode & 0o111 ? 0o755 : 0o644;
    const content = readFileSync(file);
    if (path === "packages/contracts/src/revision.ts")
      contract = /^export const revision = "(pilot-[1-9]\d*)";\s*$/.exec(content.toString())?.[1];
    assert.equal(stamp(file), before, "Build input changed while reading");
    if (copy) {
      const target = resolve(copy, path);
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(target, content, { flag: "wx", mode });
    }
    hash
      .update(String(mode))
      .update(path)
      .update("\0")
      .update(createHash("sha256").update(content).digest());
    changes.update(before).update("\0");
  }
  for (const dir of directories) {
    const info = lstatSync(dir, { bigint: true });
    changes.update([dir, info.ino, info.ctimeNs].join(":")).update("\0");
  }
  const log = resolve(cwd, git(cwd, "rev-parse", "--git-path", "logs/HEAD").trim());
  const history = lstatSync(log, { bigint: true, throwIfNoEntry: false });
  if (history) changes.update(history.ctimeNs.toString());
  assert.ok(contract, "Expected one explicit workspace contract revision");
  const metadata = {
    dirty: Boolean(git(cwd, "status", "--porcelain", "--untracked-files=all").trim()),
    contract,
    inputs: hash.digest("hex"),
    source,
    lock: digest(readFileSync(resolve(cwd, "pnpm-lock.yaml"))),
    runtime,
  };
  assert.equal(git(cwd, "rev-parse", "HEAD").trim(), source, "Commit changed during capture");
  return { metadata, paths: files, changes: changes.digest("hex") };
}
export function verifySource(before, cwd = root) {
  assert.deepEqual(sourceState(cwd), before, "Build inputs changed during compilation");
}
