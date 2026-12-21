import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { projectAccount } from "../apps/api/src/main.ts";
import { lookup } from "../apps/gateway/src/main.ts";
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
  stamp,
  traffic,
  usd,
} from "../packages/contracts/src/index.ts";
import { fixtures, original, supplement } from "./fixtures/examples.ts";
import { now, owner, Policy } from "./fixtures/policy.ts";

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
function checkOriginalVersions() {
  // Freeze the actual 34d82de vectors and independent 3302d7b reader across writer changes.
  for (const [path, digest] of [
    [
      "docs/reference/pilot-1.json",
      "2bda6627c9bf1aac7165767e38e0f95eb571409e6af5c677544128cbfac96d7e",
    ],
    ["tests/prior/main.ts", "e0bdf2c482f1ad5781742037cf8b25e72b014622de580a47cd54736eeeff9758"],
  ] as const)
    assert.equal(createHash("sha256").update(readFileSync(path)).digest("hex"), digest);
  for (const old of original.examples) checkOriginalEnvelope(old);
  for (const old of [original.controls.initial, original.controls.final])
    assert.equal(readPermissions(old, owner, 1, clock, 1, null), "unsupported");
}
function checkOriginalEnvelope(old: (typeof original.examples)[number]) {
  const kind = old.body.kind;
  if (kind === "account" || kind === "lookup") {
    assert.deepEqual(read(old, clock, owner, ["pilot-1"], null), old.body);
    assert.equal(read(old, clock, owner, ["pilot-2"], null), "unsupported");
    assert.equal(read(old, clock, "other", versions, null), "denied");
    if (kind === "account")
      assert.deepEqual(projectAccount(bytes(JSON.stringify(old)), owner, clock, null), old);
    if (kind === "lookup" || old.body.short.state === "uncertain")
      assert.equal(
        read({ ...old, version: "pilot-2" }, clock, owner, versions, null),
        "unsupported",
      );
  } else if (serviceVersion(kind) === "pilot-2") {
    assert.equal(read(old, clock, owner, versions, null), "unsupported");
    if (kind !== "withdraw")
      assert.equal(
        read({ ...old, version: "pilot-2" }, clock, owner, versions, null),
        "unsupported",
      );
  }
}
function checkRollbackProjection(item: (typeof fixtures.examples)[number]) {
  assert.equal(read(item, clock, owner, ["pilot-1"], null), "unsupported");
  const legacy = { ...item, version: "pilot-1" };
  if (item.body.kind !== "account") {
    assert.equal(read(legacy, clock, owner, versions, null), "unsupported");
    return;
  }
  const encoded = bytes(JSON.stringify(item));
  assert.deepEqual(projectAccount(encoded, owner, clock, null, "pilot-2"), item);
  const w = item.body.short;
  if (w.state === "uncertain" || "pausedSeconds" in w) {
    assert.throws(() => projectAccount(encoded, owner, clock, null), /unavailable/);
    assert.equal(read(legacy, clock, owner, versions, null), "unsupported");
    return;
  }
  assert.deepEqual(projectAccount(encoded, owner, clock, null), legacy);
  assert.deepEqual(read(legacy, clock, owner, versions, null), item.body);
}
function checkVersions() {
  checkOriginalVersions();
  assert.deepEqual(
    [...new Set(supplement.examples.map((x) => x.body.kind))].sort((a, b) => a.localeCompare(b)),
    [
      "account",
      "approval",
      "device",
      "lookup",
      "offer",
      "order",
      "payment",
      "public",
      "receipt",
      "refund",
      "status",
      "withdraw",
    ],
  );
  assert.equal(supplement.examples.length, 44);
  for (const item of fixtures.examples) {
    assert.equal(item.version, serviceVersion(item.body.kind));
    const previous = item.body.kind === "admission" ? 1 : null;
    assert.deepEqual(read(item, clock, owner, versions, previous, publication), item.body);
    assert.deepEqual(
      read(bytes(JSON.stringify(item)), clock, owner, versions, previous, publication),
      item.body,
    );
    if (item.version === "pilot-2") checkRollbackProjection(item);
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
  assert.deepEqual(
    read(bytes(`\uFEFF${JSON.stringify(first)}`), clock, owner, versions, null),
    first.body,
  );
  assert.equal(decodeObject(bytes(`\uFEFF${padded}`)), undefined);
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
  const future = { ...admission, body: { ...admission.body, policyRevision: 2 } };
  assert.equal(read(future, clock, owner, versions, 1), "stale");
  assert.deepEqual(read(future, clock, owner, versions, 2), future.body);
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
function checkDeviceTransitions() {
  const states = [
    "pending",
    "slowdown",
    "approved",
    "consumed",
    "denied",
    "expired",
    "cancelled",
    "revoked",
  ];
  const devices = bodies.filter((b) => b.kind === "device");
  assert.deepEqual(
    devices.map((x) => x.state).sort((a, b) => a.localeCompare(b)),
    [...states].sort((a, b) => a.localeCompare(b)),
  );
  for (const prior of devices) {
    for (const state of states) {
      const body = { ...prior, state, revision: prior.revision + 1 };
      const event = { version: "pilot-2", asOf: now, expires: "2026-12-19T14:05:00Z", body };
      const allowed =
        ((prior.state === "pending" || prior.state === "slowdown") && state !== "consumed") ||
        (prior.state === "approved" &&
          ["consumed", "expired", "cancelled", "revoked"].includes(state)) ||
        (prior.state === "consumed" && state === "revoked");
      assert.deepEqual(
        read(event, clock, owner, versions, prior),
        allowed ? body : "stale",
        `${prior.state} -> ${state}`,
      );
      const replay = { ...event, body: { ...body, revision: prior.revision } };
      assert.deepEqual(
        read(replay, clock, owner, versions, prior),
        state === prior.state ? prior : "stale",
      );
    }
  }
}
function checkStatus() {
  const old = original.examples.find((x) => x.body.kind === "lookup");
  const current = supplement.examples.find((x) => x.body.kind === "lookup");
  const status = supplement.examples.find(
    (x) => x.body.kind === "status" && x.body.state === "unknown",
  );
  assert.ok(old && current && status?.body.kind === "status");
  const sample = { ...status };
  const source = status.body;
  const grant = { owner, device: "device-a", active: true, capability: "status" };
  const wire = (x: unknown) => bytes(JSON.stringify(x));
  assert.equal(lookup(grant, wire(old), wire(status), clock, null), "denied");
  assert.deepEqual(lookup(grant, wire(current), wire(status), clock, null), source);
  for (const change of [{ owner: "other" }, { operation: "other" }, { attempt: "other" }]) {
    assert.equal(
      lookup(
        grant,
        wire({ ...current, body: { ...current.body, ...change } }),
        wire(status),
        clock,
        null,
      ),
      "denied",
    );
    const prior = { ...source, ...change };
    assert.equal(
      read({ ...sample, body: { ...source, revision: 2 } }, clock, owner, versions, prior),
      "stale",
    );
  }
  for (const change of [
    { active: false },
    { capability: "refund" },
    { device: "" },
    { tenant: "other" },
  ])
    assert.equal(
      lookup({ ...grant, ...change }, wire(current), wire(status), clock, null),
      "unauthenticated",
    );
  for (const state of ["unknown", "active", "settled", "failed", "cancelled"]) {
    const open = state === "unknown" || state === "active";
    const body = { ...source, revision: 2, state, action: open ? "lookup" : "none" };
    const event = { ...sample, body };
    assert.deepEqual(read(event, clock, owner, versions, source), body);
    const later = { ...sample, body: { ...source, revision: 3 } };
    assert.deepEqual(read(later, clock, owner, versions, body), open ? later.body : "stale");
    assert.equal(
      read(
        { ...event, body: { ...body, action: open ? "none" : "lookup" } },
        clock,
        owner,
        versions,
        null,
      ),
      "unsupported",
    );
  }
}
function checkBounds() {
  const challenge = fixtures.examples.find((x) => x.body.kind === "challenge");
  const request = fixtures.examples.find((x) => x.body.kind === "admission");
  const usage = fixtures.examples.find((x) => x.body.kind === "usage");
  assert.ok(
    challenge?.body.kind === "challenge" &&
      request?.body.kind === "admission" &&
      usage?.body.kind === "usage",
  );
  for (const change of [
    { expires: now },
    { expires: "2026-12-19T14:05:01Z" },
    { asOf: challenge.expires },
    { body: { ...challenge.body, expires: "2026-12-19T14:04:59Z" } },
  ])
    assert.equal(read({ ...challenge, ...change }, clock, null, versions, null), "unsupported");
  for (const at of [clock - 1, Number.NaN, Infinity, clock + 0.5])
    assert.equal(read(challenge, at, null, versions, null), "stale");
  const basis = { ...request.body.basis, unknown: "x" };
  assert.equal(
    read({ ...request, body: { ...request.body, basis } }, clock, owner, versions, 1),
    "unsupported",
  );
  const included = { ...usage.body, source: "included", deductedUSD: "0.000000" };
  assert.deepEqual(read({ ...usage, body: included }, clock, owner, versions, null), included);
  for (const deductedUSD of ["0.000001", "1.000000"])
    assert.equal(
      read({ ...usage, body: { ...included, deductedUSD } }, clock, owner, versions, null),
      "unsupported",
    );
  for (const value of [
    "00.000000",
    "01.100000",
    "-1.000000",
    "1.00000",
    "1.0000000",
    "1000000000000.000000",
    "1e-6",
    1,
  ])
    assert.equal(usd.safeParse(value).success, false);
  for (const value of ["0.000000", "0.000001", "999999999999.999999"])
    assert.equal(usd.parse(value), value);
  assert.equal(stamp(1000), "1970-01-01T00:00:01Z");
  for (const value of [1500, 1000.1, Number.NaN, Infinity]) assert.throws(() => stamp(value));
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
  const saved = structuredClone({ ...history, current: replay });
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
  assert.ok(pending);
  assert.equal(matchesWithdrawal(command, { ...pending, owner: "other" }, owner), false);
  assert.equal(
    matchesWithdrawal({ ...command, owner: "other" }, { ...pending, owner: "other" }, owner),
    false,
  );
  assert.equal(matchesWithdrawal({ ...command, tenant: "other" }, pending, owner), false);
  for (const decision of decisions) {
    for (const change of [
      { owner: "other" },
      { case: "other" },
      { revision: 2 },
      { term: "other" },
      { payment: "other" },
      { frozenUSD: "1.000000" },
      { originalPlan: "pro" },
      { tenant: "other" },
    ]) {
      assert.equal(
        followsPending(pending, decision, { ...supplement.suspension, ...change }, clock),
        false,
      );
    }
    for (const change of [
      { owner: "other" },
      { case: "other" },
      { revision: 3 },
      { payment: "other" },
      { frozenUSD: "1.000000" },
    ])
      assert.equal(
        followsPending(pending, { ...decision, ...change }, supplement.suspension, clock),
        false,
      );
  }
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
  assert.deepEqual(p.read(owner), fixtures.controls.initial);
  for (const m of fixtures.controls.changes) {
    assert.equal(p.change(owner, { ...m, owner: "other" }), "denied");
    assert.equal(p.change("other", m), "denied");
    assert.equal(p.change(owner, m), m.expected + 1);
    assert.equal(p.change(owner, m), m.expected + 1);
    assert.equal(p.events.length, m.expected);
    assert.equal(p.change(owner, { ...m, operation: `stale-${m.expected}` }), "stale");
    if (p.revision === 7) {
      const before = p.read(owner);
      assert.equal(p.reserveFallback(owner, "op-held", 3000001n), false);
      assert.ok(p.reserveFallback(owner, "op-held", 1000000n));
      const held = p.read(owner);
      assert.equal(
        readPermissions(before, owner, held.revision, clock, held.sequence, held),
        "stale",
      );
      assert.equal(held.limits.daily.remaining, "2000000");
      assert.ok(held.effective.fallback.enabled && held.effective.extra.enabled);
    }
  }
  assert.deepEqual(p.events, fixtures.controls.notifications);
  assert.equal(
    p.change(owner, {
      ...fixtures.controls.changes[0],
      operation: "stale-1",
      expected: p.revision,
    }),
    "conflict",
  );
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
  const revised = { ...remove, change: { ...remove.change, stopFallback: true } };
  assert.equal(p.change(owner, revised), "conflict");
  assert.equal(p.change(owner, { ...revised, operation: "stop-and-remove" }), 10);
  assert.equal(p.change(owner, remove), "denied");
  assert.equal(p.change(owner, revised), "conflict");
  assert.equal(p.events.length, 9);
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
        null,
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
    readPermissions(
      fixtures.controls.initial,
      owner,
      current.revision,
      clock,
      current.sequence,
      current,
    ),
    "stale",
  );
  assert.equal(read(fixtures.examples[0], clock, owner, versions, 2), "stale");
}
function checkPermissionHistory() {
  const { initial, final, afterRefusal } = supplement.snapshots;
  // Deliberately low floors isolate comparison against the last trusted body.
  const next = (input: unknown, prior: unknown) =>
    readPermissions(input, owner, 1, clock, 1, prior);
  assert.deepEqual(next(initial, null), initial);
  assert.deepEqual(next(final, initial), final);
  assert.deepEqual(next(afterRefusal, final), afterRefusal);
  assert.equal(next(final, afterRefusal), "stale");
  assert.equal(next({ ...afterRefusal, revision: final.revision - 1 }, final), "stale");
  assert.equal(next({ ...final, revision: final.revision + 1 }, afterRefusal), "stale");
  assert.equal(next({ ...final, revision: final.revision + 1 }, final), "stale");
  assert.equal(next({ ...afterRefusal, sequence: final.sequence }, final), "stale");
  assert.equal(next({ ...final, effectiveAt: "2026-12-19T13:59:59Z" }, final), "stale");
  assert.equal(next(afterRefusal, { ...final, owner: "other" }), "denied");
  for (const invalid of [undefined, {}, final.revision, { ...final, sequence: 0 }])
    assert.equal(next(afterRefusal, invalid), "stale");
  const reordered = (obj: object) => Object.fromEntries(Object.entries(obj).reverse());
  const replay = {
    ...reordered(final),
    saved: reordered(final.saved),
    limits: reordered(final.limits),
  };
  assert.deepEqual(next(bytes(JSON.stringify(replay)), final), final);
  assert.deepEqual(next(final, replay), final);

  // Same revision permits genuine changes to available capacity only.
  const changed = structuredClone(afterRefusal);
  changed.saved.backup = "backup-b";
  assert.deepEqual(permissions.parse(changed), changed);
  assert.equal(next(changed, final), "stale");
  const edited = { ...changed, revision: final.revision + 1 };
  assert.deepEqual(next(edited, final), edited);
  const reenabled = structuredClone(afterRefusal);
  reenabled.saved.extra = true;
  reenabled.effective.extra = { enabled: true, reason: "allowed" };
  reenabled.effective.fallback = { enabled: true, reason: "allowed" };
  assert.deepEqual(permissions.parse(reenabled), reenabled);
  assert.equal(next(reenabled, final), "stale");
  assert.equal(next(reenabled, afterRefusal), "stale");
  assert.equal(readPermissions(afterRefusal, owner, final.revision + 1, clock, 1, final), "stale");
  assert.equal(
    readPermissions(afterRefusal, owner, 1, clock, afterRefusal.sequence + 1, final),
    "stale",
  );
}
function checkUtcPeriods() {
  const { final, afterRefusal } = supplement.snapshots;
  function readPeriod(snapshot: unknown, at: number, prior: unknown = final) {
    return readPermissions(
      bytes(JSON.stringify(snapshot)),
      owner,
      final.revision,
      at,
      final.sequence,
      prior,
    );
  }
  for (const key of ["daily", "monthly", "automatic"] as const) {
    for (const offset of [-1000, 1000, 86400000]) {
      const changed = structuredClone(afterRefusal);
      const period = changed.limits[key];
      period.reset = new Date(Date.parse(period.reset) + offset)
        .toISOString()
        .replace(".000Z", "Z");
      assert.deepEqual(permissions.parse(changed), changed);
      assert.equal(readPeriod(changed, clock), "stale");
      assert.equal(readPeriod(changed, clock, null), "stale");
    }
  }
  const tomorrow = structuredClone(afterRefusal);
  tomorrow.limits.daily.reset = "2026-12-21T00:00:00Z";
  assert.deepEqual(readPeriod(tomorrow, Date.parse(final.limits.daily.reset)), tomorrow);
  const january = structuredClone(tomorrow);
  january.sequence++;
  january.limits.daily.reset = "2027-01-02T00:00:00Z";
  january.limits.monthly.reset = "2027-02-01T00:00:00Z";
  january.limits.automatic.reset = january.limits.monthly.reset;
  const midnight = Date.parse(final.limits.monthly.reset);
  assert.equal(readPeriod(january, midnight - 1, tomorrow), "stale");
  assert.deepEqual(readPeriod(january, midnight, tomorrow), january);
}

function checkPermissionBounds() {
  const { final: s } = fixtures.controls;
  const { revision, sequence } = s;
  const reset = Date.parse(s.limits.daily.reset);
  assert.equal(readPermissions(s, "other", revision, clock, sequence, null), "denied");
  assert.equal(
    readPermissions({ ...s, owner: "other" }, owner, revision, clock, sequence, null),
    "denied",
  );
  assert.equal(
    readPermissions({ ...s, version: "pilot-1" }, owner, revision, clock, sequence, null),
    "unsupported",
  );
  assert.equal(
    readPermissions({ ...s, tenant: "other" }, owner, revision, clock, sequence, null),
    "unsupported",
  );
  assert.equal(readPermissions(s, owner, revision + 1, clock, sequence, null), "stale");
  assert.equal(readPermissions(s, owner, revision, clock, sequence + 1, null), "stale");
  assert.deepEqual(readPermissions(s, owner, revision, reset - 1, sequence, null), s);
  for (const at of [clock - 1, reset, reset + 1, Number.NaN, Infinity, -Infinity, clock + 0.5])
    assert.equal(readPermissions(s, owner, revision, at, sequence, null), "stale");
  for (const floor of [Number.NaN, Infinity, 1.5, Number.MAX_SAFE_INTEGER + 1]) {
    assert.equal(readPermissions(s, owner, floor, clock, sequence, null), "stale");
    assert.equal(readPermissions(s, owner, revision, clock, floor, null), "stale");
  }
  for (const key of ["daily", "monthly", "automatic"] as const) {
    const period = s.limits[key];
    for (const change of [
      { committed: String(BigInt(period.committed) + 1n) },
      { pending: String(BigInt(period.pending) + 1n) },
      { remaining: "1" },
      { remaining: null },
      { reset: s.effectiveAt },
      { reset: "2026-12-19T13:59:59Z" },
      { unit: "USD" },
      { currency: "EUR" },
      { pending: "01" },
      { committed: "1000000000000000000" },
      { private: true },
    ]) {
      const limits = { ...s.limits, [key]: { ...period, ...change } };
      assert.equal(
        readPermissions({ ...s, limits }, owner, revision, clock, sequence, null),
        "unsupported",
      );
    }
    const limits = { ...s.limits, [key]: { ...period, reset: "2026-12-19T14:00:01Z" } };
    assert.equal(
      readPermissions({ ...s, limits }, owner, revision, clock + 1000, sequence, null),
      "stale",
    );
  }
  // Keep the derived values consistent so only the missing mandatory cap can reject this.
  const missing = structuredClone(s);
  missing.saved.monthly = null;
  missing.limits.monthly.remaining = null;
  missing.effective.monthly = { enabled: false, reason: "disabled" };
  assert.equal(readPermissions(missing, owner, revision, clock, sequence, null), "unsupported");
  missing.saved.fallback = false;
  missing.effective.fallback = { enabled: false, reason: "disabled" };
  assert.deepEqual(readPermissions(missing, owner, revision, clock, sequence, null), missing);
  assert.throws(() => capacity(null, { committed: -1n, pending: 0n, reset: s.limits.daily.reset }));
  assert.throws(() => capacity(null, { committed: 0n, pending: -1n, reset: s.limits.daily.reset }));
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
    { owner: "other" },
    { case: "other" },
    { revision: 3 },
    { tenant: "other" },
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
    { owner: "other" },
    { afterCase: "other" },
    { caseRevision: 3 },
    { tenant: "other" },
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
function checkRefundVariants() {
  const approved = decisions.find((d) => d.state === "approved");
  const restored = decisions.find((d) => d.state === "withdrawn");
  assert.ok(approved?.state === "approved" && restored && "short" in restored);
  assert.deepEqual(
    supplement.payouts.map((x) => x.body.payout.state),
    ["paid", "failed"],
  );
  for (const event of supplement.payouts) {
    const { body } = event;
    assert.deepEqual(read(event, clock, owner, versions, approved), body);
    assert.deepEqual(read(event, clock, owner, versions, body), body);
    assert.equal(followsPending(pending, body, supplement.suspension, clock), false);
    for (const change of [
      { payout: { ...body.payout, id: "other" } },
      { payout: approved.payout },
      { decidedAt: "2026-12-19T13:59:59Z" },
      { payment: "other" },
      { term: "other" },
      { frozenUSD: "2.000000" },
    ])
      assert.equal(
        read({ ...event, body: { ...body, ...change } }, clock, owner, versions, approved),
        "stale",
      );
    for (const other of supplement.payouts)
      assert.equal(
        read({ ...other, body: { ...other.body, revision: 4 } }, clock, owner, versions, body),
        "stale",
      );
  }
  const account = bodies.find((b) => b.kind === "account" && b.revision === 2);
  assert.ok(account?.kind === "account");
  assert.deepEqual(account.short, restored.short);
  assert.equal(account.term, restored.term);
  assert.deepEqual(
    supplement.restorations.map((x) => x.suspension.short.state),
    ["unopened", "absent", "exhausted"],
  );
  for (const { pending: before, decision, suspension } of supplement.restorations) {
    const { body } = decision;
    assert.ok(body.kind === "refund" && body.state === "withdrawn");
    assert.deepEqual(read(decision, clock, owner, versions, before), body);
    assert.ok(followsPending(before, body, suspension, clock));
    assert.equal(followsPending(before, body, supplement.suspension, clock), false);
    assert.equal(body.short.state, suspension.short.state);
    if (body.short.state === "exhausted") {
      assert.equal(body.short.usedBps, 10000);
      assert.equal(Date.parse(body.short.reset) - clock, 295 * 60000);
    } else assert.deepEqual(body.short, suspension.short);
  }
}
function checkPaymentVariants() {
  const { delayed, prepayment } = supplement;
  const confirmed = supplement.examples.find(
    (x) => x.body.kind === "payment" && x.body.state === "confirmed",
  );
  const order = bodies.find((b) => b.kind === "order" && b.order === "order-a");
  assert.ok(confirmed && order);
  const later = Date.parse(delayed.asOf);
  assert.deepEqual(delayed.body, confirmed.body);
  assert.equal(read(confirmed, later, owner, versions, null), "stale");
  assert.deepEqual(read(delayed, later, owner, versions, null), confirmed.body);
  assert.ok(matchesPayment(delayed.body, order));
  const event = prepayment.event;
  assert.deepEqual(read(event, clock, owner, versions, null), event.body);
  assert.ok(matchesPayment(event.body, prepayment.order, "prepaid"));
  assert.equal(matchesPayment(event.body, prepayment.order), false);
  assert.equal(matchesPayment(confirmed.body, order, "prepaid"), false);
  for (const change of [
    { owner: "other" },
    { operation: "other" },
    { quote: "other" },
    { order: "other" },
    { amountUSD: "2.000000" },
  ]) {
    assert.equal(matchesPayment({ ...event.body, ...change }, prepayment.order, "prepaid"), false);
  }
}
function checkRepricing() {
  // Independent cent examples only. Preserve the full annual denominator to final rounding.
  const restored = decisions.find((d) => d.state === "withdrawn");
  assert.ok(restored && "remainingDays" in restored);
  const consent = bodies.find((b) => b.kind === "order" && b.afterDecision === "withdrawn");
  assert.ok(consent?.kind === "order");
  assert.deepEqual(
    supplement.repricing.map((x) => [
      x.remainingDays,
      x.monthlyRemainingBps,
      x.unstartedMonths,
      x.transferUSD,
      x.quote.amountUSD,
    ]),
    [
      [24, 7000, 0, "14.000000", "36.000000"],
      [23, 9000, 0, "15.330000", "34.670000"],
      [24, 9000, 11, "196.670000", "303.330000"],
    ],
  );
  for (const variant of supplement.repricing) {
    const {
      quote,
      order,
      remainingDays: days,
      monthlyRemainingBps: bps,
      unstartedMonths,
      transferUSD,
    } = variant;
    const decision = variant.restored;
    assert.equal(decision.state, "withdrawn");
    assert.equal(decision.monthlyRemainingBps, bps);
    assert.equal(decision.originalDays, restored.originalDays);
    assert.equal(decision.remainingDays, 24);
    assert.equal(decision.frozenUSD, days === 23 ? "16.000000" : transferUSD);
    const annual = quote.cadence === "annual";
    const months = annual ? 12 : 1;
    const denominator: number = restored.originalDays * 10000;
    const fraction = Math.min(days * 10000, bps * restored.originalDays);
    const credit = (annual ? 20000 : 2000) * (unstartedMonths * denominator + fraction);
    const numerator: number = (annual ? 50000 : 5000) * months * denominator - credit;
    assert.equal(
      (Math.round(numerator / (months * denominator)) / 100).toFixed(6),
      quote.amountUSD,
    );
    assert.equal((Math.round(credit / (months * denominator)) / 100).toFixed(6), transferUSD);
    const at = Date.parse(quote.notBefore);
    assert.equal(at, clock + (24 - days) * 86400000);
    assert.notEqual(order.operation, consent.operation);
    assert.notEqual(order.order, consent.order);
    if (days === 23) assert.deepEqual(decision, restored);
    else assert.equal(matchesOrder(order, restored, quote, owner, at), false);
    assert.equal(matchesOrder(consent, decision, quote, owner, at), false);
    assert.ok(matchesOrder(order, decision, quote, owner, at));
  }
}
function checkIntervals() {
  // The reader accepts one server interval up to its exclusive reset, then requires a fresh view.
  const active = bodies.find((b) => b.kind === "account" && b.short.state === "active");
  assert.ok(active?.kind === "account" && active.short.state === "active");
  const interval = active.short;
  for (const change of [
    { pausedSeconds: -1 },
    { pausedSeconds: 0 },
    { pausedSeconds: 1 },
    { usedBps: 10000 },
    { usedBps: -1 },
    { reset: "2026-12-19T18:54:59Z" },
    { reset: "2026-12-19T18:55:01Z" },
    { private: true },
  ])
    assert.ok(!message.safeParse({ ...active, short: { ...interval, ...change } }).success);
  assert.ok(message.safeParse({ ...active, plan: "max", short: { state: "absent" } }).success);
  for (const plan of ["free", "one", "plus", "pro", "ultra", "max"]) {
    const absent = ["ultra", "max"].includes(plan);
    assert.equal(message.safeParse({ ...active, plan }).success, !absent);
    assert.equal(
      message.safeParse({ ...active, plan, short: { state: "absent" } }).success,
      absent,
    );
  }
  const uncertain = bodies.find((x) => x.kind === "account" && x.short.state === "uncertain");
  const query = bodies.find((x) => x.kind === "lookup");
  assert.ok(uncertain?.kind === "account" && uncertain.short.state === "uncertain" && query);
  assert.equal(query.owner, uncertain.owner);
  assert.equal(query.operation, uncertain.short.operation);
  assert.equal(query.attempt, uncertain.short.attempt);
  const reset = Date.parse(interval.reset);
  const view = { version: "pilot-2", asOf: interval.start, expires: interval.reset, body: active };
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
checkDeviceTransitions();
checkStatus();
checkBounds();
checkPermissionBounds();
checkUtcPeriods();
checkPermissionHistory();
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
checkRefundVariants();
checkPaymentVariants();
checkIntervals();
console.log(
  "Checked",
  bodies.length,
  "offline examples, scoped reads, revocation, refunds, windows and status fixtures",
);
