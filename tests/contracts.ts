import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  capacity,
  eligible,
  matchesOrder,
  message,
  ordered,
  read,
  traffic,
} from "../packages/contracts/src/index.ts";
import { readPermissions } from "../packages/contracts/src/permissions.ts";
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
    const before = p.read(owner);
    assert.equal(p.reserveFallback(owner, "op-held", 3000001n), false);
    assert.ok(p.reserveFallback(owner, "op-held", 1000000n));
    const held = p.read(owner);
    assert.equal(readPermissions(before, owner, held.revision, clock, held.sequence), "stale");
    assert.equal(held.limits.daily.remaining, "2000000");
    assert.ok(held.effective.fallback.enabled && held.effective.extra.enabled);
  }
}
assert.equal(p.change(owner, fixtures.controls.conflict), "conflict");
assert.equal(p.change(owner, fixtures.controls.changes[0]), 2);
assert.equal(p.read(owner).limits.daily.pending, "1000000");
assert.equal(p.dispatch("other", "op-held"), "denied");
assert.equal(p.dispatch(owner, "op-held"), "blocked");
const current = p.read(owner);
assert.equal(current.revision, 8);
assert.ok(!current.effective.extra.enabled && !current.effective.fallback.enabled);
assert.ok(current.effective.backup.enabled && current.effective.recharge.enabled);
assert.equal(p.dispatch(owner, "op-held"), "blocked");
assert.equal(current.limits.daily.pending, "0");
assert.equal(current.limits.monthly.remaining, "8000000");
assert.equal(
  p.change(owner, { ...fixtures.controls.changes[0], expected: 8, operation: "again" }),
  9,
);
assert.equal(p.reserveFallback(owner, "op-held", 1n), false);
assert.ok(p.reserveFallback(owner, "op-new", 1n));
assert.equal(p.dispatch(owner, "op-new"), "sent");
assert.equal(p.dispatch(owner, "op-new"), "sent");
assert.equal(capacity("7.000000", p.daily).remaining, "0");
const remove = {
  ...fixtures.controls.changes[0],
  operation: "remove",
  expected: 9,
  change: { control: "monthly", capUSD: null, stopFallback: false },
};
assert.equal(p.change(owner, remove), "denied");
assert.equal(p.change(owner, { ...remove, change: { ...remove.change, stopFallback: true } }), 10);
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

for (const pending of ["invalid", "-1", "1.1", ""]) {
  const malformed = structuredClone(current);
  malformed.limits.daily.pending = pending;
  assert.equal(permissions.safeParse(malformed).success, false);
}

assert.equal(
  readPermissions(fixtures.controls.initial, owner, current.revision, clock, current.sequence),
  "stale",
);
assert.equal(read(fixtures.examples[0], clock, owner, versions, 2), "stale");
for (const decision of bodies) {
  if (decision.kind !== "refund" || decision.state === "pending") continue;
  if (decision.state === "withdrawn" || decision.state === "denied") {
    const w = decision.short;
    if (w.state !== "active") assert.fail();
    assert.equal(w.usedBps, 3800);
    assert.equal(Date.parse(w.reset) - clock, 295 * 60000);
    assert.equal(decision.remainingDays / decision.originalDays, 0.8);
    assert.equal(decision.monthlyRemainingBps, 9000);
  }
  if (decision.state === "denied") continue;
  const order = bodies.find((m) => m.kind === "order" && m.afterDecision === decision.state);
  if (order?.kind !== "order") assert.fail();
  const quote = {
    owner,
    case: decision.case,
    revision: 2,
    decision: decision.state,
    quote: order.quote,
    amountUSD: order.amountUSD,
    expires: "2026-12-19T14:05:00Z",
  };
  assert.ok(matchesOrder(order, decision, quote, owner, clock));
  for (const invalid of [
    bodies.find((x) => x.kind === "refund" && x.state === "pending"),
    { ...decision, case: "other" },
    { ...decision, revision: 3 },
    { ...decision, owner: "different" },
  ])
    assert.equal(matchesOrder(order, invalid, quote, owner, clock), false);
  assert.equal(matchesOrder(order, decision, quote, owner, clock + 300000), false);
  assert.equal(matchesOrder(order, decision, quote, "staff", clock), false);
  assert.equal(order.afterCase, decision.case);
  assert.equal(order.caseRevision, decision.revision);
  assert.equal(order.amountUSD, decision.state === "approved" ? "50.000000" : "34.000000");
}
