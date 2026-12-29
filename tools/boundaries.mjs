import { realpathSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, isAbsolute, relative, resolve } from "node:path";

const require = createRequire(import.meta.url);
const dom = require.resolve("react-dom/package.json");
const dependencies = [
  require.resolve("react/package.json"),
  dom,
  createRequire(dom).resolve("scheduler/package.json"),
  require.resolve("zod/package.json"),
].map((path) => dirname(realpathSync(path)));

export function checkBrowser(id, root) {
  if (!isAbsolute(id)) {
    if (id === "\0vite/modulepreload-polyfill.js" || id === "vite/modulepreload-polyfill.js")
      return;
    throw new Error(`Module outside browser scope ${id}`);
  }
  const path = realpathSync(id.split("?")[0]);
  const font = relative(resolve(root, "../../packages/ui/brand"), path);
  if (["dm-sans.woff2", "dm-sans-extended.woff2", "dm-sans-license.txt"].includes(font)) return;
  const allowed = [
    root,
    resolve(root, "../../packages/ui/src"),
    resolve(root, "../../packages/contracts/src"),
    ...dependencies,
  ];
  for (const dir of allowed) {
    const local = relative(dir, path);
    if (!local.startsWith("..") && !local.split("/").includes("node_modules")) return;
  }
  throw new Error("Module outside browser scope");
}
