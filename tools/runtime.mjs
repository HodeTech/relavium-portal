import assert from "node:assert/strict";
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { dirname, isAbsolute, resolve } from "node:path";
import { fileURLToPath } from "node:url";

// Node forwards this key even through an explicit child env. Keep the current
// process profile, but never pass the runner's path to isolated builds or tests.
if (process.env.PORTAL_REPORTS) delete process.env.NODE_V8_COVERAGE;

export const root = fileURLToPath(new URL("../", import.meta.url));
const manifest = (path) => JSON.parse(readFileSync(resolve(path, "package.json"), "utf8"));
const pins = manifest(root);
export function platformTools(host) {
  if (host === "darwin-arm64") return { bun: "darwin-aarch64", turbo: "darwin-arm64" };
  if (host === "linux-x64") return { bun: "linux-x64", turbo: "linux-64" };
  throw new Error("Unsupported build host");
}
const platform = `${process.platform}-${process.arch}`;
const target = platformTools(platform);
const bunName = `@oven/bun-${target.bun}`;
export const runtime = {
  platform,
  node: pins.engines.node,
  pnpm: pins.packageManager,
  bun: pins.optionalDependencies[bunName],
  turbo: pins.devDependencies.turbo,
};
export function pnpm(path) {
  assert.ok(path && isAbsolute(path), "Build with the pinned pnpm");
  const entry = realpathSync(path);
  const base = dirname(dirname(entry));
  const pkg = manifest(base);
  assert.equal(runtime.pnpm, `${pkg.name}@${pkg.version}`);
  assert.equal(entry, resolve(base, pkg.bin.pnpm));
  return entry;
}
function binary(parent, name, version, file) {
  const directory = realpathSync(resolve(parent, name));
  const pkg = manifest(directory);
  assert.equal(pkg.name, name);
  assert.equal(pkg.version, version);
  const path = resolve(directory, "bin", file);
  assert.equal(realpathSync(path), path);
  return path;
}
export function checkLock(workspace) {
  const message = "Run pnpm install --offline --frozen-lockfile";
  const lock = resolve(workspace, "node_modules/.pnpm/lock.yaml");
  assert.ok(existsSync(lock), `Missing installed dependencies. ${message}`);
  assert.ok(
    readFileSync(lock).equals(readFileSync(resolve(workspace, "pnpm-lock.yaml"))),
    `Stale installed lock. ${message}`,
  );
}
export function bunBinary() {
  return binary(resolve(root, "node_modules"), bunName, runtime.bun, "bun");
}
export function turboBinary(workspace = root) {
  const base = dirname(realpathSync(resolve(workspace, "node_modules/turbo")));
  return binary(base, `@turbo/${target.turbo}`, runtime.turbo, "turbo");
}
