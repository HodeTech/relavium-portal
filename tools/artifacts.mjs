import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { lstatSync, readdirSync, readFileSync, realpathSync } from "node:fs";
import { relative, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { sourceState } from "./source.mjs";
export const expected = sourceState().metadata;
export function provenance(release, app) {
  assert.deepEqual(release, { ...expected, name: app, files: release.files });
}
export function validate(app, expectedName = app) {
  if (app === "current") {
    const target = realpathSync(resolve(process.env.HOME, "current"));
    assert.equal(
      target,
      realpathSync(expectedName === "prior" ? "tests/prior/dist" : "apps/portal/dist"),
    );
    return inspect(`${target}/`, expectedName);
  }
  return inspect(`apps/${app}/dist/`, expectedName);
}
// Validate the entire set before evaluating even the first module.
export async function loadServers(root = "apps") {
  const paths = ["api", "gateway", "worker"].map((name) => {
    const base = resolve(root, name, "dist");
    inspect(`${base}/`, name);
    return pathToFileURL(resolve(base, "main.js")).href;
  });
  return Promise.all(paths.map((url) => import(url)));
}

export function inspect(base, expectedName) {
  assert.ok(lstatSync(resolve(base)).isDirectory(), "Invalid release root");
  const preview = expectedName === "portal" || expectedName === "admin";
  const entries = readdirSync(base, { recursive: true, withFileTypes: true });
  assert.ok(
    entries.every((item) => item.isDirectory() || item.isFile()),
    "Unexpected link or special file",
  );
  if (preview) previewFiles(entries, base, expectedName);
  else if (expectedName === "prior") {
    const paths = entries.map((entry) => relative(base, resolve(entry.parentPath, entry.name)));
    assert.equal(paths.length, 4);
    for (const path of ["artifact.json", "index.html", "assets"]) assert.ok(paths.includes(path));
    assert.ok(paths.some((path) => /^assets\/index-[a-zA-Z0-9_-]+\.js$/.test(path)));
    assert.ok(lstatSync(`${base}index.html`).isFile());
  } else {
    assert.deepEqual(
      new Set(entries.map((item) => item.name)),
      new Set(["artifact.json", "main.js"]),
    );
    const server = lstatSync(`${base}main.js`);
    assert.ok(server.isFile() && server.size > 0);
  }
  assert.ok(lstatSync(`${base}artifact.json`).isFile());

  const release = JSON.parse(readFileSync(`${base}artifact.json`, "utf8"));
  provenance(release, expectedName);
  const actual = entries
    .filter((x) => x.isFile() && resolve(x.parentPath, x.name) !== resolve(base, "artifact.json"))
    .map((x) => `${x.parentPath.replace(/\/$/, "")}/${x.name}`);
  assert.deepEqual(new Set(actual), new Set(Object.keys(release.files).map((x) => base + x)));
  for (const [file, digest] of Object.entries(release.files)) {
    assert.equal(
      createHash("sha256")
        .update(readFileSync(base + file))
        .digest("hex"),
      digest,
    );
  }
  return release;
}
// The Helsinki static roots admit exactly one HTML document and its two hashed assets.
// No application service, Caddy configuration or build metadata may be included.
function previewFiles(entries, base, name) {
  const names = entries.map((item) =>
    `${item.parentPath.replace(/\/$/, "")}/${item.name}`.slice(base.length),
  );
  assert.equal(names.length, 5, "Expected the manifest, assets directory and three web files");
  for (const path of ["index.html", "artifact.json", "assets"]) assert.ok(names.includes(path));
  assert.ok(lstatSync(`${base}assets`).isDirectory());
  assert.ok(lstatSync(`${base}index.html`).isFile());
  const html = readFileSync(`${base}index.html`, "utf8");
  const references = {};
  for (const ext of ["js", "css"]) {
    const asset = names.find(
      (path) => /^assets\/index-[a-zA-Z0-9_-]+\.(css|js)$/.test(path) && path.endsWith(`.${ext}`),
    );
    assert.ok(asset, "Missing web asset");
    const stat = lstatSync(base + asset);
    assert.ok(stat.isFile() && stat.size > 0);
    references[ext] = asset;
  }
  // The private UI entry has a fixed shape. Reject extra markup and external references.
  const title = name === "portal" ? "Portal" : "Admin";
  const template = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="robots" content="noindex" />
    <title>Relavium · ${title}</title>
    <script type="module" crossorigin src="/${references.js}"></script>
    <link rel="stylesheet" crossorigin href="/${references.css}">
  </head>
  <body>
    <div id="root">
      <output id="loading">
        <span lang="en">Loading the preview… If it takes too long, reload this page.</span>
        <span lang="tr">Önizleme yükleniyor… Uzun sürerse sayfayı yenileyin.</span>
      </output>
      <noscript><p role="alert">Enable JavaScript and reload the page. <span lang="tr">JavaScript’i etkinleştirip sayfayı yenileyin.</span></p></noscript>
    </div>
  </body>
</html>
`;
  assert.equal(html, template, "Unexpected preview document");
}
