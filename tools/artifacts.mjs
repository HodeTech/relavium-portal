import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { lstatSync, readdirSync, readFileSync } from "node:fs";
import { fingerprint } from "./source.mjs";
export const expected = {
  dirty: Boolean(execFileSync("git", ["status", "--porcelain"], { encoding: "utf8" }).trim()),
  contract: "pilot-1",
  inputs: fingerprint(),
  source: execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim(),
  lock: createHash("sha256").update(readFileSync("pnpm-lock.yaml")).digest("hex"),
};
export function provenance(release, app) {
  for (const [key, value] of Object.entries({ ...expected, name: app }))
    assert.equal(release[key], value);
}
export function validate(app, expectedName = app) {
  const base = app === "current" ? `${process.env.HOME}/current/` : `apps/${app}/dist/`;
  return inspect(base, expectedName);
}
export function inspect(base, expectedName) {
  const preview = expectedName === "portal" || expectedName === "admin";
  const entries = readdirSync(base, { recursive: true, withFileTypes: true });
  assert.ok(
    entries.every((item) => item.isDirectory() || item.isFile()),
    "Unexpected link or special file",
  );
  if (preview) previewFiles(entries, base, expectedName);
  assert.ok(lstatSync(`${base}artifact.json`).isFile());

  const release = JSON.parse(readFileSync(`${base}artifact.json`, "utf8"));
  provenance(release, expectedName);
  const actual = entries
    .filter((x) => x.isFile() && x.name !== "artifact.json")
    .map((x) => `${x.parentPath.replace(/\/$/, "")}/${x.name}`);
  assert.deepEqual(
    actual.sort(),
    Object.keys(release.files)
      .map((x) => base + x)
      .sort(),
  );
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
  assert.ok(
    html.includes(`<title>Relavium · ${name === "portal" ? "Portal" : "Admin"}</title>`),
    "Wrong preview origin",
  );
  for (const ext of ["js", "css"]) {
    const asset = names.find(
      (path) => /^assets\/index-[a-zA-Z0-9_-]+\.(css|js)$/.test(path) && path.endsWith(`.${ext}`),
    );
    assert.ok(asset && html.includes(`"/${asset}"`), "Missing referenced web asset");
    const stat = lstatSync(base + asset);
    assert.ok(stat.isFile() && stat.size > 0);
  }
}
