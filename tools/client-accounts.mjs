// Run only from the CLI built in the private client-check.sh archive.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const { readManagedAccount } = await import(pathToFileURL(resolve("isolated/managed/account.js")));
const pins = [
  ["pilot-1", "2bda6627c9bf1aac7165767e38e0f95eb571409e6af5c677544128cbfac96d7e"],
  ["pilot-2", "efd3ebc12cefac97680e321de69b3d3131c13c8fa7e39396caff5cfa85594032"],
];
const unsupported = { kind: "refused", reason: "unsupported" };
const stale = { kind: "refused", reason: "stale" };

for (const [version, digest] of pins) {
  const data = readFileSync(new URL(`../docs/reference/${version}.json`, import.meta.url));
  assert.equal(createHash("sha256").update(data).digest("hex"), digest);
  const { examples } = JSON.parse(data);
  const scope = {
    version,
    owner: "owner-a",
    now: Date.parse("2026-12-19T14:00:00Z"),
    previous: null,
  };
  const accounts = examples.filter(({ body }) => body.kind === "account");
  const errors = examples.filter(({ body }) => body.kind === "error");
  assert.equal(accounts.length, version === "pilot-1" ? 7 : 8);
  assert.equal(errors.length, version === "pilot-1" ? 8 : 0);
  for (const example of [...accounts, ...errors]) {
    // Recover one original envelope, retaining the bundle's indentation inside it.
    const raw = JSON.stringify(example, null, 2).replaceAll("\n", "\n    ");
    const offset = data.indexOf(raw);
    assert.notEqual(offset, -1);
    const bytes = data.subarray(offset, offset + Buffer.byteLength(raw));
    const read = (overrides) => readManagedAccount(bytes, { ...scope, ...overrides });
    const { body } = example;
    if (body.kind === "error") {
      assert.deepEqual(read({ version: "pilot-2" }), { kind: "refused", reason: body.reason });
      continue;
    }
    const expected =
      body.short.state === "uncertain"
        ? {
            kind: "pending",
            snapshot: example,
            lookup:
              version === "pilot-1"
                ? null
                : { owner: "owner-a", operation: "op-a", attempt: "attempt-a" },
          }
        : { kind: "observed", snapshot: example };
    assert.deepEqual(read(), expected);
    assert.deepEqual(read({ previous: example }), expected);
    assert.deepEqual(read({ owner: "owner-b" }), { kind: "refused", reason: "denied" });
    assert.deepEqual(read({ now: Date.parse(example.expires) }), stale);
    assert.deepEqual(read({ version: version === "pilot-1" ? "pilot-2" : "pilot-1" }), unsupported);
  }
  console.log(`${version}: ${accounts.length} accounts and ${errors.length} refusals matched`);
}
