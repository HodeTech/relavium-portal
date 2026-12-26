import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { allocation, exposure, portfolio } from "../apps/api/src/ledger/controls.ts";
import { apply } from "../apps/api/src/ledger/journal.ts";
import { type Command, day, empty, plans } from "../apps/api/src/ledger/model.ts";
import { project } from "../apps/api/src/ledger/projection.ts";
import { readLimits } from "../packages/contracts/src/limits.ts";
import {
  dispatch,
  enable,
  epoch,
  grant,
  purchase,
  request,
  settle,
  target,
  term,
} from "./fixtures/ledger.ts";
import { simulation } from "./money.ts";

const scope = "11111111-1111-4111-8111-111111111111",
  device = "22222222-2222-4222-8222-222222222222";
export function notices() {
  const s = simulation();
  s.run(request(device, "near", 15000));
  const near = project(s.book(), scope, epoch);
  s.run(request(device, "full", 3750));
  const full = project(s.book(), scope, epoch);
  return { near, full };
}
function inconsistentLimits() {
  const { near, full } = notices();
  const idle = { state: "first", reset: null, usedBps: 0, notice: null, pending: false };
  for (const windows of [
    { ...near.windows, monthly: idle },
    { ...near.windows, weekly: idle },
    { ...near.windows, weekly: null },
    { ...near.windows, five: null },
    { ...near.windows, monthly: null },
  ])
    assert.equal(readLimits({ ...near, windows }, scope), "unsupported");
  for (const next of ["purchased", "promotion", "goodwill", "mixed", "stop"])
    assert.equal(readLimits({ ...near, next }, scope), "unsupported");
  for (const extraReason of ["review", "expired", "order", "daily"])
    assert.equal(
      readLimits({ ...near, extra: true, extraReason, extraState: "blocked" }, scope),
      "unsupported",
    );
  const credit = (goodwill: number) => ({ ...full, balances: { ...full.balances, goodwill } });
  // A complete minimum charge is available at 24 parts, even with Extra Usage off.
  assert.deepEqual(readLimits(credit(23), scope), credit(23));
  assert.equal(readLimits(credit(24), scope), "unsupported");
  const funded = { ...credit(24), next: "goodwill", actions: ["continue"] };
  assert.deepEqual(readLimits(funded, scope), funded);
  assert.equal(readLimits({ ...funded, next: "promotion" }, scope), "unsupported");
}
function presentation() {
  const { near, full } = notices();
  assert.deepEqual({ near, full }, JSON.parse(readFileSync("docs/reference/usage-1.json", "utf8")));
  assert.equal(near.windows.five?.notice, 80);
  assert.equal(full.windows.five?.notice, 100);
  assert.equal(full.next, "stop");
  const small = simulation();
  small.run(request(device, "empty", 18750));
  small.write(enable);
  small.write(purchase("tiny", "0.000001"));
  assert.equal(project(small.book(), scope, epoch).next, "stop");
  small.write(purchase("more", "0.000001", epoch + 1), epoch + 1);
  small.write(purchase("last", "0.000001", epoch + 1), epoch + 1);
  assert.equal(project(small.book(), scope, epoch + 1).next, "purchased");
  const upgrade = simulation();
  const before = project(upgrade.book(), scope, epoch);
  upgrade.write({ ...term("Plus", epoch + 1), term: "upgrade" }, epoch + 1);
  const after = project(upgrade.book(), scope, epoch + 1);
  assert.deepEqual(readLimits(after, scope, before), after);
  assert.equal(project(small.book(), scope, epoch + 1).extraReason, null);
  assert.equal(readLimits({ ...full, actions: ["continue"] }, scope), "unsupported");
  const expired = project(simulation("Plus").book(), scope, Date.UTC(2025, 0, 31, 9));
  assert.equal(expired.active, false);
  assert.equal(expired.windows.monthly, null);
  assert.equal(
    readLimits(
      { ...near, asOf: near.asOf + 1, extra: true, extraState: "blocked", extraReason: "balance" },
      scope,
      near,
    ),
    "stale",
  );
  assert.equal(
    readLimits({ ...near, daily: { ...near.daily, reset: near.asOf + 10 } }, scope),
    "unsupported",
  );
  assert.equal(readLimits({ ...near, safety: "review" }, scope), "unsupported");
  assert.equal(full.extra, false);
  assert.equal(readLimits(near, scope, full), "stale");
  assert.equal(readLimits(full, crypto.randomUUID()), "denied");
  assert.equal(readLimits({ ...full, version: "pilot-2" }, scope), "unsupported");
  assert.equal(readLimits({ ...full, extra: true }, scope), "unsupported");
  assert.equal(JSON.stringify(full).includes("provider"), false);
  for (const plan of plans.options) {
    const b = simulation(plan).book(),
      v = project(b, scope, epoch);
    assert.equal(v.windows.weekly === null, plan === "Max");
    assert.equal(v.windows.five === null, plan === "Ultra" || plan === "Max");
    assert.equal(v.daily.remaining, null);
  }
}
function fundingPreview() {
  const s = simulation();
  s.write(enable);
  s.write(purchase("tiny", "0.000001"));
  s.write({ type: "policy", expected: 2, change: { control: "daily", capUSD: "0.000001" } });
  s.write(grant("gift", "goodwill", 1, "0.000002"));
  const at = epoch + day - 1000;
  s.run(request(device, "spent", 18750, at, "eligible", 3), at);
  const before = project(s.book(), scope, at);
  assert.equal(before.refreshAt, epoch + day);
  assert.equal(before.next, "mixed");
  assert.equal(before.extraState, "allowed");
  assert.equal(
    readLimits(
      { ...before, asOf: at + 1, balances: { ...before.balances, purchased: 40 } },
      scope,
      before,
    ),
    "stale",
  );
  const expired = project(s.book(), scope, epoch + day);
  assert.equal(expired.next, "stop");
  assert.deepEqual(readLimits(expired, scope, before), expired);
  assert.deepEqual(s.run(request(device, "split", 1, at, "eligible", 3), at)?.parts, [
    { lot: "gift", amount: 20 },
    { lot: "tiny", amount: 4 },
  ]);
  const u = simulation();
  const r = request(device, "unclear", 100);
  u.write(r);
  u.write(dispatch(r));
  const unknown = project(u.book(), scope, epoch);
  assert.deepEqual(unknown.lookup, { ...target(r), until: epoch + 18000000 });
  const later = project(u.book(), scope, epoch + 18000000);
  assert.deepEqual(readLimits(later, scope, unknown), later);
  assert.equal(later.lookup, null);
  assert.equal(later.windows.monthly?.pending, true);
  const across = simulation("Free", epoch);
  const midnight = before.daily.reset;
  const q = request(device, "roll", 1, midnight - 1000);
  across.write(q, midnight - 1000);
  across.write(dispatch(q), midnight - 1000);
  const previous = project(across.book(), scope, midnight - 1000);
  const current = project(across.book(), scope, midnight);
  assert.deepEqual(readLimits(current, scope, previous), current);
  assert.equal(
    readLimits(
      { ...current, lookup: { ...current.lookup, attempt: "different" } },
      scope,
      previous,
    ),
    "stale",
  );
  assert.equal(
    readLimits(
      {
        ...current,
        windows: { ...current.windows, weekly: { ...current.windows.weekly, usedBps: 71 } },
      },
      scope,
      previous,
    ),
    "stale",
  );
  assert.equal(
    readLimits({ ...before, next: "stop", actions: ["wait", "review-spending", "plan"] }, scope),
    "unsupported",
  );
  assert.equal(readLimits({ ...unknown, lookup: null }, scope), "unsupported");
  assert.deepEqual(readLimits(unknown, scope, unknown), unknown);
}
function permissions() {
  const s = simulation();
  s.write(enable);
  s.write(purchase());
  const policy = (change: object) =>
    s.write({ type: "policy", expected: s.book().policy.revision, change });
  const fallback = (monthlyUSD: string | null) =>
    policy({ control: "fallback", enabled: monthlyUSD !== null, monthlyUSD });
  const daily = (capUSD: string | null) => policy({ control: "daily", capUSD });
  const view = () => project(s.book(), scope, epoch);
  const alternative = () => request(device, "paid", 1000000, epoch, "fallback", view().revision);
  assert.throws(() => s.write(alternative()), /fallback/);
  fallback("3.000000");
  daily("5.000000");
  const partial = request(device, "portion", 18749, epoch, "eligible", view().revision);
  const last = request(device, "final", 1, epoch, "eligible", view().revision);
  s.write(partial);
  assert.equal(view().fallbackState, "allowed");
  s.write(last);
  assert.equal(view().next, "wait");
  assert.equal(view().fallbackReason, "pending");
  assert.equal(view().fallbackState, "blocked");
  assert.throws(() => s.write(alternative()), /fallback/);
  s.write({ type: "cancel", ...target(last) });
  assert.equal(view().fallbackState, "allowed");
  s.write({ type: "cancel", ...target(partial) });
  const no = alternative();
  no.route.freeUnavailable = false;
  assert.throws(() => s.write(no), /fallback/);
  const r = alternative();
  s.write(r);
  s.write(dispatch(r));
  assert.equal(view().daily.pending, 24000000);
  daily("1.000000");
  fallback("1.000000");
  assert.equal(view().fallbackState, "blocked");
  daily(null);
  fallback(null);
  assert.equal(view().daily.remaining, null);
  assert.equal(view().monthly.pending, 24000000);
  s.write(settle(r));
  assert.equal(view().daily.paid, 24000000);
  daily("4.800000");
  fallback("2.400000");
  assert.equal(view().monthly.remaining, 0);
  s.run(request(device, "manual", 1000000, epoch, "manual", view().revision));
  assert.equal(view().daily.remaining, 0);
  assert.equal(view().monthly.paid, 24000000);
  s.write(purchase("another"));
  assert.equal(view().extraState, "blocked");
  assert.equal(view().windows.five?.reset, null);
  assert.equal(project(s.book(), scope, epoch + day).daily.paid, 0);
  assert.equal(project(s.book(), scope, epoch + day).monthly.paid, 0);
  s.run(request(device, "included", 15000, epoch, "eligible", view().revision));
  assert.equal(view().windows.five?.notice, 80);
  s.write({ ...term("Plus"), term: "paid" });
  assert.equal(view().fallbackReason, "plan");
  assert.throws(() => fallback("5.000000"), /fallback/);
  fallback(null);
  s.write({ type: "pause", term: "paid", free: "back" });
  assert.equal(view().fallback, false);
  assert.equal(view().monthly.limitUSD, null);
}
function behavior() {
  const s = simulation("Max"),
    evidence: string[] = [];
  for (const i of [1, 2, 3]) {
    const r = request(device, `loop-${i}`, 10000);
    r.series = "task";
    s.write(r);
    s.write(dispatch(r));
    s.write({ type: "sent", ...target(r) });
    if (i !== 3) s.write(settle(r));
    evidence.push(r.attempt);
  }
  assert.deepEqual(exposure(s.book(), epoch), { confirmed: 20000, held: 10000, total: 30000 });
  const c = {
    type: "isolate",
    profile: "runaway-fixture-1",
    incident: crypto.randomUUID(),
    loop: "task",
    evidence,
  };
  assert.throws(() => s.write({ ...c, loop: "other" }), /evidence/);
  assert.equal(project(s.book(), scope, epoch).next, "included");
  const queued = { ...request(device, "queued", 1), series: "task" };
  s.write(queued);
  const unrelated = { ...request(device, "other-series", 1), series: "separate" };
  s.write(unrelated);
  const separate = simulation("Max");
  s.write(c);
  assert.equal(separate.run(request(device, "unrelated", 1))?.customer, 0);
  assert.equal(project(s.book(), scope, epoch).fallback, false);
  assert.throws(
    () => s.write({ type: "release", incident: c.incident, reason: "loop-stopped" }),
    /queued/,
  );
  s.write({ type: "cancel", ...target(queued) });
  const next = request(device, "next", 1, epoch + day);
  assert.throws(() => s.write(next, epoch + day), /review/);
  const v = project(s.book(), scope, epoch + day);
  assert.equal(v.safety, "review");
  assert.deepEqual(v.actions, ["support"]);
  assert.equal(exposure(s.book(), epoch + day).held, 10001);
  const close = { type: "release", incident: c.incident, reason: "loop-stopped" };
  assert.throws(() => s.write(close, epoch + day), /queued/);
  s.write(settle(request(device, "loop-3", 10000)), epoch + day);
  s.write(close, epoch + day);
  s.run(next, epoch + day);
  assert.equal(project(s.book(), scope, epoch + day).safety, "clear");
}
function freeSpending(start: number, cost: number) {
  let total = 0;
  const b = empty();
  const write = (input: Command, at: number) =>
    apply(b, {
      input,
      actor: device,
      version: "ledger-1",
      rules: "individual-1",
      guards: 2,
      at,
      id: `e-${b.seq}`,
    });
  write(term("Free", start), start);
  for (let week = 0; week < 4; week++) {
    let left = cost / 4;
    let d = 0;
    while (left > 0) {
      const at = start + (week * 7 + d) * day,
        amount = Math.min(18750, left);
      const r = request(device, `call-${week}-${d}`, amount, at);
      write(r, at);
      write(dispatch(r), at);
      write(settle(r), at);
      const a = b.attempts.get(r.attempt);
      assert.ok(a);
      const line = allocation(b, a);
      assert.ok(line);
      total += line.free;
      left -= amount;
      d++;
    }
  }
  return total;
}
function portfolioCheck() {
  const start = Date.UTC(2024, 0, 1);
  const sums = { free: 0, subscription: 0, goodwill: 0, promotion: 0, purchased: 0 };
  // Distinct synthetic accounts each spend in four weeks. Use the real reducer.
  for (const cost of [200000, 500000]) {
    sums.free = 0;
    for (let i = 0; i < 2500; i++) {
      sums.free += freeSpending(start, cost);
      if (i === 1999 && cost === 200000)
        assert.equal(portfolio(sums, start + 28 * day).alert, "approaching");
    }
    const view = portfolio(sums, start + 28 * day);
    assert.equal(view.sums.free / view.partsPerUSD, cost === 200000 ? 500 : 1250);
    assert.equal(view.alert, cost === 200000 ? "reached" : "exceeded");
    assert.equal(view.projected, Math.round((view.sums.free * 31) / 28));
    assert.equal(portfolio(sums, start + day).projected, view.sums.free * 31);
  }
  const existing = simulation("Free", start);
  existing.run(request(device, "after", 1, start), start);
  assert.equal(project(existing.book(), scope, start).next, "included");
  assert.equal(project(simulation("Free", start).book(), scope, start).next, "included");
}
export function limitsSuite() {
  inconsistentLimits();
  presentation();
  fundingPreview();
  permissions();
  behavior();
  portfolioCheck();
}
