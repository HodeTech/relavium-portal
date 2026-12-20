import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import { restore } from "./restore.mjs";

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
function execute(file, ...args) {
  run(bun, ["--no-env-file", "--no-install", file, ...args]);
}
let interrupted = false;
let safeToRemove = true;

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    interrupted = true;
    process.exitCode = 1;
  });
}
async function database(test) {
  const bin = resolve(`node_modules/@embedded-postgres/${platform}/native/bin/`);
  const dir = `${work}/cluster`;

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
  if (test === "tests/storage.ts") {
    await withWriter(bin, dir, test, "seed");
    const restored = restore(work, env);
    await withWriter(bin, restored, test, "restore");
  } else await withWriter(bin, dir, test);
}

async function withWriter(bin, dir, test, ...args) {
  if (interrupted) throw Error("Interrupted before startup");
  const writer = spawn(resolve(bin, "postgres"), ["-D", dir, "-h", "", "-k", work], {
    env: { ...env, LC_ALL: "C" },
    stdio: ["ignore", "ignore", "pipe"],
  });
  safeToRemove = false;
  const exit = once(writer, "exit");
  const ready = Promise.withResolvers();
  let line = "";
  writer.stderr.on("data", (chunk) => {
    line = (line + chunk).slice(-4096);
    if (line.includes("database system is ready to accept connections")) ready.resolve();
  });
  const timeout = setTimeout(() => ready.reject(Error("Local database startup timed out")), 15000);
  try {
    await Promise.race([
      ready.promise,
      exit.then(() => {
        throw Error("Local database stopped");
      }),
    ]);
    if (interrupted) throw Error("Interrupted at startup");
    execute(test, ...args);
  } finally {
    clearTimeout(timeout);
    writer.kill("SIGINT");
    const stop = setTimeout(() => writer.kill("SIGQUIT"), 10000);
    try {
      const [code] = await exit;
      safeToRemove = true;

      assert.equal(code, 0, "Unclean database stop");
    } finally {
      clearTimeout(stop);
    }
  }
}
try {
  assert.equal(process.versions.node, "22.23.1");
  execute("tests/isolation.ts");
  function browser(file, ...args) {
    const browsers =
      process.env.PLAYWRIGHT_BROWSERS_PATH ||
      resolve(
        process.env.HOME,
        process.platform === "darwin"
          ? "Library/Caches/ms-playwright"
          : resolve(
              process.env.XDG_CACHE_HOME || resolve(process.env.HOME, ".cache"),
              "ms-playwright",
            ),
      );
    execFileSync(process.execPath, [file, ...args], {
      env: { ...env, PLAYWRIGHT_BROWSERS_PATH: browsers },
      stdio: "inherit",
      timeout: 30000,
    });
  }
  if (process.argv[2] === "stack") {
    await database("tests/stack.ts");
    if (interrupted) throw Error("Interrupted during test");
    browser("tools/web-probe.mjs");
  } else if (process.argv[2] === "storage") {
    await database("tests/storage.ts");
  } else if (process.argv[2] === "preview") {
    run(process.execPath, ["tools/preview.mjs", ...process.argv.slice(3)]);
    browser("tools/browser.mjs", "preview");
  } else if (process.argv[2] === "status") {
    execute("tests/status-profile.ts");
    const { compare } = await import("./status-baseline.mjs");
    compare(work, env, process.argv[3]);
  } else if (process.argv[2] === "test") {
    execute("tests/contracts.ts");
    execute("tests/operations.ts");
    execute("tests/status-profile.ts");
    execFileSync(process.execPath, [resolve("tools/build.mjs")], {
      cwd: "tests/prior",
      env,
      stdio: "inherit",
    });
    execute("tools/rollback.mjs");
    browser("tools/browser.mjs");
  } else throw Error("Unknown isolated check");
} finally {
  if (safeToRemove) rmSync(work, { recursive: true, force: true });
}
