import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import { parseSync } from "vite";
import { checkBrowser } from "./boundaries.mjs";
import { platformTools, pnpm } from "./runtime.mjs";
import { sourceState, verifySource } from "./source.mjs";
import { stopWriter } from "./writer.mjs";

function imports(base, path, source, dependencies) {
  const { module, errors } = parseSync(path, source);
  assert.equal(errors.length, 0);
  const requests = [...module.staticImports, ...module.staticExports]
    .map((x) => x.moduleRequest?.value)
    .filter(Boolean);
  for (const {
    moduleRequest: { start, end },
  } of module.dynamicImports) {
    const literal = source.slice(start, end);
    assert.match(literal, /^["'][^"']+["']$/);
    requests.push(literal.slice(1, -1));
  }
  for (const name of requests) {
    if (name.startsWith(".")) {
      assert.ok(
        !relative(base, resolve(dirname(path), name)).startsWith(".."),
        "Relative import crosses a workspace",
      );
    } else if (!name.startsWith("node:")) {
      const pkg = name
        .split("/")
        .slice(0, name.startsWith("@") ? 2 : 1)
        .join("/");
      assert.ok(Object.hasOwn(dependencies, pkg), `Undeclared dependency ${pkg} in ${path}`);
    }
  }
}
for (const parent of ["apps", "packages"]) {
  for (const name of readdirSync(parent)) {
    const base = resolve(parent, name);
    const { dependencies } = JSON.parse(readFileSync(join(base, "package.json"), "utf8"));
    for (const file of readdirSync(join(base, "src"), { recursive: true })) {
      if (!/\.tsx?$/.test(file)) continue;
      const path = join(base, "src", file);
      imports(base, path, readFileSync(path, "utf8"), dependencies);
    }
  }
}
assert.throws(
  () => imports("apps/api", "apps/api/src/test.ts", 'import "postgres"', {}),
  /Undeclared dependency/,
);
assert.throws(() => platformTools("darwin-x64"), /Unsupported build host/);
assert.throws(() => pnpm("pnpm"), /pinned pnpm/);

const fixture = mkdtempSync(join(tmpdir(), "portal-inputs-"));
try {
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
  for (const name of ["tsconfig.json", "apps/tsconfig.json"]) {
    const transient = sourceState(fixture);
    const added = join(fixture, name);
    writeFileSync(added, "{}");
    unlinkSync(added);
    assert.throws(() => verifySource(transient, fixture), /Build inputs changed/);
  }
  const restored = sourceState(fixture);
  assert.equal(restored.metadata.inputs, before.metadata.inputs);
  commit();
  assert.throws(() => verifySource(restored, fixture), /Build inputs changed/);
  unlinkSync(path);
  const deleted = sourceState(fixture);
  assert.ok(deleted.metadata.dirty);
  assert.notEqual(deleted.metadata.inputs, before.metadata.inputs);
  symlinkSync(join(fixture, "pnpm-lock.yaml"), path);
  assert.throws(() => sourceState(fixture), /Unexpected build input type/);
  const nested = join(app, "node_modules/react");
  mkdirSync(nested, { recursive: true });
  writeFileSync(join(nested, "index.js"), "");
  for (const file of [path, join(nested, "index.js"), app + "/../../pnpm-lock.yaml"])
    assert.throws(() => checkBrowser(file, app), /outside browser scope/);
} finally {
  rmSync(fixture, { recursive: true, force: true });
}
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
