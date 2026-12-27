import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { copyFileSync, cpSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { restore, verifyRecoveryGuards } from "./restore.mjs";
import { bunBinary, checkLock, root, runtime } from "./runtime.mjs";
import { children } from "./scratch.mjs";
import { stopWriter, writerGroup } from "./writer.mjs";

assert.equal(process.versions.node, runtime.node);
const { platform } = runtime;
checkLock(root);
const bun = bunBinary();
// Optional paired tests use the same private socket and shutdown checks as the Portal suite.
export async function isolatedDatabase(test) {
  return isolated(test);
}
async function isolated(paired) {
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
  let safeToRemove = true;
  let recoveryPending = false;
  const { run, interrupted, dispose } = children(env);
  const reports = process.env.PORTAL_REPORTS;
  function execute(file, ...args) {
    // Includes intentional lock waits for each migration and the complete
    // commerce, operations and outbox suites. Individual timeouts stay bounded.
    const databaseCase = file === "tests/accounts.ts" || file === "tests/ledger.ts";
    const scale = file === "tests/ledger.ts" && args.includes("--portfolio");
    const budget = databaseCase ? 120000 : 60000;
    const limit = scale ? 300000 : budget;
    if (reports && file.startsWith("tests/") && file !== "tests/isolation.ts") {
      const dir = mkdtempSync(join(reports, "bun-"));
      return run(
        bun,
        [
          "--no-env-file",
          "--no-install",
          "test",
          "--coverage",
          "--coverage-reporter=lcov",
          "--coverage-dir",
          dir,
          "./tools/coverage.test.mjs",
        ],
        {
          env: { ...env, PORTAL_SUITE: JSON.stringify({ file, args, limit }) },
        },
        limit,
      );
    }
    return run(bun, ["--no-env-file", "--no-install", file, ...args], {}, limit);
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
    if (test === "tests/ledger.ts" || test === "tests/storage.ts" || test === "tests/accounts.ts") {
      await withWriter(bin, dir, test, "seed");
      if (interrupted()) throw new Error("Interrupted before recovery");
      verifyRecoveryGuards(work, env);
      recoveryPending = true;
      const restored = restore(work, env);
      await withWriter(bin, restored, test, "restore");
    } else await withWriter(bin, dir, test);
  }

  async function runSuite(test, args) {
    if (args[0] === "restore") await execute("tools/fence.mjs", test);
    if (typeof test === "function") await test(work, run);
    else
      await execute(
        test,
        ...args,
        ...(test === "tests/ledger.ts" ? process.argv.slice(3).filter((x) => x !== "--") : []),
      );
    if (args[0] === "restore" && test !== "tests/accounts.ts") recoveryPending = false;
    if (test === "tests/accounts.ts" && args[0] === "restore") {
      await execute("tools/account-service.mjs");
      recoveryPending = false;
      await browser("tools/accounts.mjs");
      if (reports) collectReports("browser");
    }
  }
  async function withWriter(bin, dir, test, ...args) {
    if (interrupted()) throw new Error("Interrupted before startup");
    const writer = spawn(resolve(bin, "postgres"), ["-D", dir, "-h", "", "-k", work], {
      env: { ...env, LC_ALL: "C" },
      detached: true,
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
    let failure;
    try {
      await Promise.race([
        ready.promise,
        exit.then(() => {
          throw new Error("Local database stopped");
        }),
      ]);
      if (interrupted()) throw new Error("Interrupted at startup");
      await runSuite(test, args);
    } catch (error) {
      failure = error;
    } finally {
      clearTimeout(timeout);
    }
    try {
      await stopWriter(writer, exit, writerGroup);
      safeToRemove = true;
    } catch (error) {
      console.error("Check postgres group", writer.pid, "for cluster", dir);
      if (failure) throw new AggregateError([failure, error], "Database check and shutdown failed");
      throw error;
    }
    if (failure) throw failure;
  }
  function collectReports(...names) {
    cpSync(join(work, "node"), join(reports, "node"), {
      recursive: true,
      force: false,
      errorOnExist: true,
    });
    for (const name of names) {
      const dir = join(reports, name);
      mkdirSync(dir);
      copyFileSync(join(work, `${name}.lcov`), join(dir, "lcov.info"));
    }
  }
  function browser(file, ...args) {
    // Six checkout journeys, staff and four customer journeys share one restored writer.
    // Allow for hosted Chrome with coverage. Each Playwright action keeps its own deadline.
    const accounts = file === "tools/accounts.mjs";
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
      accounts
        ? ["--experimental-transform-types", file, ...(reports ? ["--measure"] : [])]
        : [file, ...args],
      {
        env: {
          ...env,
          PLAYWRIGHT_BROWSERS_PATH: browsers,
          ...(reports && file !== "tools/web-probe.mjs"
            ? { NODE_V8_COVERAGE: join(work, "node") }
            : {}),
          ...(process.env.PORTAL_BROWSER === "chrome" ? { PORTAL_BROWSER: "chrome" } : {}),
        },
        stdio: "inherit",
      },
      accounts ? 480000 : 30000,
    );
  }
  async function testArtifacts() {
    await execute("tests/contracts.ts");
    await execute("tests/publication.ts");
    await execute("tests/schedule.ts");
    await execute("tests/releases.ts");
    await execute("tests/ui.ts");
    await execute("tests/operations.ts");
    await execute("tests/status-profile.ts");
    await run(process.execPath, [resolve("tools/build.mjs")], {
      cwd: "tests/prior",
      env: {
        ...env,
        npm_execpath: process.env.npm_execpath,
        PNPM_HOME: process.env.PNPM_HOME,
        XDG_DATA_HOME: process.env.XDG_DATA_HOME,
      },
      stdio: "inherit",
    });
    await execute("tools/rollback.mjs");
    await browser("tools/browser.mjs", ...(reports ? ["measure"] : []));
    if (reports) {
      await browser("tools/customer-preview.mjs", "--check", "--measure");
      collectReports("portal", "admin", "review");
    }
  }
  async function suite() {
    if (process.argv[2] === "stack") {
      await database("tests/stack.ts");
      if (interrupted()) throw new Error("Interrupted during test");
      await browser("tools/web-probe.mjs");
    } else if (process.argv[2] === "accounts") {
      await database("tests/accounts.ts");
    } else if (process.argv[2] === "ledger") {
      await database("tests/ledger.ts");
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
      await testArtifacts();
    } else throw new Error("Unknown isolated check");
  }

  try {
    await execute("tests/isolation.ts");
    if (paired) await database(paired);
    else await suite();
  } finally {
    dispose();
    if (safeToRemove && !recoveryPending) rmSync(work, { recursive: true, force: true });
    else console.error("Retained isolated database for operator review", work);
  }
}
if (import.meta.main) await isolated();
