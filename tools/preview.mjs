import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { lstatSync, readFileSync } from "node:fs";
import { expected, validate } from "./artifacts.mjs";

assert.equal(
  expected.dirty,
  false,
  "A preview requires clean committed inputs. Rebuild from the reviewed revision.",
);
const options = process.argv.slice(2);
assert.ok(
  options.length === 0 || (options.length === 1 && options[0] === "--baseline"),
  "Unknown preview check",
);
const files = {};
for (const name of ["portal", "admin"]) {
  for (const dir of ["apps", `apps/${name}`, `apps/${name}/dist`])
    assert.ok(lstatSync(dir).isDirectory());
  const record = validate(name);
  for (const [path, digest] of Object.entries(record.files)) files[`${name}/${path}`] = digest;
}
if (options.length) {
  const record = readFileSync("tests/fixtures/preview-1143552.json", "utf8");
  assert.equal(
    createHash("sha256").update(record).digest("hex"),
    "6a331ea53495df3650958287247fc7ee370b45854b62b05effaddf1cac040681",
    "Historical preview record changed",
  );
  const baseline = JSON.parse(record);
  assert.equal(baseline.source, "1143552054da3b0e5b539e6826d892f816603524");
  assert.equal(baseline.contract, expected.contract);
  assert.deepEqual(files, baseline.files);
  console.log("Six files match the independently rebuilt preview", baseline.source);
}
for (const [path, digest] of Object.entries(files)) console.log(digest, path);
console.log("Local artifact consistency checked", expected.source);
