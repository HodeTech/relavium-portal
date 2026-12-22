import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { verifiedSource } from "../apps/api/src/publication/source.ts";
import { candidate } from "../packages/contracts/src/catalog.ts";
import { row, vectors } from "./fixtures/catalog.ts";

assert.equal(
  createHash("sha256").update(vectors).digest("hex"),
  "f4991883e4999e6cb693682d9168a999e7850eb1a9118a65ad8f950079852bee",
);
for (let i = 11; i <= 16; i++) {
  const actual = verifiedSource(row(i));
  assert.equal(actual?.source.revision, i);
  assert.equal(actual?.raw, new TextDecoder().decode(row(i)));
}
const first = verifiedSource(row(11));
assert(first);
for (const input of [
  `${first.raw} `,
  first.raw.replace("Haiku", "Haiko"),
  "{}",
  "{",
  " ".repeat(65537),
  first.raw.replace("relavium", "unrelated"),
]) {
  assert.equal(verifiedSource(new TextEncoder().encode(input)), undefined);
}
const { source } = first;
for (const patch of [
  { schema: "v2" },
  { provider: "relavium-other" },
  { revision: 1.1 },
  { models: [...source.models, ...source.models] },
  { route: "external" },
  { models: [{ ...source.models[0], output: 10_000_001 }] },
])
  assert.equal(candidate.safeParse({ ...source, ...patch }).success, false);
