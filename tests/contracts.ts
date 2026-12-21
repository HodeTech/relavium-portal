import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  capacity,
  decodeObject,
  eligible,
  empty,
  followsPending,
  matchesOrder,
  matchesPayment,
  matchesWithdrawal,
  message,
  mutation,
  notice,
  ordered,
  permissions,
  read,
  readPermissions,
  serviceVersion,
  traffic,
} from "../packages/contracts/src/index.ts";
import { fixtures, supplement } from "./fixtures/examples.ts";
import { now, owner, Policy } from "./fixtures/policy.ts";

const suite = JSON.parse(readFileSync("docs/reference/pilot-1.json", "utf8"));
assert.deepEqual(JSON.parse(readFileSync("docs/reference/pilot-2.json", "utf8")), supplement);
const versions = ["pilot-1", "pilot-2"];
const clock = Date.parse(now);
const bodies = fixtures.examples.map((x) => x.body);
const publication = {
  offer: "offer-a",
  retired: [],
  current: fixtures.examples.find((x) => x.body.kind === "public" && x.body.state === "available"),
};
const refunds = bodies.filter((b) => b.kind === "refund");
const pending = refunds.find((b) => b.state === "pending");
const decisions = refunds.filter((b) => b.state !== "pending");
const unopened = { state: "unopened", next: "first", usedBps: 0 };
const bytes = (value: string) => new TextEncoder().encode(value);
function checkVersions() {
  const retained = [];
  for (const old of suite.examples) {
    if (serviceVersion(old.body.kind) === "pilot-2") {
      assert.equal(read(old, clock, owner, versions, null), "unsupported");
      // Only the withdrawal command changed negotiation without changing its body.
      if (old.body.kind !== "withdraw")
        assert.equal(
          read({ ...old, version: "pilot-2" }, clock, owner, versions, null),
          "unsupported",
        );
    } else retained.push(old);
  }
  assert.deepEqual(
    { ...suite, examples: retained },
    {
      ...fixtures,
      examples: fixtures.examples.filter((x) => x.version === "pilot-1"),
    },
  );
  for (const item of fixtures.examples) {
    const previous = item.body.kind === "admission" ? 1 : null;
    assert.deepEqual(read(item, clock, owner, versions, previous, publication), item.body);
    assert.deepEqual(
      read(bytes(JSON.stringify(item)), clock, owner, versions, previous, publication),
      item.body,
    );
    if (item.version === "pilot-2") {
      assert.equal(read(item, clock, owner, ["pilot-1"], null), "unsupported");
      assert.equal(
        read({ ...item, version: "pilot-1" }, clock, owner, versions, null),
        "unsupported",
      );
    }
    assert.equal(read(item, clock, owner, [], null), "unsupported");
    assert.equal(read(item, Date.parse(item.expires), owner, versions, null), "stale");
    assert.equal(read({ ...item, version: "next" }, clock, owner, versions, null), "unsupported");
    if ("owner" in item.body) {
      assert.equal(read(item, clock, null, versions, null), "denied");
      assert.equal(read(item, clock, "owner-b", versions, null), "denied");
    }
    assert.equal(
      read({ ...item, body: { ...item.body, private: "x" } }, clock, owner, versions, null),
      "unsupported",
    );
  }
}
function checkWire() {
  const first = fixtures.examples[0];
  assert.ok(first);
  const padded = JSON.stringify(first).padEnd(8192);
  assert.deepEqual(read(bytes(padded), clock, owner, versions, null), first.body);
  assert.equal(read(bytes(`${padded} `), clock, owner, versions, null), "unsupported");
  assert.equal(
    read(
      bytes(JSON.stringify(first).replace('"owner":', String.raw`"owner":"owner-b","own\u0065r":`)),
      clock,
      owner,
      versions,
      null,
    ),
    "unsupported",
  );
  for (const invalid of [
    "[]",
    "false",
    "null",
    '{"k":1,"k":2}',
    String.raw`{"nested":[{"k":0,"\u006b":0}]}`,
    '{"k":1,"k":2,}',
    '{"a":1}{}',
    '{"k":"é"}'.padEnd(8192),
  ])
    assert.equal(decodeObject(bytes(invalid)), undefined);
  assert.equal(
    decodeObject(new Uint8Array([...bytes('{"str":"'), 255, ...bytes('"}')])),
    undefined,
  );
  const nested = { k: 'escaped "k":0, {}', children: [{ k: 1 }, { k: 2 }] };
  assert.deepEqual(decodeObject(bytes(JSON.stringify(nested))), nested);
}
function checkRevisions() {
  const admission = fixtures.examples.find((x) => x.body.kind === "admission");
  assert.ok(admission?.body.kind === "admission");
  const policyRevision = admission.body.policyRevision;
  assert.deepEqual(read(admission, clock, owner, versions, policyRevision), admission.body);
  for (const min of [policyRevision + 1, Number.NaN, 0.5, Number.MAX_SAFE_INTEGER + 1]) {
    assert.equal(read(admission, clock, owner, versions, min), "stale");
  }
  for (const state of ["denied", "revoked"]) {
    const latest = fixtures.examples.find(
      (x) => x.body.kind === "device" && x.body.state === state,
    );
    assert.ok(latest?.body.kind === "device");
    const priorBody = latest.body;
    assert.deepEqual(read(latest, clock, owner, versions, priorBody), latest.body);
    for (const prior of ["pending", "approved"]) {
      const late = fixtures.examples.find(
        (x) => x.body.kind === "device" && x.body.state === prior,
      );
      assert.equal(read(late, clock, owner, versions, priorBody), "stale");
    }
  }
}
function checkReplay() {
  const sample = (kind: string, state?: string) => {
    const entry = fixtures.examples.find(
      (x) => x.body.kind === kind && (!state || ("state" in x.body && x.body.state === state)),
    );
    assert.ok(entry);
    return entry;
  };
  const withdrawn = sample("public", "withdrawn"),
    available = sample("public", "available");
  assert.deepEqual(read(withdrawn, clock, null, versions, available.body), withdrawn.body);
  assert.deepEqual(read(withdrawn, clock, null, versions, withdrawn.body), withdrawn.body);
  for (const revision of [1, 2, 3]) {
    const replay = { ...available, body: { ...available.body, revision } };
    assert.equal(read(replay, clock, null, versions, withdrawn.body, publication), "stale");
  }
  const fresh = { ...available, body: { ...available.body, release: "release-b", revision: 3 } };
  const history = { offer: "offer-a", retired: ["release-a"] };
  assert.deepEqual(read(fresh, clock, null, versions, withdrawn.body, history), fresh.body);
  const replay = { ...available, body: { ...available.body, revision: 4 } };
  const saved = JSON.parse(JSON.stringify({ ...history, current: replay }));
  assert.equal(read(replay, clock, null, versions, fresh.body, saved), "stale");
  assert.equal(read(replay, clock, null, versions, null, saved), "stale");
  assert.equal(read(fresh, clock, null, versions, withdrawn.body), "stale");
  assert.equal(
    read(fresh, clock, null, versions, withdrawn.body, { ...history, offer: "other" }),
    "stale",
  );
  const oldQuote = sample("offer");
  const requoted = { ...oldQuote, body: { ...oldQuote.body, revision: 4, releaseRevision: 4 } };
  assert.equal(read(requoted, clock, owner, versions, oldQuote.body, saved), "stale");
  for (const proof of [undefined, withdrawn, fresh, { ...available, expires: now }])
    assert.equal(
      read(oldQuote, clock, owner, versions, null, { ...publication, current: proof }),
      "stale",
    );
  for (const [kind, first, next] of [
    ["device", "approved", "slowdown"],
    ["device", "denied", "consumed"],
    ["refund", "withdrawn", "approved"],
    ["refund", "approved", "denied"],
    ["status", "settled", "unknown"],
  ] as const) {
    const prior = sample(kind, first),
      conflict = sample(kind, next);
    assert.deepEqual(read(prior, clock, owner, versions, prior.body), prior.body);
    assert.equal(read(conflict, clock, owner, versions, prior.body), "stale");
    assert.equal(
      read(
        { ...conflict, body: { ...conflict.body, revision: 4 } },
        clock,
        owner,
        versions,
        prior.body,
      ),
      "stale",
    );
  }
  const later = { asOf: "2026-12-19T19:00:00Z", expires: "2026-12-19T19:05:00Z" };
  const replayAt = Date.parse(later.asOf);
  const decision = sample("refund", "withdrawn");
  assert.deepEqual(
    read({ ...decision, ...later }, replayAt, owner, versions, decision.body),
    decision.body,
  );
  const quote = sample("offer");
  const refreshed = { ...quote.body, revision: 2, expires: later.expires };
  const currentPublic = { ...available, ...later };
  assert.deepEqual(
    read({ ...quote, ...later, body: refreshed }, replayAt, owner, versions, quote.body, {
      ...publication,
      current: currentPublic,
    }),
    refreshed,
  );
  assert.equal(
    read({ ...quote, ...later, body: refreshed }, replayAt, owner, versions, quote.body, {
      ...publication,
      current: { ...withdrawn, ...later },
    }),
    "stale",
  );
  const approved = sample("device", "approved"),
    consumed = sample("device", "consumed");
  for (const change of [{ challenge: "other" }, { device: "other" }, { owner: "other" }])
    assert.equal(read(consumed, clock, owner, versions, { ...approved.body, ...change }), "stale");
  assert.deepEqual(read(consumed, clock, owner, versions, approved.body), consumed.body);
  checkWithdrawal(sample("withdraw").body);
  checkPayments(sample("order").body);
}
function checkWithdrawal(command: (typeof bodies)[number]) {
  assert.ok(command.kind === "withdraw");
  assert.ok(matchesWithdrawal(command, pending, owner));
  assert.equal(matchesWithdrawal(command, pending, "staff"), false);
  for (const change of [
    { expected: 2 },
    { case: "other" },
    { owner: "other" },
    { consent: "pay-only" },
  ])
    assert.equal(matchesWithdrawal({ ...command, ...change }, pending, owner), false);
  for (const decision of decisions) {
    assert.equal(matchesWithdrawal(command, decision, owner), false);
    assert.equal(followsPending(pending, decision, supplement.suspension, clock - 1), false);
    assert.ok(followsPending(pending, decision, supplement.suspension, clock + 999));
    for (const elapsed of [1000, 18000000])
      assert.equal(
        followsPending(pending, decision, supplement.suspension, clock + elapsed),
        false,
      );
    assert.equal(followsPending(pending, decision, supplement.suspension, Number.NaN), false);
  }
  const withdrawn = decisions.find((d) => d.state === "withdrawn");
  assert.ok(withdrawn && pending);
  // Serialized fixture: return the stored decision for the identical operation only.
  let current: (typeof refunds)[number] = pending;
  let applied = 0;
  const submit = (request: typeof command) => {
    if (applied && request.operation === command.operation) {
      return JSON.stringify(request) === JSON.stringify(command) ? current : "conflict";
    }
    if (
      !matchesWithdrawal(request, current, owner) ||
      !followsPending(current, withdrawn, supplement.suspension, clock)
    )
      return "stale";
    applied++;
    current = withdrawn;
    return current;
  };
  assert.deepEqual(submit(command), withdrawn);
  assert.deepEqual(submit(command), withdrawn);
  assert.equal(submit({ ...command, case: "other" }), "conflict");
  assert.equal(submit({ ...command, operation: "another" }), "stale");
  assert.equal(applied, 1);
}
function checkPayments(order: (typeof bodies)[number]) {
  for (const state of ["pending", "confirmed", "failed", "reversed"]) {
    const payment = fixtures.examples.find(
      (x) => x.body.kind === "payment" && x.body.state === state,
    );
    assert.ok(payment);
    assert.ok(matchesPayment(payment.body, order));
    for (const change of [
      { quote: "other" },
      { operation: "other" },
      { order: "other" },
      { owner: "other" },
      { amountUSD: "1.000000" },
    ])
      assert.equal(matchesPayment({ ...payment.body, ...change }, order), false);
    for (const change of [
      { occurred: "2026-12-19T14:00:01Z" },
      { amountUSD: "0.000000" },
      { amountUSD: "0.0000001" },
    ])
      assert.equal(
        read({ ...payment, body: { ...payment.body, ...change } }, clock, owner, versions, null),
        "unsupported",
      );
  }
}
function checkControls() {
  for (const [schema, value] of [
    [mutation, fixtures.controls.changes[0]],
    [notice, fixtures.controls.notifications[0]],
  ] as const) {
    for (const change of [
      { version: "next" },
      { owner: "" },
      { extra: true },
      { consent: "pay-only" },
    ])
      assert.equal(schema.safeParse({ ...value, ...change }).success, false);
  }
}
function checkFrames() {
  const frames = bodies.filter((x) => x.kind === "frame");
  assert.ok(ordered(frames.slice(0, 4)) && ordered(frames.slice(4)));
  assert.ok(!ordered(frames) && !ordered(frames.slice(0, 2)) && !ordered(frames.slice(1)));
  assert.ok(!ordered([frames[0], { ...frames[5], attempt: "other" }]));
  const series = (...phases: string[]) =>
    phases.map((phase, i) => ({ ...frames[0], phase, sequence: i + 1 }));
  assert.ok(ordered(series("ack", "usage", "complete")));
  assert.ok(ordered(series("ack", "progress", "interrupted")));
  for (const invalid of [
    series("ack", "usage", "progress", "complete"),
    series("ack", "progress", "progress", "usage", "complete"),
    series("ack", "usage", "usage", "complete"),
    series("ack", "progress", "complete"),
    series("ack", "complete"),
    series("ack", "ack", "usage", "complete"),
    series("ack", "interrupted", "complete"),
  ])
    assert.equal(ordered(invalid), false);
}
function checkReceipts() {
  const usageReceipts = bodies.filter((b) => b.kind === "receipt" && b.purpose === "usage");
  assert.deepEqual(
    usageReceipts.map((r) => [r.operation, r.attempt, r.posting, r.receipt, r.outcome]),
    [
      ["op-a", "attempt-a", "post-a", "receipt-a", "applied"],
      ["op-a", "attempt-a", "post-a", "receipt-a", "duplicate"],
      ["op-a", "attempt-b", "post-b", "receipt-b", "applied"],
    ],
  );
  for (const key of ["attempt", "posting", "purpose"]) {
    assert.equal(message.safeParse({ ...usageReceipts[0], [key]: undefined }).success, false);
  }
  for (const b of bodies) {
    if (b.kind === "account") assert.ok(!message.safeParse({ ...b, short: undefined }).success);
    if (b.kind === "offer") assert.ok(!message.safeParse({ ...b, basis: null }).success);
    if (b.kind === "withdraw") assert.ok(!message.safeParse({ ...b, consent: "pay-only" }).success);
    if (b.kind === "order")
      assert.ok(!message.safeParse({ ...b, consent: "withdraw-only" }).success);
    if (b.kind === "status" && b.state === "unknown")
      assert.ok(!message.safeParse({ ...b, action: "retry" }).success);
  }
}
function checkPolicy() {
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
  assert.deepEqual(p.read(owner), fixtures.controls.final);
  assert.equal(fixtures.controls.final.sequence, 9);
  assert.equal(p.read(owner).limits.daily.pending, "1000000");
  assert.equal(p.dispatch("other", "op-held"), "denied");
  assert.equal(p.dispatch(owner, "op-held"), "blocked");
  const current = p.read(owner);
  assert.equal(current.revision, 8);
  assert.deepEqual(current, fixtures.controls.revokedAfterHold.afterRefusal);
  assert.equal(current.sequence, 10);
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
  const reserved = p.read(owner);
  assert.equal(p.dispatch(owner, "op-new"), "sent");
  const settled = p.read(owner);
  assert.equal(settled.sequence, reserved.sequence + 1);
  assert.equal(settled.limits.daily.committed, "7000001");
  assert.equal(settled.limits.monthly.committed, "2000001");
  for (const period of ["daily", "monthly"] as const) {
    assert.equal(settled.limits[period].pending, "0");
    assert.equal(settled.limits[period].remaining, reserved.limits[period].remaining);
  }
  assert.equal(p.dispatch(owner, "op-new"), "sent");
  assert.deepEqual(p.read(owner), settled);
  assert.equal(capacity("7.000000", p.daily).remaining, "0");
  const remove = {
    ...fixtures.controls.changes[0],
    operation: "remove",
    expected: 9,
    change: { control: "monthly", capUSD: null, stopFallback: false },
  };
  assert.equal(p.change(owner, remove), "denied");
  assert.equal(
    p.change(owner, { ...remove, change: { ...remove.change, stopFallback: true } }),
    10,
  );
  assert.equal(p.read(owner).saved.fallback, false);
  checkEffective(current, settled);
}
function configured() {
  const policy = new Policy();
  for (const m of fixtures.controls.changes.slice(0, 6))
    assert.equal(policy.change(owner, m), m.expected + 1);
  return policy;
}
function checkUncertain() {
  for (const evidence of ["settled", "unused"] as const) {
    const policy = configured();
    assert.ok(policy.reserveFallback(owner, "op-unknown", 3000000n));
    const held = policy.read(owner);
    assert.equal(policy.dispatch(owner, "op-unknown", "uncertain"), "uncertain");
    assert.equal(policy.lookup("other", "op-unknown"), "denied");
    assert.equal(policy.reconcile("other", "op-unknown", evidence), "denied");
    assert.equal(policy.lookup(owner, "op-unknown"), "uncertain");
    assert.equal(policy.dispatch(owner, "op-unknown"), "uncertain");
    assert.equal(policy.reserveFallback(owner, "replacement", 1n), false);
    assert.deepEqual(policy.read(owner), held);
    assert.equal(policy.change(owner, fixtures.controls.changes[6]), 8);
    const revoked = policy.read(owner);
    assert.deepEqual(revoked.limits, held.limits);
    const outcome = evidence === "settled" ? "sent" : "blocked";
    assert.equal(policy.reconcile(owner, "op-unknown", evidence), outcome);
    const final = policy.read(owner);
    assert.equal(final.sequence, revoked.sequence + 1);
    assert.equal(final.limits.daily.committed, evidence === "settled" ? "10000000" : "7000000");
    assert.equal(final.limits.monthly.committed, evidence === "settled" ? "5000000" : "2000000");
    assert.equal(final.limits.daily.pending, "0");
    assert.equal(final.limits.monthly.pending, "0");
    assert.equal(policy.reconcile(owner, "op-unknown", evidence), outcome);
    assert.deepEqual(policy.read(owner), final);
  }
}
function checkEffective(current: ReturnType<Policy["read"]>, settled: ReturnType<Policy["read"]>) {
  const capped = configured();
  assert.ok(capped.reserveFallback(owner, "at-limit", 3000000n));
  const dailyFull = capped.read(owner);
  assert.equal(dailyFull.limits.daily.remaining, "0");
  assert.equal(dailyFull.effective.extra.reason, "blocked");
  assert.equal(dailyFull.effective.fallback.reason, "blocked");
  assert.equal(dailyFull.effective.daily.reason, "allowed");
  const monthly = configured();
  monthly.monthly.pending = 8000000n;
  monthly.automatic.committed = 20000000n;
  const monthlyFull = monthly.read(owner);
  assert.equal(monthly.reserveFallback(owner, "over-monthly", 1n), false);
  assert.equal(monthlyFull.effective.extra.reason, "allowed");
  assert.equal(monthlyFull.effective.fallback.reason, "blocked");
  assert.equal(monthlyFull.effective.recharge.reason, "blocked");
  assert.equal(monthlyFull.effective.monthly.reason, "allowed");
  const controls = ["extra", "fallback", "monthly", "daily", "recharge", "backup"] as const;
  for (const key of controls) {
    assert.equal(fixtures.controls.initial.effective[key].reason, "disabled");
    assert.equal(settled.effective[key].reason, "allowed");
  }
  for (const snapshot of [
    fixtures.controls.initial,
    fixtures.controls.final,
    current,
    settled,
    dailyFull,
    monthlyFull,
  ]) {
    assert.deepEqual(permissions.parse(snapshot), snapshot);
    assert.deepEqual(
      readPermissions(
        bytes(JSON.stringify(snapshot)),
        owner,
        snapshot.revision,
        clock,
        snapshot.sequence,
      ),
      snapshot,
    );
    for (const key of controls) {
      for (const reason of ["disabled", "blocked", "allowed"]) {
        if (snapshot.effective[key].reason === reason) continue;
        const effective = {
          ...snapshot.effective,
          [key]: { enabled: reason === "allowed", reason },
        };
        assert.equal(permissions.safeParse({ ...snapshot, effective }).success, false);
      }
    }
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
}
function checkTraffic() {
  const { traffic: sample, zero, missing, unsupported, withdrawn } = fixtures.status;
  assert.deepEqual(traffic.parse(sample).counts, {
    ...empty(),
    ok: 19,
    uncertain: 1,
    limit: 2,
    balance: 1,
  });
  assert.equal(eligible(sample.counts), 20);
  assert.deepEqual(traffic.parse(zero).counts, empty());
  assert.equal(eligible(zero.counts), 0);
  assert.equal(sample.complete && zero.complete, true);
  assert.equal(sample.start, now);
  assert.equal(sample.observed, zero.start);
  assert.equal(zero.observed, missing);
  assert.equal(Date.parse(missing), clock + 120000);
  assert.equal(traffic.safeParse({ ...zero, complete: false }).success, true);
  for (const item of [
    unsupported,
    withdrawn,
    { ...sample, revision: 2 },
    { ...sample, complete: false },
    { ...sample, id: zero.id },
    { ...sample, observed: missing },
    { ...sample, start: missing },
    {
      ...sample,
      id: `evt-${clock + 1000}`,
      start: "2026-12-19T14:00:01Z",
      observed: "2026-12-19T14:01:01Z",
    },
  ])
    assert.equal(traffic.safeParse(item).success, false);
}
function checkRefunds() {
  assert.ok(pending);
  assert.equal(pending.plan, "free");
  assert.equal(pending.originalPlan, "plus");
  assert.deepEqual(
    decisions.map((x) => x.state),
    ["withdrawn", "denied", "approved"],
  );
  for (const decision of decisions) checkDecision(decision);
}
function checkDecision(decision: (typeof decisions)[number]) {
  // Every ordering has one winner. A redelivery or competing transition cannot apply twice.
  assert.ok(followsPending(pending, decision, supplement.suspension, clock));
  for (const competing of decisions)
    assert.equal(followsPending(decision, competing, supplement.suspension, clock), false);
  for (const change of [
    { payment: "other" },
    { originalPlan: "pro" },
    { owner: "other" },
    { term: "other" },
    { revision: 2 },
    { frozenUSD: "1.000000" },
  ])
    assert.equal(
      followsPending({ ...pending, ...change }, decision, supplement.suspension, clock),
      false,
    );
  if (decision.state === "approved") {
    assert.equal(decision.plan, "free");
    ["paid", "failed"].forEach((state) => {
      const result = { ...decision, revision: 3, payout: { ...decision.payout, state } };
      assert.ok(message.safeParse(result).success);
      assert.equal(followsPending(pending, result, supplement.suspension, clock), false);
    });
  } else {
    assert.equal(decision.plan, "plus");
    assert.equal(decision.payout, "none");
    const w = decision.short;
    if (w.state !== "active") assert.fail();
    assert.equal(w.usedBps, 3800);
    assert.equal(Date.parse(w.reset) - clock, 295 * 60000);
    assert.equal(decision.remainingDays / decision.originalDays, 0.8);
    assert.equal(decision.monthlyRemainingBps, 9000);
    for (const change of [
      { short: unopened },
      { remainingDays: 23 },
      { originalDays: 31 },
      { monthlyRemainingBps: 8999 },
      { short: { ...w, usedBps: 3801 } },
      { short: { ...w, interval: "other" } },
    ])
      assert.equal(
        followsPending(pending, { ...decision, ...change }, supplement.suspension, clock),
        false,
      );
    assert.ok(
      followsPending(
        pending,
        { ...decision, short: unopened },
        { ...supplement.suspension, short: unopened },
        clock,
      ),
    );
    for (const change of [
      { plan: undefined },
      { plan: "pro" },
      { restoredTerm: "other" },
      { remainingDays: 31 },
      { plan: "free", originalPlan: "free" },
    ])
      assert.equal(message.safeParse({ ...decision, ...change }).success, false);
    const windows = [unopened, w, { ...w, state: "exhausted", usedBps: 10000 }];
    ["one", "plus", "pro", "ultra", "max"].forEach((plan) => {
      const variant = { ...decision, plan, originalPlan: plan };
      const absent = plan === "ultra" || plan === "max";
      assert.equal(message.safeParse({ ...variant, short: { state: "absent" } }).success, absent);
      for (const short of windows)
        assert.equal(message.safeParse({ ...variant, short }).success, !absent);
    });
  }
  checkOrder(decision);
}
function checkOrder(decision: (typeof decisions)[number]) {
  const order = bodies.find((m) => m.kind === "order" && m.afterDecision === decision.state);
  if (order?.kind !== "order") assert.fail();
  const quote = supplement.quotes.find((q) => q.quote === order.quote);
  assert.ok(quote);
  assert.ok(matchesOrder(order, decision, quote, owner, clock));
  assert.ok(matchesOrder(order, decision, quote, owner, Date.parse(quote.expires) - 1));
  for (const invalid of [
    pending,
    { ...decision, case: "other" },
    { ...decision, revision: 3 },
    { ...decision, owner: "different" },
    { ...decision, decidedAt: "2026-12-19T14:00:01Z" },
  ])
    assert.equal(matchesOrder(order, invalid, quote, owner, clock), false);
  for (const change of [
    { notBefore: undefined },
    { notBefore: quote.expires },
    { expires: now },
    { payment: "other" },
    { term: "other" },
    { originalPlan: "one" },
    { fromPlan: "one" },
    { quote: "old" },
    { amountUSD: "1.000000" },
    { decision: "pending" },
  ])
    assert.equal(matchesOrder(order, decision, { ...quote, ...change }, owner, clock), false);
  for (const change of [
    { fromPlan: "one" },
    { targetPlan: "one" },
    { cadence: "annual" },
    { consent: "withdraw-only" },
  ])
    assert.equal(matchesOrder({ ...order, ...change }, decision, quote, owner, clock), false);
  for (const invalid of [
    0,
    -1,
    Number.NaN,
    Infinity,
    clock + 0.5,
    clock - 1,
    Date.parse(quote.expires),
  ])
    assert.equal(matchesOrder(order, decision, quote, owner, invalid), false);
  assert.equal(matchesOrder(order, decision, quote, "staff", clock), false);
  assert.equal(order.afterCase, decision.case);
  assert.equal(order.caseRevision, decision.revision);
  assert.equal(order.amountUSD, decision.state === "approved" ? "50.000000" : "34.000000");
}
function checkRepricing() {
  // Independent cent examples only. Preserve the full annual denominator to final rounding.
  const restored = decisions.find((d) => d.state === "withdrawn");
  assert.ok(restored && "remainingDays" in restored);
  const upgrade = supplement.quotes.find((q) => q.decision === "withdrawn");
  const consent = bodies.find((b) => b.kind === "order" && b.afterDecision === "withdrawn");
  assert.ok(upgrade && consent?.kind === "order");
  const vectors = [
    [24, 9000, 1, 3400],
    [24, 7000, 1, 3600],
    [23, 9000, 1, 3467],
    [24, 9000, 12, 30333],
  ] as const;
  vectors.forEach(([days, bps, months, dueCents]) => {
    const annual = months === 12;
    const denominator = restored.originalDays * 10000;
    const fraction = Math.min(days * 10000, bps * restored.originalDays);
    const credit = (annual ? 20000 : 2000) * ((months - 1) * denominator + fraction);
    const numerator = (annual ? 50000 : 5000) * months * denominator - credit;
    assert.equal(Math.round(numerator / (months * denominator)), dueCents);
    const amountUSD = (dueCents / 100).toFixed(6);
    const fresh = { quote: "revised", amountUSD, cadence: annual ? "annual" : "monthly" };
    const quote = { ...upgrade, ...fresh };
    assert.equal(matchesOrder(consent, restored, quote, owner, clock), false);
    assert.ok(matchesOrder({ ...consent, ...fresh }, restored, quote, owner, clock));
  });
}
function checkIntervals() {
  // The reader accepts one server interval up to its exclusive reset, then requires a fresh view.
  const active = bodies.find((b) => b.kind === "account" && b.short.state === "active");
  assert.ok(active?.kind === "account" && active.short.state === "active");
  const interval = active.short;
  for (const change of [{ pausedSeconds: -1 }, { usedBps: 10000 }, { usedBps: -1 }])
    assert.ok(!message.safeParse({ ...active, short: { ...interval, ...change } }).success);
  assert.ok(message.safeParse({ ...active, plan: "max", short: { state: "absent" } }).success);
  const uncertain = bodies.find((x) => x.kind === "account" && x.short.state === "uncertain");
  const query = bodies.find((x) => x.kind === "lookup");
  assert.ok(uncertain?.kind === "account" && uncertain.short.state === "uncertain" && query);
  assert.equal(query.owner, uncertain.owner);
  assert.equal(query.operation, uncertain.short.operation);
  assert.equal(query.attempt, uncertain.short.attempt);
  const reset = Date.parse(interval.reset);
  const view = { version: "pilot-1", asOf: interval.start, expires: interval.reset, body: active };
  assert.deepEqual(read(view, reset - 1, owner, versions, null), active);
  assert.equal(read(view, reset, owner, versions, null), "stale");
  assert.equal(
    read({ ...view, expires: "2026-12-19T18:55:01Z" }, reset, owner, versions, null),
    "unsupported",
  );
  const idle = { ...active, revision: 2, short: { ...unopened, next: "next" } };
  const later = { ...view, asOf: interval.reset, expires: "2026-12-19T21:10:00Z", body: idle };
  assert.deepEqual(read(later, reset, owner, versions, active), idle);
  assert.equal(read(later, Date.parse(later.expires), owner, versions, null), "stale");
  const starts = [
    [interval.reset, "2026-12-19T23:55:00Z"],
    [later.expires, "2026-12-20T02:10:00Z"],
  ] as const;
  starts.forEach(([start, end]) => {
    const body = {
      ...active,
      revision: 3,
      short: { ...interval, interval: "next", start, reset: end },
    };
    const next = { ...view, body, asOf: start, expires: end };
    assert.deepEqual(read(next, Date.parse(start), owner, versions, idle), body);
  });
}
checkVersions();
checkWire();
checkRevisions();
checkReplay();
checkControls();
checkFrames();
checkReceipts();
checkPolicy();
checkUncertain();
checkTraffic();
checkRefunds();
checkRepricing();
checkIntervals();
console.log(
  "Checked",
  bodies.length,
  "offline examples, scoped reads, revocation, refunds, windows and status fixtures",
);
