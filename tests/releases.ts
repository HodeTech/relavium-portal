import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { bind, disposition, entries, families } from "../apps/api/src/publication/qualification.ts";
import { compare, publicHealth } from "../apps/api/src/publication/readback.ts";
import {
  accountView,
  live,
  publicView,
  publish,
  resolve,
} from "../apps/api/src/publication/release.ts";
import { receive, review } from "../apps/api/src/publication/review.ts";
import { accountInventory, inventory, plan } from "../packages/contracts/src/catalog.ts";
import { deployments, instant, selection } from "./fixtures/deployments.ts";
import { observe } from "./fixtures/observe.ts";
import { approve, rehearsalReleases } from "./fixtures/releases.ts";

function read(name: string, digest: string) {
  const raw = readFileSync(new URL(`./fixtures/${name}.ndjson`, import.meta.url), "utf8");
  assert.equal(createHash("sha256").update(raw).digest("hex"), digest);
  return raw
    .trimEnd()
    .split("\n")
    .map((line) => JSON.parse(line));
}
const cards = read(
  "public",
  "60d7a3c3e54ce8f7563c12d4aababb1ae486c02bd1c5bc6f5be75b7bb153fb97",
).map((r) => inventory.parse(r));
const choices = read(
  "account",
  "7278d0c48ff1aa2d413cdfbee4ff8f2fddea3e1b3483970215cd6f6e24146f7c",
).map((r) => accountInventory.parse(r));
const releases = rehearsalReleases();
const { larger, withdrawn, fixed, rollback } = releases;
for (const [i, s] of Object.values(releases).entries()) {
  const catalog = cards[i],
    cli = choices[i];
  assert(catalog && cli);
  const { release, version, offers } = catalog;
  const portal = accountView(s, "free", instant, instant);
  assert.deepEqual(publicView(s, instant), catalog);
  assert.deepEqual(portal, cli);
  const seen = {
    catalog,
    cli,
    portal,
    detail: offers,
    count: offers.length,
    search: offers.map((m) => m.id),
    families: [...new Set(offers.map((m) => m.family))].sort(),
    gateway: observe(s, instant, instant, i).gateway,
  };
  assert.deepEqual(compare(s, "free", instant, instant, seen), []);
  for (const k of Object.keys(seen))
    assert.deepEqual(compare(s, "free", instant, instant, { ...seen, [k]: null }), [k]);
  assert.deepEqual(publicHealth(s, instant, instant, seen), { reachable: true, current: true });
  assert.deepEqual(publicHealth(s, instant, instant + 300000, seen), {
    reachable: true,
    current: false,
  });
  assert.equal(publicHealth(s, instant, instant, {}).reachable, false);
  for (const p of plan.options) {
    const account = accountView(s, p, instant, instant);
    assert(account);
    assert.deepEqual(
      account.offers.filter((m) => m.pick).map((m) => m.id),
      p === "free" ? selection.free : selection.paid,
    );
    for (const model of account.offers) {
      const intent = {
        release,
        version,
        offer: model.id,
        plan: p,
        input: 1,
        output: 1,
        funding: model.access,
      };
      assert(resolve(s, instant, instant, intent, "eu"));
      for (const patch of [
        { version: version - 1 },
        { release: release - 1 },
        { input: model.context },
        { output: model.output + 1 },
        { funding: model.access === "included" ? ("extra" as const) : ("included" as const) },
      ])
        assert.equal(resolve(s, instant, instant, { ...intent, ...patch }, "eu"), undefined);
      assert.equal(resolve(s, instant, instant + 300000, intent, "eu"), undefined);
      assert.equal(resolve(s, instant, instant, intent, "unknown"), undefined);
    }
  }
}
assert.deepEqual(
  publicHealth(withdrawn, instant, instant, {
    catalog: cards[5],
    count: 5,
    detail: cards[5]?.offers,
    search: cards[5]?.offers.map((m) => m.id),
    families: ["claude", "gemini", "gpt"],
  }),
  { reachable: true, current: false },
);
assert.equal(rollback.active?.release, 5);
assert.equal(rollback.active?.restore, true);
assert(!live(rollback, instant).some((b) => b.model.id === "flash"));
const p = deployments();
const board = entries(p, larger.source, instant);
for (const family of families)
  assert(board.some((e) => e.family === family && e.at < e.retest && e.owner && e.reason));
const alternative = p.routes.find((r) => r.id === "cheaper"),
  restricted = p.routes.find((r) => r.id === "deepseek");
assert(alternative && restricted);
assert.equal(disposition(alternative, alternative.model, "eu", instant), "commercial");
for (const data of ["unknown", "regulated", "eu"] as const) {
  const model: typeof restricted.model = restricted.model;
  for (const primary of [true, false])
    assert.notEqual(disposition({ ...restricted, primary }, model, data, instant), "qualified");
  assert.equal(bind(p, [model], instant).length, 0);
}
const prepared = approve(withdrawn);
const stage = { kind: "stage", selection } as const;
for (const invalid of [
  { paid: ["luna", "luna", "terra"] },
  { free: ["opus", "terra", "haiku"] },
  { paid: ["flash", "luna", "opus"] },
  { included: ["haiku", "luna", "opus"] },
])
  assert.equal(
    publish(prepared, { ...stage, selection: { ...selection, ...invalid } }, 1, instant, instant),
    undefined,
  );
assert.equal(publish(prepared, stage, 1, instant, instant + 300000), undefined);
const staged = publish(prepared, stage, 1, instant, instant);
assert(staged);
const promote = { kind: "promote" } as const;
assert.equal(publish(staged, promote, 2, instant, instant), undefined);
assert.equal(
  publish({ ...staged, rules: { ...p, revision: 2 } }, promote, 1, instant, instant),
  undefined,
);
const paused = review(staged, { kind: "suspend", id: "haiku" }, "owner", 1, instant);
assert(paused);
assert.equal(publish(paused, promote, 1, instant, instant), undefined);
for (const field of [
  "noTraining",
  "dpa",
  "features",
  "commercial",
  "accounting",
  "quota",
  "pricing",
  "residency",
  "disclosure",
  "cacheMeasured",
] as const) {
  const rules = deployments();
  const r = rules.routes.find((r) => r.model.id === "haiku" && r.primary);
  assert(r);
  if (field === "quota") r.checks.quota = 0;
  else r.checks[field] = false;
  assert.equal(publish({ ...staged, rules }, promote, 1, instant, instant), undefined);
  const view = accountView({ ...fixed, rules }, "pro", instant, instant);
  assert(
    view && !view.offers.some((m) => m.id === "haiku") && view.offers.some((m) => m.id === "opus"),
  );
}
console.log(
  "Four private readers agree across eight snapshots, six plans, tighter limits and rollback",
);

const repeated = deployments();
const original = repeated.routes.find((r) => r.model.id === "haiku" && r.primary);
assert(original);
repeated.routes.push({ ...original, id: "second" });
assert(!live({ ...fixed, rules: repeated }, instant).some((b) => b.model.id === "haiku"));
for (const data of ["eu", "regulated"] as const)
  assert.equal(
    disposition(
      { ...original, host: "deepseek", data: ["eu", "regulated"] },
      original.model,
      data,
      instant,
    ),
    "excluded",
  );
const later = { ...larger.source, revision: 17 };
const held = receive(releases.reduced, later, 1);
assert.equal(held.status, "pending");
assert.equal(
  accountView(held, "free", instant, instant)?.offers.find((m) => m.id === "luna")?.context,
  64000,
);
assert.equal(
  resolve(
    held,
    instant,
    instant,
    {
      version: held.version,
      release: 3,
      plan: "free",
      funding: "included",
      offer: "luna",
      input: 100000,
      output: 1,
    },
    "eu",
  ),
  undefined,
);
const cut = receive(
  larger,
  { ...later, models: later.models.map((m) => (m.id === "haiku" ? { ...m, stream: false } : m)) },
  1,
);
assert(!accountView(cut, "free", instant, instant)?.offers.some((m) => m.id === "haiku"));
assert.equal(
  publish({ ...prepared, rules: { ...p, revision: 2 } }, stage, 1, instant, instant),
  undefined,
);
