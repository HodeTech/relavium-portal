import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { basename, relative, resolve } from "node:path";
import { build } from "vite";
import { checkBrowser } from "./boundaries.mjs";
import { bunBinary, pnpm, runtime } from "./runtime.mjs";
import { sourceState, verifySource } from "./source.mjs";

const name = basename(process.cwd());
if (!["prior", "admin", "portal", "worker", "api", "gateway"].includes(name))
  throw new Error("Unknown application");
assert.equal(process.versions.node, runtime.node);
if (name !== "prior") pnpm(process.env.npm_execpath);
const web = ["portal", "admin", "prior"].includes(name);
const stage = mkdtempSync(resolve(".portal-build-"));
try {
  const snapshot = sourceState();
  if (web) {
    process.env.VITE_PRIVATE_CANARY = "PRIVATE_CANARY";
    await build({
      configFile: false,
      envDir: false,
      envPrefix: [],
      publicDir: false,
      build: { outDir: stage },
      plugins: [
        {
          name: "browser-scope",
          moduleParsed({ id }) {
            checkBrowser(id, process.cwd());
          },
        },
      ],
    });
  } else {
    execFileSync(
      bunBinary(),
      [
        "--no-install",
        "--no-env-file",
        "build",
        "src/main.ts",
        "--target=bun",
        `--outfile=${stage}/main.js`,
      ],
      { stdio: "inherit", env: { PATH: "/usr/bin:/bin", DO_NOT_TRACK: "1" } },
    );
  }
  const files = {};
  for (const path of readdirSync(stage, { recursive: true, withFileTypes: true })) {
    if (path.isDirectory()) continue;
    assert.ok(path.isFile(), "Invalid build output");
    const file = resolve(path.parentPath, path.name);
    const bytes = readFileSync(file);
    if (
      web &&
      (bytes.includes(process.env.VITE_PRIVATE_CANARY) || bytes.includes("staging-rehearsal"))
    )
      throw new Error("Server content in client");
    files[relative(stage, file)] = createHash("sha256").update(bytes).digest("hex");
  }
  writeFileSync(
    resolve(stage, "artifact.json"),
    JSON.stringify({ name, ...snapshot.metadata, files }, null, 2),
  );
  verifySource(snapshot);
  rmSync("dist", { recursive: true, force: true });
  renameSync(stage, "dist");
} finally {
  rmSync(stage, { recursive: true, force: true });
}
