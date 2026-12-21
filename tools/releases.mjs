import assert from "node:assert/strict";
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
import { delimiter, dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { pnpm, root, runtime, turboBinary } from "./runtime.mjs";
import { scratch } from "./scratch.mjs";
import { sourceState, verifySource } from "./source.mjs";

const apps = ["portal", "admin", "api", "gateway", "worker"];
const directory = (name) => (name === "prior" ? "tests/prior" : `apps/${name}`);

export function checkLock(workspace) {
  const installed = readFileSync(join(workspace, "node_modules/.pnpm/lock.yaml"));
  assert.ok(
    installed.equals(readFileSync(join(workspace, "pnpm-lock.yaml"))),
    "Stale installed lock. Run pnpm install --offline --frozen-lockfile",
  );
}

export async function release(target, direct = false) {
  if (target !== undefined && !apps.includes(target) && !(direct && target === "prior"))
    throw new Error("Expected a single known application");
  assert.equal(process.versions.node, runtime.node);
  if (direct) assert.equal(process.cwd(), resolve(root, directory(target)));
  const manager = pnpm(process.env.npm_execpath);
  checkLock(root);
  // The pinned pnpm writes JSON here. Use only the existing trusted store location.
  const { storeDir } = JSON.parse(readFileSync(join(root, "node_modules/.modules.yaml"), "utf8"));
  await scratch("portal-build-", async (home, run) => {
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
      (bytes.includes("PRIVATE_CANARY") || bytes.includes("staging-rehearsal"))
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
  const previous = join(app, ".portal-build-previous");
  const exists = (path) => {
    const item = lstatSync(path, { throwIfNoEntry: false });
    assert.ok(!item || item.isDirectory(), "Invalid build destination");
    return !!item;
  };
  if (exists(previous)) {
    if (!exists(destination)) renameSync(previous, destination);
    else rmSync(previous, { recursive: true });
  }
  const stage = mkdtempSync(join(app, ".portal-build-"));
  try {
    cpSync(source, stage, { recursive: true });
    if (exists(destination)) renameSync(destination, previous);
    try {
      renameSync(stage, destination);
    } catch (error) {
      if (exists(previous)) renameSync(previous, destination);
      throw error;
    }
    rmSync(previous, { recursive: true, force: true });
  } finally {
    rmSync(stage, { recursive: true, force: true });
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (process.argv.length > 3) throw new Error("Expected a single known application");
  await release(process.argv[2]);
}
