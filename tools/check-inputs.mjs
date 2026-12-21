import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { checkBrowser } from "./boundaries.mjs";
import { imports } from "./check-workspaces.mjs";
import { checkLock, promote, release } from "./releases.mjs";
import { platformTools, pnpm } from "./runtime.mjs";
import { scratch } from "./scratch.mjs";
import { sourceState, verifySource } from "./source.mjs";
import { stageCache } from "./status-baseline.mjs";
import { stopWriter } from "./writer.mjs";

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
await assert.rejects(release("invalid"), /single known application/);
assert.throws(() => platformTools("darwin-x64"), /Unsupported build host/);
assert.throws(() => pnpm("pnpm"), /pinned pnpm/);

await scratch("portal-inputs-", async (fixture, run) => {
  await assert.rejects(run(join(fixture, "absent"), [], {}, 500), { code: "ENOENT" });
  const cache = join(fixture, "cache");
  const copy = join(fixture, "npm");
  const lock = join(fixture, "package-lock.json");
  const file = join("_cacache/content-v2/sha512/00/00", "0".repeat(124));
  const integrity = `sha512-${Buffer.alloc(64).toString("base64")}`;
  mkdirSync(join(cache, file, ".."), { recursive: true });
  writeFileSync(join(cache, file), "cached");
  writeFileSync(lock, JSON.stringify({ packages: { one: { integrity } } }));
  stageCache(lock, cache, copy);
  assert.equal(readFileSync(join(copy, file), "utf8"), "cached");
  writeFileSync(join(copy, file), "changed");
  assert.equal(readFileSync(join(cache, file), "utf8"), "cached");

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
  writeFileSync(path, "first");
  mkdirSync(join(fixture, "tests/prior"), { recursive: true });
  writeFileSync(join(fixture, "tests/prior/main.ts"), "");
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
  const before = sourceState(fixture);
  verifySource(before, fixture);
  writeFileSync(path, "transient");
  writeFileSync(path, "first");
  assert.throws(() => verifySource(before, fixture), /Build inputs changed/);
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
  assert.notEqual(deleted.metadata.inputs, before.metadata.inputs);
  const installed = join(fixture, "node_modules/.pnpm");
  mkdirSync(installed, { recursive: true });
  writeFileSync(join(installed, "lock.yaml"), "stale");
  assert.throws(() => checkLock(fixture), /Stale installed lock/);
  writeFileSync(join(installed, "lock.yaml"), "lock");
  checkLock(fixture);
  writeFileSync(join(installed, "tampered.js"), "throw Error()");
  const stage = join(fixture, "copy");
  sourceState(fixture, stage);
  assert.ok(!existsSync(join(stage, "node_modules")));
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
await stopWriter({ pid: undefined }, Promise.resolve());
await assert.rejects(stopWriter(writer, Promise.resolve([1])), /Unclean database stop/);
await assert.rejects(stopWriter(writer, new Promise(() => {}), 10), /Writer exit uncertain/);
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
    10,
  ),
  /Unclean database stop/,
);
