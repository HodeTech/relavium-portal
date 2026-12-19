import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  capacity,
  eligible,
  message,
  ordered,
  read,
  traffic,
} from "../packages/contracts/src/index.ts";
import { fixtures } from "./fixtures/examples.ts";
import { now, owner, Policy } from "./fixtures/policy.ts";

const suite = JSON.parse(readFileSync("docs/reference/pilot-1.json", "utf8"));
assert.deepEqual(suite, fixtures);
const versions = ["pilot-1"];
const clock = Date.parse(now);
for (const item of fixtures.examples) {
  assert.deepEqual(read(item, clock, owner, versions), item.body);
  assert.equal(read(item, clock, owner, []), "unsupported");
  assert.equal(read(item, Date.parse(item.expires), owner, versions), "stale");
  assert.equal(read({ ...item, version: "next" }, clock, owner, versions), "unsupported");
  if ("owner" in item.body) {
    assert.equal(read(item, clock, null, versions), "denied");
    assert.equal(read(item, clock, "owner-b", versions), "denied");
  }
  assert.equal(
    read({ ...item, body: { ...item.body, private: "x" } }, clock, owner, versions),
    "unsupported",
  );
}
const bodies = fixtures.examples.map((x) => x.body);
const frames = bodies.filter((x) => x.kind === "frame");
assert.ok(ordered(frames.slice(0, 4)) && ordered(frames.slice(4)));
assert.ok(!ordered(frames) && !ordered(frames.slice(0, 2)) && !ordered(frames.slice(1)));
assert.ok(!ordered([frames[0], { ...frames[5], attempt: "other" }]));
for (const b of bodies) {
  if (b.kind === "account") assert.ok(!message.safeParse({ ...b, short: undefined }).success);
  if (b.kind === "offer") assert.ok(!message.safeParse({ ...b, basis: null }).success);
  if (b.kind === "withdraw") assert.ok(!message.safeParse({ ...b, consent: "pay-only" }).success);
  if (b.kind === "order") assert.ok(!message.safeParse({ ...b, consent: "withdraw-only" }).success);
  if (b.kind === "status" && b.state === "unknown")
    assert.ok(!message.safeParse({ ...b, action: "retry" }).success);
}
const p = new Policy();
assert.throws(() => p.read("staff"));
assert.equal(p.read(owner).limits.daily.remaining, null);
for (const m of fixtures.controls.changes) {
  assert.equal(p.change("other", m), "denied");
  assert.equal(p.change(owner, m), m.expected + 1);
  assert.equal(p.change(owner, m), m.expected + 1);
  assert.equal(p.events.length, m.expected);
  assert.equal(p.change(owner, { ...m, operation: "other" }), "stale");
  if (p.revision === 7) {
    const held = p.read(owner);
    assert.equal(held.limits.daily.remaining, "2000000");
    assert.ok(held.effective.fallback.enabled && held.effective.extra.enabled);
  }
}
assert.equal(p.change(owner, fixtures.controls.conflict), "conflict");
assert.equal(p.change(owner, fixtures.controls.changes[0]), 2);
const current = p.read(owner);
assert.equal(current.revision, 8);
assert.ok(!current.effective.extra.enabled && !current.effective.fallback.enabled);
assert.ok(current.effective.backup.enabled && current.effective.recharge.enabled);
assert.equal(current.limits.daily.pending, "1000000");
assert.equal(capacity("7.000000", p.daily).remaining, "0");
const remove = {
  ...fixtures.controls.changes[0],
  operation: "remove",
  expected: 8,
  change: { control: "monthly", capUSD: null, stopFallback: false },
};
assert.equal(p.change(owner, remove), "denied");
assert.equal(p.change(owner, { ...remove, change: { ...remove.change, stopFallback: true } }), 9);
assert.equal(p.read(owner).saved.fallback, false);
assert.equal(eligible(traffic.parse(suite.status.traffic).counts), 20);
assert.equal(eligible(traffic.parse(suite.status.zero).counts), 0);
for (const item of [suite.status.unsupported, suite.status.withdrawn])
  assert.equal(traffic.safeParse(item).success, false);
console.log(
  "Checked",
  bodies.length,
  "offline examples, scoped reads, revocation and status fixtures",
);

import { permissions } from "../packages/contracts/src/permissions.ts";

for (const snapshot of [fixtures.controls.initial, current]) {
  assert.deepEqual(permissions.parse(snapshot), snapshot);
  assert.throws(() =>
    permissions.parse({
      ...snapshot,
      effective: { ...snapshot.effective, extra: { enabled: true, reason: "allowed" } },
    }),
  );
}
