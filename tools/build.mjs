import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { basename, resolve } from "node:path";
import { build } from "vite";

const name = basename(process.cwd());
if (!["prior", "admin", "portal", "worker", "api", "gateway"].includes(name))
  throw Error("Unknown application");
const web = ["portal", "admin", "prior"].includes(name);
const hash = (data) => createHash("sha256").update(data).digest("hex");
if (web) {
  await build({
    configFile: false,
    envDir: false,
    plugins: [
      {
        name: "browser-scope",
        moduleParsed({ id }) {
          if (
            id.includes("/packages/") &&
            !id.includes("/node_modules/") &&
            !id.startsWith(`${resolve("../../packages/ui")}/`) &&
            !id.startsWith(`${resolve("../../packages/contracts")}/`)
          )
            throw Error("Private dependency in browser build");
        },
      },
    ],
  });
} else {
  const host = process.platform === "darwin" ? "darwin-aarch64" : "linux-x64";
  const bun = resolve(`../../node_modules/@oven/bun-${host}/bin/bun`);
  rmSync("dist", { recursive: true, force: true });
  execFileSync(
    bun,
    [
      "--no-install",
      "--no-env-file",
      "build",
      "src/main.ts",
      "--target=bun",
      "--outfile=dist/main.js",
    ],
    { stdio: "inherit", env: { PATH: "/usr/bin:/bin", DO_NOT_TRACK: "1" } },
  );
}
const files = {};
for (const path of readdirSync("dist", { recursive: true, withFileTypes: true })) {
  if (!path.isFile()) continue;
  const file = resolve(path.parentPath, path.name);
  const bytes = readFileSync(file);
  if (web && (bytes.includes("PRIVATE_CANARY") || bytes.includes("staging-rehearsal")))
    throw Error("Server content in client");
  files[file.slice(resolve("dist").length + 1)] = hash(bytes);
}
writeFileSync(
  "dist/artifact.json",
  JSON.stringify(
    {
      name,
      contract: "pilot-1",
      dirty: Boolean(execFileSync("git", ["status", "--porcelain"], { encoding: "utf8" }).trim()),
      source: execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim(),
      lock: hash(readFileSync("../../pnpm-lock.yaml")),
      files,
    },
    null,
    2,
  ),
);
