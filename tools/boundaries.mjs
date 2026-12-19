import assert from "node:assert/strict";
import { isAbsolute, resolve } from "node:path";

export function checkBrowser(id, root) {
  if (!isAbsolute(id)) return;
  const path = id.split("?")[0];
  const allowed = [
    root,
    resolve(root, "../../packages/ui/src"),
    resolve(root, "../../packages/contracts/src"),
  ];
  if (allowed.some((dir) => path.startsWith(`${dir}/`))) return;
  const dependency = path.split("/node_modules/").at(-1);
  if (path.includes("/node_modules/") && /^(react|react-dom|scheduler|zod)\//.test(dependency))
    return;
  throw Error("Module outside browser scope");
}

for (const app of ["portal", "admin"]) {
  const root = resolve("/fixture/apps", app);
  for (const path of [
    "apps/api/src/main.ts",
    "apps/gateway/src/main.ts",
    "packages/config/src/index.ts",
    "tools/test.js",
    "node_modules/postgres/src/index.js",
    app === "admin" ? "apps/portal/src/main.tsx" : "apps/admin/src/main.tsx",
  ]) {
    assert.throws(() => checkBrowser(`/fixture/${path}`, root));
  }
}
