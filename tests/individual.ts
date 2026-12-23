import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { observe } from "../apps/api/src/ledger/controls.ts";
import { apply, event, replay } from "../apps/api/src/ledger/journal.ts";
import { day } from "../apps/api/src/ledger/model.ts";
import { project } from "../apps/api/src/ledger/projection.ts";
import { anniversary, shortMs, windows } from "../apps/api/src/ledger/windows.ts";
import { usage } from "../apps/api/src/publication/rates.ts";
import { readLimits } from "../packages/contracts/src/limits.ts";
import {
  dispatch,
  enable,
  epoch,
  grant,
  purchase,
  request,
  settle,
  term,
} from "./fixtures/ledger.ts";
import { simulation } from "./money.ts";

const device = crypto.randomUUID(),
  scope = crypto.randomUUID();

function activation() {
  for (const [year, last] of [
    [2027, 28],
    [2028, 29],
  ] as const) {
    const anchor = Date.UTC(year, 0, 31, 17, 59, 37);
    assert.equal(anniversary(anchor, 1), Date.UTC(year, 1, last, 17, 59, 37));
    assert.equal(anniversary(anchor, 2), Date.UTC(year, 2, 31, 17, 59, 37));
    const calendar = simulation("Free", anchor);
    for (const n of [1, 2]) {
      const end = anniversary(anchor, n);
      calendar.run(request(crypto.randomUUID(), `last-${n}`, 1, end - 1000), end - 1000);
      const before = windows(calendar.book(), end - 1000);
      assert.equal(before.monthly.used, 1);
      assert.equal(before.monthly.reset, end);
      const after = windows(calendar.book(), end);
      assert.equal(after.monthly.used, 0);
      assert.equal(after.five?.used, 1);
    }
  }
  const s = simulation();
  const r = request(device, "late", 300);
  s.write(r);
  s.write(dispatch(r));
  s.write({ ...term("Plus", epoch + 1), term: "paid" }, epoch + 1);
  s.write(settle(r), epoch + 2);
  s.write({ type: "pause", term: "paid", free: "during" }, epoch + 3);
  const w = windows(s.book(), epoch + 3);
  assert.equal(w.five?.reset, epoch + shortMs);
  assert.equal(w.weekly?.reset, epoch + 7 * day);
  assert.equal(w.monthly.used, 300);
  assert.equal(w.monthly.reset, anniversary(epoch, 1));
  s.run(request(device, "another", 500, epoch + 4), epoch + 4);
  s.write({ type: "restore", term: "paid" }, epoch + 5);
  assert.equal(windows(s.book(), epoch + 5).monthly.used, 0);
  s.write({ type: "pause", term: "paid", free: "again" }, epoch + 6);
  assert.equal(windows(s.book(), epoch + 6).five?.used, 800);
  s.write({ type: "restore", term: "paid" }, epoch + 7);
  const end = anniversary(epoch, 12);
  s.write({ ...term("Free", end), term: "return" }, end);
  assert.equal(s.book().term?.anchor, epoch);
  assert.equal(windows(s.book(), end).monthly.used, 0);
}

function transitionHistory() {
  for (const legacySettlement of [true, false]) {
    const s = simulation("Free", epoch, true);
    const r = request(device, "late", 18750);
    s.write(r);
    s.write(dispatch(r), epoch + 999);
    s.write({ ...term("Plus", epoch + 1000), term: "paid" }, epoch + 1000);
    if (!legacySettlement) s.switchRules();
    s.write(settle(r), epoch + 2000);
    s.switchRules();
    const back = epoch + 3000;
    s.write({ type: "pause", term: "paid", free: "return" }, back);
    const end = epoch + 999 + shortMs;
    const w = windows(s.book(), end - 1);
    assert.equal(w.monthly.used, 18750);
    assert.equal(w.five?.used, 18750);
    assert.equal(w.five.reset, end);
    assert.throws(() => s.write(request(device, "repeat", 1, back), back), /insufficient/);
    assert.equal(windows(s.book(), end).available, 18750);
  }
  const s = simulation("Free", epoch, true);
  s.write(purchase("z"));
  s.write(purchase("a"));
  s.write(enable);
  const before = project(s.book(), scope, epoch);
  assert.equal(before.extraReason, "order");
  s.switchRules();
  s.write({ type: "adopt" });
  const after = project(s.book(), scope, epoch);
  assert.equal(after.extraState, "allowed");
  assert.deepEqual(readLimits(after, scope, before), after);
  assert.throws(() => s.write({ type: "adopt" }), /rules/);
}

function pendingClock() {
  for (const earlier of [true, false]) {
    const s = simulation("Free", epoch, true);
    const first = request(device, "first", 1);
    s.write(first);
    s.write(dispatch(first), epoch + 999);
    s.switchRules();
    const end = epoch + 999 + shortMs;
    const next = request(device, "next", 18750, end);
    s.write(next, end);
    s.write(dispatch(next), end);
    s.write(settle(earlier ? first : next), end + 1);
    s.write(settle(earlier ? next : first), end + 2);
    const w = windows(s.book(), end + 3);
    assert.equal(w.five?.used, 18750);
    assert.equal(w.five.reset, end + shortMs);
    assert.throws(() => s.write(request(device, "third", 1, end + 3), end + 3), /insufficient/);

    const paid = simulation("Plus", epoch, true);
    paid.write(first);
    paid.write(dispatch(first), epoch + 999);
    paid.switchRules();
    paid.write({ type: "pause", term: "start", free: "during" }, epoch + 1001);
    if (earlier) paid.write(settle(first), epoch + 2000);
    paid.write({ type: "restore", term: "start" }, epoch + 3999);
    if (!earlier) paid.write(settle(first), epoch + 4000);
    const restored = windows(paid.book(), epoch + 4000);
    assert.equal(restored.five?.reset, end + 2998);
    assert.equal(restored.weekly?.reset, epoch + 7 * day + 2998);
    assert.equal(restored.monthly.reset, anniversary(epoch, 1) + 2998);
  }
}

function integrity() {
  const s = simulation();
  s.write(purchase());
  s.write(enable);
  for (const id of ["charge-one", "charge-two"]) {
    const r = request(device, id, 500, epoch, "manual", 2);
    s.run(r);
    s.write({
      type: "correct",
      lot: "cash",
      attempt: r.attempt,
      verifiedOvercharge: "0.000200",
      amountUSD: "0.000100",
      reason: "meter-error",
    });
    assert.throws(
      () =>
        s.write({
          type: "correct",
          lot: "cash",
          attempt: r.attempt,
          verifiedOvercharge: "0.000200",
          amountUSD: "0.000050",
          reason: "meter-error",
        }),
      /conflict/,
    );
  }
  const lot = s.book().lots.get("cash");
  assert.equal(lot?.spent, 24000);
  assert.equal(lot.restored, 2000);
  for (const field of ["actor", "id", "body", "result"]) {
    const bad = structuredClone(s.rows);
    const row = bad[3];
    assert.ok(row);
    const e = event.parse(JSON.parse(row.body));
    if (field === "actor") row.body = JSON.stringify({ ...e, actor: crypto.randomUUID() });
    if (field === "id") row.body = JSON.stringify({ ...e, id: "event-0" });
    if (field === "body") row.body += " ";
    if (field === "result") row.result = "{}";
    assert.throws(() => replay(bad), field === "actor" ? /actor/ : /history/);
  }
}
function legacyRenewal() {
  const anchor = epoch + 500,
    end = anniversary(anchor, 12);
  // Old individual-1 writers allowed renewal later in the same second.
  const original = simulation("Plus", anchor, true);
  const body = event.parse({
    version: "ledger-1",
    rules: "individual-1",
    id: "previous",
    actor: "fixture",
    at: end + 200,
    input: { type: "renew", term: "start", months: 1 },
  });
  const result = JSON.stringify(apply(original.book(), body));
  original.rows.push({ sequence: 2, body: JSON.stringify(body), result });
  assert.equal(original.book().term?.months, 13);
  original.switchRules();
  original.write(enable, end + 201);
  assert.throws(() => apply(original.book(), { ...body, at: end + 202 }), /rules/);
  for (const delta of [-1, 0, 1, 200, 1000]) {
    const s = simulation("Plus", anchor, true);
    s.switchRules();
    s.write({ type: "adopt" });
    const renew = () => s.write({ type: "renew", term: "start", months: 1 }, end + delta);
    const replace = () => s.write({ ...term("Plus", end + delta), term: "new" }, end + delta);
    if (delta === 0) {
      assert.throws(replace, /term/);
      renew();
    } else {
      assert.throws(renew, /renewal/);
      if (delta < 0) assert.throws(replace, /term/);
      else {
        replace();
        assert.ok((s.book().term?.anchor ?? 0) > end);
      }
    }
  }
}
function renewalBoundary() {
  const end = anniversary(epoch, 12);
  for (const offset of [1, 999, 1000]) {
    const s = simulation("Plus", epoch + 999);
    s.run(request(device, "full", 875000, end - 1000), end - 1000);
    const at = end + offset;
    const fresh = () => s.write({ ...term("Plus", at), term: "next", months: 1 }, at);
    const renew = () => s.write({ type: "renew", term: "start", months: 1 }, at);
    if (offset === 1000) {
      assert.throws(renew, /renewal/);
      fresh();
      assert.equal(s.book().term?.anchor, at);
    } else {
      assert.throws(fresh, /term/);
      renew();
      const w = windows(s.book(), at);
      assert.equal(w.weekly?.used, 875000);
      assert.equal(w.five?.remaining, 0);
      assert.equal(w.monthly.used, 0);
    }
  }
}

function precision() {
  const s = simulation();
  const at = epoch + 999;
  const r = request(device, "last", 18750, at);
  s.write(r, at);
  s.write(dispatch(r), at);
  const end = epoch + shortMs;
  assert.equal(project(s.book(), scope, at).refreshAt, end);
  s.write(settle(r), at);
  assert.equal(windows(s.book(), end - 1).available, 0);
  assert.equal(windows(s.book(), end).available, 18750);
  assert.equal(s.book().attempts.get(r.attempt)?.candidate, at);
  const paid = simulation("Plus", at);
  paid.write({ type: "pause", term: "start", free: "paused" }, epoch + day + 1);
  assert.equal(windows(paid.book(), epoch + day + 1).weekly?.reset, epoch + 7 * day);
  paid.write({ type: "restore", term: "start" }, epoch + day + 2999);
  assert.equal(windows(paid.book(), epoch + day + 2999).weekly?.reset, epoch + 7 * day + 2000);
}

function exactRates() {
  const s = simulation("Max");
  const r = request(device, "price", 25);
  const [rate] = r.route.rates;
  assert.ok(rate);
  r.route.rateUnit = "microCent";
  for (const prices of [rate.provider, rate.reference, rate.longContext]) {
    for (const key of usage.keyof().options) prices[key] *= 100;
  }
  // 25 × 0.12 micro-USD is integral, but a one-unit partial completion is not.
  rate.provider.input = 12;
  assert.throws(() => s.write(r), /precision/);
  rate.provider.input = 100;
  rate.longContext.input = 101;
  assert.throws(() => s.write(r), /precision/);
  rate.longContext.input = 400;
  rate.reference.media = 99;
  assert.throws(() => s.write(r), /precision/);
  rate.reference.media = 600;
  assert.equal(s.run(r)?.provider, 25);
  assert.throws(() => s.write(request(device, "changed", 25)), /revision/);
  assert.throws(() => s.write({ ...r, route: { ...r.route, rateUnit: "cent" } }));
}

function funding() {
  for (const grants of [true, false]) {
    const s = simulation();
    const first = grants ? grant("z", "promotion", 30, "0.001200") : purchase("z", "0.001200");
    s.write(first);
    s.write(grants ? grant("a", "goodwill", 30) : purchase("a"));
    s.write(first);
    s.write(enable);
    s.run(request(device, "included", 18750, epoch, "eligible", 2));
    assert.equal(project(s.book(), scope, epoch).next, grants ? "promotion" : "purchased");
    assert.deepEqual(s.run(request(device, "both", 501, epoch, "eligible", 2))?.parts, [
      { lot: "z", amount: 12000 },
      { lot: "a", amount: 24 },
    ]);
    assert.equal(replay(s.rows).book.lots.get("z")?.spent, 12000);
  }
  for (const purchased of ["0.090000", "0.100000"]) {
    const mix = simulation();
    mix.run(request(device, "empty", 18750));
    mix.write(grant("grant", "goodwill", 30, "0.020000"));
    mix.write(purchase("cash", purchased));
    mix.write(enable);
    const run = () => mix.run(request(device, "mixed", 50000, epoch, "eligible", 2));
    if (purchased === "0.090000") {
      const before = mix.book();
      assert.throws(run, /insufficient/);
      assert.deepEqual(mix.book(), before);
    } else
      assert.deepEqual(run()?.parts, [
        { lot: "grant", amount: 200000 },
        { lot: "cash", amount: 1000000 },
      ]);
  }
  const s = simulation("Plus");
  s.run(request(device, "used", 845000));
  s.write(enable);
  s.write(purchase());
  assert.throws(() => s.write(request(device, "big", 50000, epoch, "eligible", 2)), /smaller/);
  assert.equal(s.book().lots.get("cash")?.spent, 0);
  assert.equal(s.run(request(device, "fits", 30000, epoch, "eligible", 2))?.customer, 0);
}

function cadence() {
  // Captured before individual-1. The old annual-to-monthly change must still replay.
  const legacy = replay(
    JSON.parse(readFileSync("tests/fixtures/ledger-before-policy.json", "utf8")),
  );
  assert.equal(legacy.book.term?.id, "higher");
  const next = event.parse({
    version: "ledger-1",
    rules: "individual-1",
    actor: "fixture",
    at: epoch + 1001,
    id: "fund",
    input: purchase(),
  });
  apply(legacy.book, next);
  assert.throws(() => apply(legacy.book, { ...next, rules: undefined }), /rules/);
  const s = simulation("Plus");
  const upgrade = { ...term("Pro", epoch + 1000), term: "higher", months: 1 };
  assert.throws(() => s.write(upgrade, epoch + 1000), /cadence/);
  const end = anniversary(epoch, 12);
  s.write({ ...upgrade, anchor: end }, end);
  assert.equal(s.book().term?.plan, "Pro");
  const renew = anniversary(end, 1);
  s.write({ type: "renew", term: "higher", months: 12 }, renew);
  assert.throws(
    () => s.write({ ...upgrade, anchor: renew + 1, plan: "Ultra", term: "other" }, renew + 1),
    /cadence/,
  );
  const t = simulation("One");
  t.write({ type: "renew", term: "start", months: 1 }, end);
  t.write({ ...term("One", end + 1), term: "annual" }, end + 1);
  assert.equal(t.book().term?.months, 12);
}
function filing() {
  const cutoff = epoch + 168 * 3600000;
  for (const delta of [-1000, 0, 1000]) {
    const s = simulation();
    s.write(purchase());
    const claim = { lot: "cash", claim: "refund" };
    const file = () => s.write({ type: "file", ...claim }, cutoff + delta);
    if (delta >= 0) assert.throws(file);
    else {
      file();
      s.write({ type: "refund", ...claim, reference: "verified" }, cutoff + day);
      assert.equal(s.book().lots.get("cash")?.refunded, "verified");
    }
  }
}

function signalTiming() {
  for (const [outcome, cost, expected] of [
    ["success", 100000, [-1, -1]],
    ["cancelled", 100000, [-1, -1]],
    ["failure", 100000, [25, 50]],
    ["failure", 50000, [25, -1]],
  ] as const) {
    const s = simulation("Max");
    const first = [-1, -1];
    for (let i = 0; i <= 10; i++) {
      const at = epoch + 5000 * i;
      const r = { ...request(device, `job-${i}`, cost, at), series: "job" };
      s.write(r, at);
      s.write(dispatch(r), at);
      const last = s.rows.at(-1);
      assert.ok(last);
      const view = JSON.parse(last.result).observation;
      if (view.sensitive.candidate && first[0] === -1) first[0] = i * 5;
      if (view.selective.candidate && first[1] === -1) first[1] = i * 5;
      s.write({ ...settle(r), outcome }, at);
    }
    assert.deepEqual(first, expected);
    assert.equal(s.book().incident, null);
  }
}
function observationBounds() {
  for (const [profile, calls, unitCost] of [
    ["sensitive", 5, 50000],
    ["selective", 10, 100000],
  ] as const) {
    for (const delta of [-1, 0]) {
      const s = simulation("Max");
      for (let i = 0; i < calls; i++) {
        const r = {
          ...request(device, `edge-${i}`, unitCost + (i === 0 ? delta : 0)),
          series: "edge",
        };
        s.write(r);
        s.write(dispatch(r));
        if (i === calls - 1) {
          const pending = observe(s.book(), "edge", epoch);
          assert.equal(pending[profile]?.candidate, false);
          assert.equal(pending.account.held, unitCost);
          assert.equal(pending[profile]?.attempts, calls - 1);
          assert.equal(pending[profile]?.cost, (calls - 1) * unitCost + delta);
        }
        s.write({ ...settle(r), outcome: "failure" });
      }
      const view = observe(s.book(), "edge", epoch);
      assert.equal(view[profile]?.cost, calls * unitCost + delta);
      assert.equal(view[profile]?.candidate, delta === 0);
      assert.equal(s.book().incident, null);
    }
  }
  const s = simulation("Max");
  const r = { ...request(device, "one", 1000000), series: "expensive" };
  s.write(r);
  s.write(dispatch(r));
  s.write({ ...settle(r), outcome: "failure" });
  const view = observe(s.book(), "expensive", epoch);
  assert.equal(view.sensitive?.candidate, false);
  assert.equal(view.selective?.candidate, false);
}

function comparisons() {
  const start = Date.UTC(2026, 10, 1, 23, 59, 59);
  for (const outcome of ["success", "failure", "cancelled"] as const) {
    const s = simulation("Max", start);
    for (let i = 0; i < 10; i++) {
      const r = {
        ...request(i % 2 ? device : crypto.randomUUID(), `call-${i}`, 100000, start),
        series: "sequence",
      };
      s.write(r);
      s.write(dispatch(r));
      s.write({ ...settle(r), outcome });
      const view = observe(s.book(), "sequence", start);
      assert.equal(view.sensitive?.candidate, outcome === "failure" && i >= 4);
      assert.equal(view.selective?.candidate, outcome === "failure" && i >= 9);
    }
    const at = start + 1000;
    const next = { ...request(device, "next", 100000, at), series: "sequence" };
    s.write(next, at);
    s.write(dispatch(next), at);
    const last = s.rows.at(-1);
    assert.ok(last);
    const observed = JSON.parse(last.result).observation;
    assert.equal(observed.sensitive.cost, 1000000);
    assert.deepEqual(observed.account, { confirmed: 0, held: 100000, total: 100000 });
    assert.equal(observed.selective.candidate, outcome === "failure");
    assert.equal(s.book().incident, null);
    assert.equal(observe(s.book(), "unrelated", at).sensitive?.cost, 0);
    assert.equal(observe(s.book(), "sequence", start + 59999).sensitive?.attempts, 10);
    assert.equal(observe(s.book(), "sequence", start + 60000).sensitive?.attempts, 0);
    assert.equal(observe(s.book(), "sequence", start + 120000).selective?.attempts, 0);
  }
  const s = simulation("Max");
  s.run(request(device, "unrelated", 29700));
  const evidence: string[] = [];
  for (const id of ["one", "two", "three"]) {
    const r = { ...request(device, id, 100), series: "same" };
    s.run(r);
    evidence.push(r.attempt);
  }
  const observed = observe(s.book(), "same", epoch);
  assert.equal(observed.account.total, 30000);
  assert.equal(observed.sensitive?.cost, 300);
  assert.throws(
    () =>
      s.write({
        type: "isolate",
        profile: "runaway-fixture-1",
        incident: crypto.randomUUID(),
        loop: "same",
        evidence,
      }),
    /exposure/,
  );
}
export function individualSuite() {
  transitionHistory();
  activation();
  precision();
  integrity();
  legacyRenewal();
  renewalBoundary();
  pendingClock();
  exactRates();
  funding();
  cadence();
  filing();
  signalTiming();
  observationBounds();
  comparisons();
}
