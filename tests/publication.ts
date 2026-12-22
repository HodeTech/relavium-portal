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

import { basis, quote } from "../apps/api/src/publication/rates.ts";
import { syntheticRate } from "./fixtures/rates.ts";

const rates = [syntheticRate(1, 1, 500), syntheticRate(2, 500, 1000)];
const prior = basis(rates, "eu", 499);
const changed = basis(rates, "eu", 500);
assert(prior && changed);
const measured = {
  input: 127990,
  cacheRead: 6,
  cacheWrite: 4,
  reasoning: 3,
  tool: 1,
  media: 0,
  output: 2,
};
assert.deepEqual(quote(prior, measured), {
  revision: 1,
  provider: 128021,
  reference: 767971,
  allowance: 128021,
  deduction: 256042,
});
assert.equal(quote(changed, measured).provider, 256011);
assert.equal(quote(prior, { ...measured, input: 127991 }).provider, 511995);
assert.equal(basis(rates, "us", 500), undefined);
assert.equal(basis(rates, "eu", 1000), undefined);
assert.equal(basis([...rates, changed], "eu", 500), undefined);
assert.throws(() => quote(prior, { ...measured, price: 0 }));
assert.equal(quote(prior, measured).provider, 128021);
