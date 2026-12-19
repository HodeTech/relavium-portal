import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { resolve } from "node:path";

const platform = `${process.platform}-${process.arch}`;
const binary = new Map([
  ["darwin-arm64", "darwin-aarch64"],
  ["linux-x64", "linux-x64"],
]).get(platform);
if (!binary) throw Error("Unsupported test host");
const bun = resolve(`node_modules/@oven/bun-${binary}/bin/bun`);
const work = mkdtempSync("/tmp/portal-");
const env = {
  PORTAL_TEST: JSON.stringify({
    environment: "isolated",
    transport: "memory",
    hostname: "127.0.0.1",
    socket: work,
  }),
  HOME: work,
  TMPDIR: work,
  PATH: "/usr/bin:/bin",
  DO_NOT_TRACK: "1",
  TZ: "UTC",
};
function run(program, args) {
  execFileSync(program, args, { env, stdio: "inherit", timeout: 60000 });
}
function execute(file) {
  run(bun, ["--no-env-file", "--no-install", file]);
}
function database(test) {
  const bin = resolve(`node_modules/@embedded-postgres/${platform}/native/bin/`);
  const dir = `${work}/cluster`;
  const control = (...args) => run(resolve(bin, "pg_ctl"), ["-D", dir, "-w", "-t", "10", ...args]);
  run(resolve(bin, "initdb"), [
    "-D",
    dir,
    "--no-locale",
    "-E",
    "UTF8",
    "-U",
    "pilot",
    "--auth-local=trust",
    "--auth-host=reject",
  ]);
  control("-l", `${work}/postgres.log`, "-o", `-h '' -k ${work}`, "start");
  try {
    execute(test);
  } finally {
    control("-m", "fast", "stop");
  }
}
try {
  assert.equal(process.versions.node, "22.23.1");
  execute("tests/isolation.ts");
  if (process.argv[2] === "stack") {
    database("tests/stack.ts");
    const browsers =
      process.env.PLAYWRIGHT_BROWSERS_PATH ||
      resolve(
        process.env.HOME,
        process.platform === "darwin" ? "Library/Caches/ms-playwright" : ".cache/ms-playwright",
      );
    execFileSync(process.execPath, ["tools/web-probe.mjs"], {
      env: { ...env, PLAYWRIGHT_BROWSERS_PATH: browsers },
      stdio: "inherit",
      timeout: 30000,
    });
  } else throw Error("Unknown isolated check");
} finally {
  rmSync(work, { recursive: true, force: true });
}
