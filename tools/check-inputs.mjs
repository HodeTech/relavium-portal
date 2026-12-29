import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  renameSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { checkBrowser } from "./boundaries.mjs";
import { imports } from "./check-workspaces.mjs";
import { promote, release, trustedStore } from "./releases.mjs";
import { checkLock, platformTools, pnpm } from "./runtime.mjs";
import { scratch } from "./scratch.mjs";
import { sourceState, verifySource } from "./source.mjs";
import { stageCache } from "./status-baseline.mjs";
import { stopWriter, writerGroup } from "./writer.mjs";

assert.throws(
  () => imports("apps/api", "apps/api/src/test.ts", 'import "postgres"', {}),
  /Undeclared dependency/,
);
for (const [file, source] of [
  ["test.ts", 'require("postgres")'],
  ["test.ts", 'import {createRequire} from "node:module"'],
  ["test.ts", 'import data from "./entry.json"'],
  ["test.ts", 'import "../../other/src/hidden"'],
  ["test.css", '@import "../other/style.css"'],
  ["test.html", '<script type="module" src="/other/main.tsx"></script>'],
])
  assert.throws(() => imports("apps/api", `apps/api/src/${file}`, source, {}));
for (const name of ["node:fs", "fs", "node:path", "node:fs/promises"]) {
  assert.throws(
    () => imports("apps/portal", "apps/portal/src/sample.ts", `import "${name}"`, {}),
    /Node dependency/,
  );
  assert.throws(() => checkBrowser(name, "apps/portal"), /outside browser scope/);
}
for (const surface of ["admin", "portal"]) {
  const root = resolve("apps", surface);
  for (const asset of ["dm-sans.woff2", "dm-sans-extended.woff2", "dm-sans-license.txt"])
    checkBrowser(resolve("packages/ui/brand", asset), root);
  assert.throws(
    () => checkBrowser(resolve("packages/ui/package.json"), root),
    /outside browser scope/,
  );
}
await assert.rejects(release("invalid"), /single known application/);
assert.throws(() => platformTools("darwin-x64"), /Unsupported build host/);
assert.throws(() => pnpm("pnpm"), /pinned pnpm/);

await scratch("portal-inputs-", async (fixture, run) => {
  await assert.rejects(run(join(fixture, "absent"), [], {}, 500), { code: "ENOENT" });
  const cache = join(fixture, "cache");
  const copy = join(fixture, "npm");
  const lock = join(fixture, "package-lock.json");
  const sum = createHash("sha512").update("cached").digest();
  const hex = sum.toString("hex");
  const file = join("_cacache/content-v2/sha512", hex.slice(0, 2), hex.slice(2, 4), hex.slice(4));
  const integrity = `sha512-${sum.toString("base64")}`;
  mkdirSync(join(cache, file, ".."), { recursive: true });
  writeFileSync(join(cache, file), "cached");
  writeFileSync(lock, JSON.stringify({ packages: { one: { integrity } } }));
  stageCache(lock, cache, copy);
  assert.equal(readFileSync(join(copy, file), "utf8"), "cached");
  writeFileSync(join(copy, file), "changed");
  assert.equal(readFileSync(join(cache, file), "utf8"), "cached");

  writeFileSync(join(cache, file), "truncated");
  assert.throws(() => stageCache(lock, cache, copy), /Cache integrity mismatch/);
  unlinkSync(join(cache, file));
  symlinkSync(join(copy, file), join(cache, file));
  assert.throws(() => stageCache(lock, cache, copy), /Invalid cache entry/);
  assert.throws(() => checkLock(fixture), /Missing installed dependencies/);
  const git = (...args) =>
    execFileSync("/usr/bin/git", args, {
      cwd: fixture,
      env: { HOME: fixture, PATH: "/usr/bin:/bin", GIT_CONFIG_NOSYSTEM: "1" },
    });
  git("init", "-q", "-b", "development");
  const app = join(fixture, "apps/portal");
  const path = join(app, "input.ts");
  mkdirSync(app, { recursive: true });
  writeFileSync(join(fixture, "pnpm-lock.yaml"), "lock");
  writeFileSync(path, "first", { mode: 0o755 });
  mkdirSync(join(fixture, "packages/contracts/src"), { recursive: true });
  writeFileSync(
    join(fixture, "packages/contracts/src/revision.ts"),
    'export const revision = "pilot-42";',
  );
  mkdirSync(join(fixture, "tests/prior"), { recursive: true });
  writeFileSync(join(fixture, "tests/prior/main.ts"), "", { mode: 0o755 });
  writeFileSync(join(fixture, ".gitignore"), "node_modules/\n");
  git("add", ".");
  const commit = () =>
    git(
      "-c",
      "user.name=Fixture",
      "-c",
      "user.email=fixture@example.invalid",
      "commit",
      "-qm",
      "sample",
      "--allow-empty",
    );
  commit();
  // Compare the digest to an independent ordinal list, mixing tracked and new paths.
  const capital = join(app, "Z.ts");
  writeFileSync(capital, "Z");
  const ordinal = createHash("sha256");
  for (const name of [
    ".gitignore",
    "apps/portal/Z.ts",
    "apps/portal/input.ts",
    "package-lock.json",
    "packages/contracts/src/revision.ts",
    "pnpm-lock.yaml",
    "tests/prior/main.ts",
  ]) {
    const file = join(fixture, name);
    ordinal
      .update(String(lstatSync(file).mode & 0o111 ? 0o755 : 0o644))
      .update(name)
      .update("\0")
      .update(createHash("sha256").update(readFileSync(file)).digest());
  }
  assert.equal(sourceState(fixture).metadata.inputs, ordinal.digest("hex"));
  unlinkSync(capital);
  const before = sourceState(fixture);
  assert.equal(before.metadata.contract, "pilot-42");
  const prior = process.env.GIT_DIR;
  try {
    process.env.GIT_DIR = join(fixture, "absent");
    assert.deepEqual(sourceState(fixture), before);
  } finally {
    if (prior === undefined) delete process.env.GIT_DIR;
    else process.env.GIT_DIR = prior;
  }
  git("config", "status.showUntrackedFiles", "no");
  const other = join(app, "other.ts");
  writeFileSync(other, "");
  assert.equal(sourceState(fixture).metadata.dirty, true);
  unlinkSync(other);
  const moved = join(fixture, "outside");
  renameSync(app, moved);
  symlinkSync(moved, app);
  assert.throws(() => sourceState(fixture), /Unexpected build input/);
  unlinkSync(app);
  renameSync(moved, app);
  const fresh = sourceState(fixture);
  assert.deepEqual(fresh.metadata, before.metadata);
  verifySource(fresh, fixture);
  writeFileSync(path, "transient");
  writeFileSync(path, "first");
  assert.throws(() => verifySource(fresh, fixture), /Build inputs changed/);
  for (const name of [
    "tsconfig.json",
    "apps/tsconfig.json",
    "apps/portal/entry.ts",
    "tests/prior/entry.ts",
  ]) {
    const transient = sourceState(fixture);
    const added = join(fixture, name);
    writeFileSync(added, "{}");
    unlinkSync(added);
    assert.throws(() => verifySource(transient, fixture), /Build inputs changed/);
  }
  for (const name of [".gitignore", ".gitattributes"]) {
    const file = join(fixture, name);
    const original = existsSync(file) && readFileSync(file);
    writeFileSync(file, "# changed");
    assert.notEqual(sourceState(fixture).metadata.inputs, before.metadata.inputs);
    if (original) writeFileSync(file, original);
    else unlinkSync(file);
  }
  const restored = sourceState(fixture);
  assert.equal(restored.metadata.inputs, before.metadata.inputs);
  commit();
  assert.throws(() => verifySource(restored, fixture), /Build inputs changed/);
  unlinkSync(path);
  const deleted = sourceState(fixture);
  assert.ok(deleted.metadata.dirty);
  assert.ok(before.paths.includes("apps/portal/input.ts"));
  assert.deepEqual(
    deleted.paths,
    before.paths.filter((file) => file !== "apps/portal/input.ts"),
  );
  assert.notEqual(deleted.metadata.inputs, before.metadata.inputs);
  const installed = join(fixture, "node_modules/.pnpm");
  mkdirSync(installed, { recursive: true });
  writeFileSync(join(installed, "lock.yaml"), "stale");
  assert.throws(() => checkLock(fixture), /Stale installed lock/);
  writeFileSync(join(installed, "lock.yaml"), "lock");
  checkLock(fixture);
  writeFileSync(
    join(fixture, "node_modules/.modules.yaml"),
    JSON.stringify({ storeDir: join(fixture, "wrong") }),
  );
  assert.throws(
    () => trustedStore(fixture, pnpm(process.env.npm_execpath), fixture),
    /Installed store differs/,
  );
  writeFileSync(join(installed, "tampered.js"), "throw Error()");
  const stage = join(fixture, "copy");
  sourceState(fixture, stage);
  assert.ok(!existsSync(join(stage, "node_modules")));
  assert.ok(lstatSync(join(stage, "tests/prior/main.ts")).mode & 0o100);
  assert.equal(readFileSync(join(stage, "pnpm-lock.yaml"), "utf8"), "lock");
  const previous = join(fixture, "previous");
  mkdirSync(previous);
  writeFileSync(join(previous, "prior"), "stable");
  promote(previous, app);
  assert.throws(() => promote(join(fixture, "absent"), app), { code: "ENOENT" });
  assert.equal(readFileSync(join(app, "dist/prior"), "utf8"), "stable");
  promote(join(stage, "tests/prior"), app);
  assert.ok(existsSync(join(app, "dist/main.ts")) && !existsSync(join(app, "dist/prior")));
  symlinkSync(join(fixture, "pnpm-lock.yaml"), path);
  assert.throws(() => sourceState(fixture), /Unexpected build input type/);
  const nested = join(app, "node_modules/react");
  mkdirSync(nested, { recursive: true });
  writeFileSync(join(nested, "index.js"), "");
  for (const file of [path, join(nested, "index.js"), `${app}/../../pnpm-lock.yaml`])
    assert.throws(() => checkBrowser(file, app), /outside browser scope/);
});
console.log("Workspace dependencies, input changes, deletions and browser scope verified");

const signals = [];
const writer = {
  pid: 1,
  kill: (signal) => signals.push(signal),
  stderr: { destroy() {} },
  unref() {},
};
const group = (_, signal) => {
  if (signal) signals.push(signal);
  return false;
};
assert.throws(() => writerGroup(1, 0));
await stopWriter({ pid: undefined }, Promise.resolve(), group);
await assert.rejects(stopWriter(writer, Promise.resolve([1]), group), /Unclean database stop/);
await assert.rejects(stopWriter(writer, new Promise(() => {}), group, 10), /Writer exit uncertain/);
assert.deepEqual(signals, ["SIGINT", "SIGINT", "SIGQUIT", "SIGKILL"]);

const stopped = Promise.withResolvers();
await assert.rejects(
  stopWriter(
    {
      ...writer,
      kill(signal) {
        if (signal === "SIGQUIT") stopped.resolve([0]);
      },
    },
    stopped.promise,
    group,
    10,
  ),
  /Unclean database stop/,
);

const remaining = [];
await assert.rejects(
  stopWriter(writer, Promise.resolve([0]), (_, signal) => {
    remaining.push(signal);
    return true;
  }),
  /Writer descendants/,
);
assert.deepEqual(remaining, [0, "SIGKILL"]);
await scratch("portal-archive-", async (cwd) => {
  const unpack = () =>
    execFileSync("/usr/bin/python3", [join(process.cwd(), "tools/unpack-source.py")], {
      cwd,
      stdio: "pipe",
    });
  symlinkSync("missing", join(cwd, "link"));
  execFileSync("/usr/bin/tar", ["-cf", "source.tar", "link"], { cwd });
  assert.throws(unpack, /Expected only relative/);
});
