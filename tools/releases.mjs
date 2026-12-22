import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  copyFileSync,
  cpSync,
  lstatSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { userInfo } from "node:os";
import { basename, delimiter, dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { checkLock, pnpm, root, runtime, turboBinary } from "./runtime.mjs";
import { scratch } from "./scratch.mjs";
import { sourceState, verifySource } from "./source.mjs";

const apps = ["portal", "admin", "api", "gateway", "worker"];
const directory = (name) => (name === "prior" ? "tests/prior" : `apps/${name}`);

// Derive the store independently of the checkout and its installation metadata.
export function trustedStore(workspace, manager, privateDir) {
  const { PNPM_HOME, XDG_DATA_HOME } = process.env;
  const store = execFileSync(process.execPath, [manager, "store", "path", "--silent"], {
    cwd: privateDir,
    encoding: "utf8",
    env: {
      PATH: "/usr/bin:/bin",
      HOME: userInfo().homedir,
      PNPM_HOME,
      XDG_DATA_HOME,
      COREPACK_ENABLE_NETWORK: "0",
    },
  }).trim();
  const { storeDir } = JSON.parse(
    readFileSync(join(workspace, "node_modules/.modules.yaml"), "utf8"),
  );
  assert.ok(
    store.startsWith("/") && storeDir === store,
    "Installed store differs from the pinned pnpm store",
  );
  return store;
}

export async function release(target, direct = false) {
  if (target !== undefined && !apps.includes(target) && !(direct && target === "prior"))
    throw new Error("Expected a single known application");
  assert.equal(process.versions.node, runtime.node);
  if (direct) assert.equal(process.cwd(), resolve(root, directory(target)));
  const manager = pnpm(process.env.npm_execpath);
  checkLock(root);
  await scratch("portal-build-", async (home, run) => {
    const storeDir = trustedStore(root, manager, home);
    const cwd = join(home, "workspace");
    symlinkSync(manager, join(home, "pnpm"));
    const env = {
      HOME: home,
      TMPDIR: home,
      PATH: [home, dirname(process.execPath), "/usr/bin", "/bin"].join(delimiter),
      TURBO_TELEMETRY_DISABLED: "1",
      TURBO_NO_UPDATE_NOTIFIER: "1",
      DO_NOT_TRACK: "1",
      CI: "1",
      COREPACK_ENABLE_NETWORK: "0",
    };
    const snapshot = sourceState(root, cwd);
    checkLock(root);
    // Never import or execute the checkout's installed graph. A fresh offline graph
    // also excludes local extras, stale links and machine-specific build plugins.
    await run(
      process.execPath,
      [
        manager,
        "install",
        "--offline",
        "--frozen-lockfile",
        "--ignore-scripts",
        "--ignore-pnpmfile",
        "--verify-store-integrity",
        "--store-dir",
        dirname(storeDir),
        "--reporter=silent",
      ],
      { cwd, env },
    );
    checkLock(cwd);
    await run(process.execPath, ["tools/check-workspaces.mjs"], { cwd, env });
    // Package scripts enter the compiler in this private copy only.
    copyFileSync(join(cwd, "tools/compile.mjs"), join(cwd, "tools/build.mjs"));
    if (direct) {
      await run(process.execPath, [join(cwd, "tools/build.mjs")], {
        cwd: join(cwd, directory(target)),
        env,
      });
    } else {
      const filter = target ? `@portal/${target}` : "...@portal/contracts";
      await run(
        turboBinary(cwd),
        [
          "run",
          "build",
          `--filter=${filter}`,
          "--env-mode=strict",
          "--cache=local:",
          "--no-update-notifier",
        ],
        { cwd, env },
      );
    }
    const names = target ? [target] : apps;
    for (const name of names) manifest(join(cwd, directory(name), "dist"), name, snapshot.metadata);
    verifySource(snapshot);
    for (const name of names)
      promote(join(cwd, directory(name), "dist"), join(root, directory(name)));
  });
}

function manifest(stage, name, metadata) {
  const files = {};
  for (const path of readdirSync(stage, { recursive: true, withFileTypes: true })) {
    if (path.isDirectory()) continue;
    assert.ok(path.isFile(), "Invalid build output");
    const file = resolve(path.parentPath, path.name);
    const bytes = readFileSync(file);
    if (
      ["portal", "admin", "prior"].includes(name) &&
      (bytes.includes("PRIVATE_CANARY") ||
        bytes.includes("staging-rehearsal") ||
        bytes.includes("/private/v1/"))
    )
      throw new Error("Server content in client");
    files[relative(stage, file)] = createHash("sha256").update(bytes).digest("hex");
  }
  writeFileSync(
    resolve(stage, "artifact.json"),
    JSON.stringify({ name, ...metadata, files }, null, 2),
    { flag: "wx" },
  );
}

export function promote(source, app) {
  const destination = join(app, "dist");
  const prior = lstatSync(destination, { throwIfNoEntry: false });
  assert.ok(!prior || prior.isDirectory(), "Invalid build destination");
  const stage = mkdtempSync(join(app, ".portal-build-"));
  try {
    cpSync(source, stage, { recursive: true });
    if (!prior) renameSync(stage, destination);
    else {
      // Node cannot exchange nonempty directories. Keep dist selected on failure.
      execFileSync(
        "/usr/bin/python3",
        ["-I", "-S", join(root, "tools/exchange.py"), basename(stage)],
        {
          cwd: app,
          env: { PATH: "/usr/bin:/bin" },
          timeout: 10000,
        },
      );
    }
  } finally {
    rmSync(stage, { recursive: true, force: true });
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (process.argv.length > 3) throw new Error("Expected a single known application");
  await release(process.argv[2]);
}
