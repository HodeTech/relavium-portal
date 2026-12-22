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
  region: "eu",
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

import { differences, receive, review } from "../apps/api/src/publication/review.ts";

const mixed = verifiedSource(row(13)),
  correction = verifiedSource(row(14));
assert(mixed && correction);
const accepted = review(receive(undefined, mixed.source, 1), { kind: "approve" }, "staff", 1, 1);
assert(accepted);
const corrected = receive(accepted, correction.source, 1);
assert.equal(corrected.status, "automatic");
for (const active of [accepted, corrected]) {
  assert.equal(review(active, { kind: "reject" }, "owner", 1, 2), undefined);
  assert.equal(review(active, { kind: "reject" }, "owner", 2, 2)?.status, "rejected");
}
const model = source.models[0];
assert(model);
for (const key of ["tools", "reasoning", "cache", "media", "stream"] as const) {
  const next = { ...model, name: model.name.toUpperCase(), [key]: !model[key] };
  assert.notEqual(differences(source, { ...source, models: [next] })[0]?.kind, "display");
}

import { reconciliation } from "../apps/worker/src/catalog.ts";

assert.equal(basis([rates[0] ?? prior, { ...changed, revision: 1 }], "eu", 500), undefined);
let tickAt = 0;
let reads = 0;
const periodic = reconciliation(
  () => tickAt,
  async () => {
    if (++reads === 1) return new Promise<Uint8Array>(() => {});
    tickAt++;
    return row(11);
  },
  async () => "ok",
  10,
);
assert.equal(await periodic(), "unavailable");
tickAt = 60000;
assert.equal(await periodic(), "ok");
tickAt = 120000;
assert.equal(await periodic(), "ok");

const reduced = verifiedSource(row(15)),
  retired = verifiedSource(row(16));
assert(reduced && retired);
const initial = review(receive(undefined, source, 1), { kind: "approve" }, "staff", 1, 1);
assert(initial);
assert.equal(
  receive(initial, mixed.source, 1).limits.find((m) => m.id === "luna")?.context,
  128000,
);
const strict = receive(corrected, reduced.source, 1);
assert.equal(strict.limits.find((m) => m.id === "luna")?.context, 64000);
const rejected = review(strict, { kind: "reject" }, "owner", 1, 3);
assert(rejected);
assert.equal(rejected.limits.find((m) => m.id === "luna")?.context, 64000);
const paused = review(rejected, { kind: "suspend", id: "luna" }, "owner", 1, 4);
assert(paused);
const withdrawn = receive(paused, retired.source, 1);
assert.deepEqual(withdrawn.withdrawn, ["flash"]);
assert.deepEqual(withdrawn.suspended, ["luna"]);

assert.equal(quote({ ...prior, region: "us" }, measured).region, "us");
const slow = reconciliation(
  () => tickAt,
  async () => row(11),
  async (_bytes, signal) => {
    if (tickAt < 180000)
      return new Promise<string>((_, reject) =>
        signal.addEventListener("abort", () => reject(new Error("cancelled"))),
      );
    return "recovered";
  },
  10,
);
assert.equal(await slow(), "unavailable");
tickAt += 60000;
assert.equal(await slow(), "recovered");
