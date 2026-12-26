import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { bind, disposition, entries, families } from "../apps/api/src/publication/qualification.ts";
import { compare, expected, publicHealth } from "../apps/api/src/publication/readback.ts";
import {
  accountView,
  correct,
  live,
  publicView,
  publish,
  replaceRules,
  resolve,
  summary,
} from "../apps/api/src/publication/release.ts";
import { receive, review } from "../apps/api/src/publication/review.ts";
import {
  accountInventory,
  card,
  selection as choicesContract,
  inventory,
  plan,
} from "../packages/contracts/src/catalog.ts";
import { deployments, instant, selection } from "./fixtures/deployments.ts";
import { observe } from "./fixtures/observe.ts";
import { promote as activate, approve, rehearsalReleases } from "./fixtures/releases.ts";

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
  "a4225f7d3d578c0e9358bd696c25c3dd52fb349b361aa9253644a46f891ef8ae",
).map((r) => inventory.parse(r));
const choices = read(
  "account",
  "1881fbfe3ca375a679d33c95b93a83bd65461f1650752221904413f8cacc8418",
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
    families: [...new Set(offers.map((m) => m.family))].sort((a, b) => a.localeCompare(b, "en")),
    paid: observe(s, instant, instant, i).paid,
    gateway: observe(s, instant, instant, i).gateway,
  };
  assert.deepEqual(compare(s, "free", instant, instant, seen), []);
  assert.deepEqual(compare(s, "free", 0, instant, seen), ["stale"]);
  const unexpected = { ...seen, other: true };
  assert.deepEqual(compare(s, "free", instant, instant, unexpected), ["unexpected"]);
  assert.deepEqual(publicHealth(s, instant, instant, { ...seen, families: [] }), {
    reachable: true,
    current: false,
  });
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
        { plan: "invalid" },
        { input: Number.NaN },
        { output: -1 },
        { funding: "other" },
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
  "metered",
  "pilot",
  "retention",
  "subprocessors",
  "approved",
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
  const expected = field === "cacheMeasured" ? "cache" : field;
  assert.equal(
    disposition(r, r.model, "eu", instant),
    field === "noTraining" ? "training" : expected,
  );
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
const overlapping = live({ ...fixed, rules: repeated }, instant);
assert(overlapping.length > 0 && !overlapping.some((b) => b.model.id === "haiku"));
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
const visible = accountView(cut, "free", instant, instant);
assert(visible && visible.offers.length > 0 && !visible.offers.some((m) => m.id === "haiku"));
assert.equal(
  publish({ ...prepared, rules: { ...p, revision: 2 } }, stage, 1, instant, instant),
  undefined,
);

// Restoring a right in policy alone cannot reactivate the prior route.
const trimmed = deployments();
trimmed.revision = 2;
trimmed.routes = trimmed.routes.filter((r) => r.model.id !== "flash");
const removed = replaceRules(larger, trimmed, instant);
const restoredRights = replaceRules(removed, { ...deployments(), revision: 3 }, instant);
assert(!live(restoredRights, instant).some((b) => b.model.id === "flash"));
assert(live(restoredRights, instant).some((b) => b.model.id === "haiku"));
assert.equal(publish(restoredRights, stage, 1, instant, instant), undefined);
const reapproved = approve(restoredRights);
const afterReview = publish(reapproved, stage, 1, instant, instant);
assert(afterReview);
const reopened = publish(afterReview, promote, 1, instant, instant);
assert(reopened && live(reopened, instant).some((b) => b.model.id === "flash"));
const expiring = deployments();
expiring.retest = instant + 100;
const nearing = approve({ ...prepared, rules: { ...expiring, revision: 7 } });
const waiting = publish(nearing, stage, 1, instant, instant);
assert(waiting);
const issued = publish(waiting, promote, 1, instant, instant);
assert(issued);
assert.equal(publicView(issued, instant)?.validUntil, instant + 100);
assert.equal(accountView(issued, "free", instant, instant)?.validUntil, instant + 100);
assert.equal(live(issued, instant + 100).length, 0);
assert(!summary(issued, 1, instant, instant + 100)?.entries.some((e) => e.reason === "qualified"));
assert.equal(publish(waiting, promote, 1, instant, instant + 100), undefined);

// A display diff after a rejected reduction must not restore the original context.
const capped = activate(approve(held));
assert.equal(publicView(capped, instant)?.offers.find((m) => m.id === "luna")?.context, 64000);
assert.equal(
  accountView(capped, "pro", instant, instant)?.offers.find((m) => m.id === "luna")?.context,
  64000,
);
const intent = {
  offer: "luna",
  input: 63999,
  output: 1,
  funding: "included",
  plan: "free",
  release: capped.active?.release,
  version: capped.version,
};
assert(resolve(capped, instant, instant, intent, "eu"));
assert.equal(resolve(capped, instant, instant, { ...intent, input: 64000 }, "eu"), undefined);
const pausedActive = review(larger, { kind: "suspend", id: "haiku" }, "owner", 1, instant);
assert(pausedActive);
const renamed = receive(pausedActive, releases.corrected.source, 1);
const deferred = correct(pausedActive, renamed, 1, instant, false);
assert.equal(deferred.deferred, larger.active?.source);
assert.equal(publish(deferred, stage, 1, instant, instant), undefined);
const repeatedName = receive(deferred, later, 1);
const heldAgain = correct(deferred, repeatedName, 1, instant, false);
assert.equal(heldAgain.active?.release, 2);
assert.equal(heldAgain.deferred, 13);
for (const kind of ["approve", "reject"] as const) {
  const updated = review(heldAgain, { kind }, "owner", 2, instant);
  assert(updated && !updated.deferred);
}
const updated = correct(heldAgain, { ...heldAgain, version: heldAgain.version + 1 }, 1, instant);
assert.equal(updated.active?.source, 17);
assert.equal(updated.deferred, undefined);
assert.deepEqual(updated.suspended, ["haiku"]);
for (const s of [pausedActive, updated]) {
  assert.equal(publicView(s, instant)?.offers.length, 5);
  const view = accountView(s, "free", instant, instant);
  assert(view?.offers.length === 5 && !view.offers.some((m) => m.id === "haiku"));
  assert.equal(
    resolve(
      s,
      instant,
      instant,
      { ...intent, version: s.version, release: s.active?.release, offer: "haiku" },
      "eu",
    ),
    undefined,
  );
}
const resumed = review(updated, { kind: "resume", id: "haiku" }, "owner", 1, instant);
assert(resumed && publicView(resumed, instant)?.offers.length === 6);
assert.equal(live(resumed, instant).length, 6);

// Rollback must actually change the picks, without restoring the retired offer.
const changedPicks = { ...selection, free: [...selection.free].reverse() };
const alternativeStage = publish(
  prepared,
  { kind: "stage", selection: changedPicks },
  1,
  instant,
  instant,
);
assert(alternativeStage);
assert.deepEqual(alternativeStage.active?.selection, selection);
const changed = publish(alternativeStage, promote, 1, instant, instant);
assert(changed);
assert.deepEqual(changed.active?.selection, changedPicks);
const display = structuredClone(changed.source);
display.revision++;
const firstVisible = display.models.find((m) => !m.withdrawn);
assert(firstVisible);
firstVisible.name = firstVisible.name.toUpperCase();
const renamedRelease = correct(changed, receive(changed, display, 1), 1, instant);
assert.equal(renamedRelease.active?.release, 5);
assert.deepEqual(renamedRelease.active?.selection, changedPicks);
assert.deepEqual(activate(renamedRelease, true).active?.selection, selection);
const recovered = activate(changed, true);
assert.deepEqual(recovered.active?.selection, selection);
assert.equal(recovered.active?.release, 5);
assert.equal(live(recovered, instant).length, 5);
assert(!live(recovered, instant).some((b) => b.model.id === "flash"));
const priceChange = deployments();
const price = priceChange.routes.find((r) => r.id === original.id)?.rates[0];
assert(price);
price.revision++;
assert.equal(publish({ ...staged, rules: priceChange }, promote, 1, instant, instant), undefined);
assert.equal(accountView(issued, "free", instant, instant + 100)?.fresh, false);
assert.equal(publicView(issued, instant + 100)?.validUntil, instant + 100);
const expired = expected(issued, "free", instant, instant + 100);
assert(expired);
assert.deepEqual(compare(issued, "free", instant, instant + 100, expired), ["stale"]);
assert.deepEqual(publicHealth(issued, instant, instant + 100, expired), {
  reachable: true,
  current: false,
});
assert(!card.safeParse({ ...cards[0]?.offers[0], context: 1, output: 2 }).success);
assert(
  !choicesContract.safeParse({ ...selection, included: [...selection.included, "luna"] }).success,
);
assert(!choicesContract.safeParse({ ...selection, free: ["opus", "haiku", "luna"] }).success);
const qualified = board.find((e) => e.deployment === original.id);
assert(qualified?.reason === "qualified" && qualified.developer !== qualified.host);
assert.deepEqual(qualified.evidence, {
  primary: true,
  region: "eu",
  economical: true,
  proof: "synthetic",
  rate: 1,
});
const standby = { ...original, primary: false };
assert.equal(disposition(standby, standby.model, "eu", instant), "alternate");
assert.deepEqual(bind({ ...p, routes: [standby] }, [standby.model], instant), []);
assert.equal(disposition(restricted, restricted.model, "general", instant), "qualified");
for (const data of ["eu", "regulated"] as const) {
  assert.equal(disposition(restricted, restricted.model, data, instant), "excluded");
  assert.equal(
    disposition(
      { ...restricted, host: "deepseek-eu", model: original.model },
      original.model,
      data,
      instant,
    ),
    "excluded",
  );
}

// A later rate cannot mutate the in-flight receipt, even on a repeated finish.
import { streams } from "../apps/gateway/src/catalog.ts";

const calls = streams<{ revision: number }>();
const access = {
  device: "fixture",
  scope: "private",
  tenant: "personal",
  payer: "owner",
  extra: true,
  plan: "free",
} as const;
const operation = crypto.randomUUID(),
  attempt = crypto.randomUUID();
const bound = { revision: 7 };
assert(
  calls.start(access, { ...intent, operation, attempt }, () => ({
    rate: bound,
    route: "local",
    data: "eu",
  })),
);
bound.revision = 8;
const completed = calls.finish(access, operation, attempt, 1);
assert(completed?.rate.revision === 7 && !completed.replay);
assert.deepEqual(calls.finish(access, operation, attempt, 1), { ...completed, replay: true });
assert.equal(calls.settled, 1);

// Reducing output must not freeze an independently approved context increase.
const combined = structuredClone(larger.source);
const modified = combined.models.find((m) => m.id === "luna");
const terms = deployments();
const target = terms.routes.find((r) => r.model.id === "luna" && r.model.context === 256000);
assert(modified && target);
modified.output = 4096;
target.model.output = 4096;
const mixedApproval = approve({ ...receive(releases.initial, combined, 1), rules: terms });
const adjusted = live(activate(mixedApproval), instant).find((b) => b.model.id === "luna");
assert.equal(adjusted?.model.context, 256000);
assert.equal(adjusted.model.output, 4096);
