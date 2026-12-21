// Invoked only in a disposable workspace with a freshly installed dependency graph.
import { execFileSync } from "node:child_process";
import { basename, resolve } from "node:path";
import { build } from "vite";
import { checkBrowser } from "./boundaries.mjs";
import { bunBinary } from "./runtime.mjs";

const name = basename(process.cwd());
const web = ["portal", "admin", "prior"].includes(name);
const stage = resolve("dist");
if (web) {
  process.env.VITE_PRIVATE_CANARY = "PRIVATE_CANARY";
  await build({
    configFile: false,
    envDir: false,
    envPrefix: [],
    publicDir: false,
    css: { postcss: { plugins: [] } },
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
  const { HOME, TMPDIR } = process.env;
  if (!HOME || HOME !== TMPDIR) throw new Error("Missing private compiler directory");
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
    { stdio: "inherit", env: { HOME, TMPDIR, PATH: "/usr/bin:/bin", DO_NOT_TRACK: "1" } },
  );
}
