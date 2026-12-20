import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { restore, verifyRecoveryGuards } from "./restore.mjs";

import { stopWriter } from "./writer.mjs";

const platform = `${process.platform}-${process.arch}`;
const binary = new Map([
  ["darwin-arm64", "darwin-aarch64"],
  ["linux-x64", "linux-x64"],
]).get(platform);
if (!binary) throw new Error("Unsupported test host");
const bun = resolve(`node_modules/@oven/bun-${binary}/bin/bun`);
const work = mkdtempSync(join(tmpdir(), "portal-"));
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
let interrupted = false;
let safeToRemove = true;
let cancel;
for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) {
  process.on(signal, () => {
    interrupted = true;
    process.exitCode = 1;
    cancel?.();
  });
}

async function run(program, args, options = {}, timeout = 60000) {
  if (interrupted) throw new Error("Interrupted before child startup");
  const child = spawn(program, args, { env, stdio: "inherit", detached: true, ...options });
  let force;
  function stopGroup(signal) {
    if (!child.pid) return;
    try {
      process.kill(-child.pid, signal);
    } catch (error) {
      if (error.code !== "ESRCH") throw error;
    }
  }
  cancel = () => {
    if (force) return;
    stopGroup("SIGTERM");
    force = setTimeout(() => stopGroup("SIGKILL"), 3000);
  };
  const deadline = setTimeout(cancel, timeout);
  try {
    const [code] = await once(child, "exit");
    if (force || interrupted || code !== 0) throw new Error("Isolated child stopped or failed");
  } finally {
    clearTimeout(deadline);
    if (force) {
      clearTimeout(force);
      stopGroup("SIGKILL");
    }
    cancel = undefined;
  }
}
function execute(file, ...args) {
  return run(bun, ["--no-env-file", "--no-install", file, ...args]);
}

async function database(test) {
  const bin = resolve(`node_modules/@embedded-postgres/${platform}/native/bin/`);
  const dir = `${work}/cluster`;

  await run(resolve(bin, "initdb"), [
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
    if (interrupted) throw new Error("Interrupted before recovery");
    verifyRecoveryGuards(work, env);
    const restored = restore(work, env);
    await withWriter(bin, restored, test, "restore");
  } else await withWriter(bin, dir, test);
}

async function withWriter(bin, dir, test, ...args) {
  if (interrupted) throw new Error("Interrupted before startup");
  const writer = spawn(resolve(bin, "postgres"), ["-D", dir, "-h", "", "-k", work], {
    env: { ...env, LC_ALL: "C" },
    stdio: ["ignore", "ignore", "pipe"],
  });
  safeToRemove = !writer.pid;
  const exit = once(writer, "exit");
  const ready = Promise.withResolvers();
  let line = "";
  writer.stderr.on("data", (chunk) => {
    line = (line + chunk).slice(-4096);
    if (line.includes("database system is ready to accept connections")) ready.resolve();
  });
  const timeout = setTimeout(
    () => ready.reject(new Error("Local database startup timed out")),
    15000,
  );
  try {
    await Promise.race([
      ready.promise,
      exit.then(() => {
        throw new Error("Local database stopped");
      }),
    ]);
    if (interrupted) throw new Error("Interrupted at startup");
    await execute(test, ...args);
  } finally {
    clearTimeout(timeout);
    await stopWriter(writer, exit);
    safeToRemove = true;
  }
}
try {
  assert.equal(process.versions.node, "22.23.1");
  await execute("tests/isolation.ts");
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
    return run(
      process.execPath,
      [file, ...args],
      {
        env: {
          ...env,
          PLAYWRIGHT_BROWSERS_PATH: browsers,
          ...(process.env.PORTAL_BROWSER === "chrome" ? { PORTAL_BROWSER: "chrome" } : {}),
        },
        stdio: "inherit",
      },
      30000,
    );
  }
  if (process.argv[2] === "stack") {
    await database("tests/stack.ts");
    if (interrupted) throw new Error("Interrupted during test");
    await browser("tools/web-probe.mjs");
  } else if (process.argv[2] === "storage") {
    await database("tests/storage.ts");
  } else if (process.argv[2] === "preview") {
    await run(process.execPath, ["tools/preview.mjs", ...process.argv.slice(3)]);
    await browser("tools/browser.mjs", "preview");
  } else if (process.argv[2] === "status") {
    await execute("tests/status-profile.ts");
    const { compare } = await import("./status-baseline.mjs");
    const paths = process.argv.slice(process.argv[3] === "--" ? 4 : 3);
    assert.ok(paths.length <= 1, "Expected at most one reader path");
    await compare(work, env, run, paths[0]);
  } else if (process.argv[2] === "test") {
    await execute("tests/contracts.ts");
    await execute("tests/ui.ts");
    await execute("tests/operations.ts");
    await execute("tests/status-profile.ts");
    await run(process.execPath, [resolve("tools/build.mjs")], {
      cwd: "tests/prior",
      env,
      stdio: "inherit",
    });
    await execute("tools/rollback.mjs");
    await browser("tools/browser.mjs");
  } else throw new Error("Unknown isolated check");
} finally {
  if (safeToRemove) rmSync(work, { recursive: true, force: true });
  else console.error("Retained isolated database for operator review", work);
}
