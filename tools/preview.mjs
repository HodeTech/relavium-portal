import assert from "node:assert/strict";
import { lstatSync } from "node:fs";
import { expected, validate } from "./artifacts.mjs";

assert.equal(
  expected.dirty,
  false,
  "A preview requires clean committed inputs. Rebuild from the reviewed revision.",
);
for (const name of ["portal", "admin"]) {
  for (const dir of ["apps", `apps/${name}`, `apps/${name}/dist`])
    assert.ok(lstatSync(dir).isDirectory());
  const record = validate(name);
  // Only these relative paths are suitable for inspection and packaging.
  for (const [path, digest] of Object.entries(record.files)) console.log(digest, `${name}/${path}`);
}
console.log("Local preview checks passed", expected.source);
