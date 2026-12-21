import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { isBuiltin } from "node:module";
import { basename, dirname, join, relative, resolve } from "node:path";
import { parseSync } from "vite";

export function imports(base, path, source, dependencies) {
  // Pilot entries are static TS modules. Keep the spellings admitted here
  // aligned with the single-script preview template and local stylesheet.
  if (path.endsWith(".css")) {
    assert.doesNotMatch(source, /@import|url\s*\(/i, "Unexpected CSS dependency");
    return;
  }
  if (path.endsWith(".html")) {
    const references = source.match(/<(?:script|link)\b[^>]*>|\b(?:href|src)\s*=/gi);
    assert.deepEqual(references, ['<script type="module" src="/src/main.tsx">']);
    return;
  }
  assert.match(path, /\.tsx?$/, "Unexpected workspace source");
  const { module, errors, program } = parseSync(path, source);
  assert.equal(errors.length, 0);
  function checkEsm(node) {
    if (!node || typeof node !== "object") return;
    if (node.type === "Identifier")
      assert.ok(!["require", "createRequire"].includes(node.name), "Use ESM imports");
    for (const child of Object.values(node)) checkEsm(child);
  }
  checkEsm(program);
  const requests = [...module.staticImports, ...module.staticExports]
    .map((x) => x.moduleRequest?.value)
    .filter(Boolean);
  for (const {
    moduleRequest: { start, end },
  } of module.dynamicImports) {
    const literal = source.slice(start, end);
    assert.match(literal, /^["'][^"']+["']$/);
    requests.push(literal.slice(1, -1));
  }
  const browser = ["ui", "portal", "admin", "contracts", "prior"].includes(basename(base));
  for (const name of requests) {
    if (browser)
      assert.ok(!isBuiltin(name) && !name.startsWith("node:"), "Node dependency in browser");
    assert.doesNotMatch(
      name,
      /\.json(?:$|[?#])|(?:^|\/)node_modules(?:\/|$)/,
      "Unexpected dependency path",
    );
    if (name.startsWith(".")) {
      assert.ok(
        !relative(base, resolve(dirname(path), name)).startsWith(".."),
        "Relative import crosses a workspace",
      );
    } else if (!name.startsWith("node:")) {
      const pkg = name
        .split("/")
        .slice(0, name.startsWith("@") ? 2 : 1)
        .join("/");
      assert.ok(Object.hasOwn(dependencies, pkg), `Undeclared dependency ${pkg} in ${path}`);
    }
  }
}
function workspaces(parent) {
  return readdirSync(parent, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name);
}
const apps = workspaces("apps").map(
  (name) => JSON.parse(readFileSync(join("apps", name, "package.json"), "utf8")).name,
);
for (const parent of ["apps", "packages"]) {
  for (const name of workspaces(parent)) {
    const base = resolve(parent, name);
    const { dependencies } = JSON.parse(readFileSync(join(base, "package.json"), "utf8"));
    if (parent === "packages") {
      for (const app of apps)
        assert.ok(!Object.hasOwn(dependencies, app), "A package cannot depend on an app");
    }
    if (parent === "apps" && ["portal", "admin"].includes(name)) {
      const entry = join(base, "index.html");
      imports(base, entry, readFileSync(entry, "utf8"), dependencies);
    }
    for (const file of readdirSync(join(base, "src"), { recursive: true, withFileTypes: true })) {
      if (file.isDirectory() || (file.isFile() && file.name === ".DS_Store")) continue;
      const path = join(file.parentPath, file.name);
      imports(base, path, readFileSync(path, "utf8"), dependencies);
    }
  }
}
