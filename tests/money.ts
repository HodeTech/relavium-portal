import assert from "node:assert/strict";
import { apply, type Entry, event, replay } from "../apps/api/src/ledger/journal.ts";
import { day, type Input, type Plan } from "../apps/api/src/ledger/model.ts";
import { anniversary, periods, shortMs, windows } from "../apps/api/src/ledger/windows.ts";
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
import { syntheticRate } from "./fixtures/rates.ts";

const device = crypto.randomUUID();
export function simulation(plan: Plan = "Free", start = epoch, legacy = false) {
  const rows: Entry[] = [];
  function book() {
    return replay(rows).book;
  }
  function write(input: unknown, at = start) {
    const b = book();
    const e = event.parse({
      version: "ledger-1",
      ...(legacy ? {} : { rules: "individual-1", guards: 2 }),
      at,
      id: `event-${rows.length}`,
      actor: input && typeof input === "object" && "device" in input ? input.device : "fixture",
      input,
    });
    const result = JSON.stringify(apply(b, e));
    rows.push({ sequence: b.seq, body: JSON.stringify(e), result });
  }
  function run(r: Input<"reserve">, at = start) {
    write(r, at);
    write(dispatch(r), at);
    write({ ...settle(r), actual: r.maximum }, at);
    return book().attempts.get(r.attempt)?.actual;
  }
  write(term(plan, start));
  return {
    book,
    write,
    run,
    rows,
    switchRules: () => {
      legacy = false;
    },
  };
}
function prices() {
  const s = simulation("Max");
  const r = request(device, "rates", 128000);
  r.route.rates = [syntheticRate(1, 1, epoch + 1), syntheticRate(2, epoch + 1)];
  assert.equal(s.run(r)?.provider, 128000);
  const v = { ...r, attempt: "second", operation: "second" };
  assert.equal(s.run(v, epoch + 1)?.provider, 256000);
  const long = {
    ...v,
    attempt: "third",
    operation: "third",
    maximum: { ...v.maximum, input: 128001 },
  };
  assert.equal(s.run(long, epoch + 2)?.provider, 512004);
  const cached = request(device, "hit", 10);
  cached.route.deployment = "cache";
  cached.maximum = {
    input: 10,
    cacheRead: 15,
    cacheWrite: 3,
    output: 2,
    reasoning: 4,
    tool: 1,
    media: 2,
  };
  assert.throws(() => s.write(cached, epoch + 2), /cache/);
  cached.cache = "on";
  assert.throws(() => s.write(cached, epoch + 2), /cache/);
  cached.route.cacheAllowed = true;
  const result = s.run(cached, epoch + 2);
  assert.equal(result?.provider, 62);
  assert.equal(result?.reference, 112);
  assert.equal(s.book().attempts.get(r.attempt)?.actual?.provider, 128000);
  for (const rates of [[], [syntheticRate(), syntheticRate(2)], [syntheticRate(1, 1, epoch)]]) {
    assert.throws(() =>
      s.write({ ...request(device, "bad", 1), route: { ...r.route, rates } }, epoch + 2),
    );
  }
  assert.throws(() => s.write({ ...settle(r), price: 0 }, epoch + 2));
  const corrupt = structuredClone(s.rows);
  corrupt.splice(1, 1);
  assert.throws(() => replay(corrupt), /history/);
}
function clocks() {
  const leap = Date.UTC(2024, 1, 29, 9);
  assert.equal(anniversary(epoch, 1), leap);
  assert.equal(anniversary(epoch, 2), Date.UTC(2024, 2, 31, 9));
  for (const [plan, expected] of [
    ["Free", [500000, 125000, 18750]],
    ["Plus", [10000000, 3500000, 875000]],
    ["One", [5000000, 1500000, 300000]],
    ["Pro", [25000000, 10000000, 3500000]],
    ["Ultra", [50000000, 25000000, null]],
    ["Max", [100000000, null, null]],
  ] as const) {
    const s = simulation(plan);
    const w = windows(s.book(), epoch);
    assert.deepEqual([w.monthly.limit, w.weekly?.limit ?? null, w.five?.limit ?? null], expected);
    s.run(request(device, "week", 123, leap - 1), leap - 1);
    const next = windows(s.book(), leap);
    assert.equal(next.monthly.used, 0);
    assert.equal(next.weekly?.used ?? null, plan === "Max" ? null : 123);
    assert.equal(next.five?.used ?? null, expected[2] ? 123 : null);
    assert.equal(windows(s.book(), leap + 60 * day).weekly?.used ?? 0, 0);
    if (plan !== "Free") assert.throws(() => windows(s.book(), anniversary(epoch, 12)), /term/);
  }
  const s = simulation("Plus");
  const r = request(device, "fail", 5);
  s.write(r);
  s.write(dispatch(r));
  s.write({ ...settle(r, 0), outcome: "failure" });
  assert.equal(windows(s.book(), epoch).five?.reset, epoch + shortMs);
  const at = epoch + 3 * 3600000;
  s.write({ type: "pause", term: "start", free: "free" }, at);
  s.run(request(device, "free", 100, at), at);
  s.write({ type: "restore", term: "start" }, at + 2 * day);
  const restored = windows(s.book(), at + 2 * day);
  assert.equal(restored.five?.reset, epoch + 2 * day + shortMs);
  assert.equal(restored.monthly.used, 0);
  assert.equal(restored.weekly?.reset, epoch + 9 * day);
  const boundary = epoch + shortMs + 2 * day;
  const q = request(device, "queued", 10, boundary - 1);
  s.write(q, boundary - 1);
  s.write(dispatch(q), boundary);
  s.write(settle(q), boundary);
  assert.equal(windows(s.book(), boundary).five?.reset, boundary + shortMs);
}
function lots() {
  for (const source of ["promotion", "goodwill"] as const) {
    const s = simulation();
    s.write(purchase());
    s.write(grant("gift", source, 30));
    s.run(request(device, "included", 18750));
    const a = s.run(request(device, "grant", 5000000));
    assert.deepEqual(a?.parts, [{ lot: "gift", amount: 120000000 }]);
    assert.throws(() => s.write(request(device, "more", 1)), /consent/);
    assert.equal(s.run(request(device, "back", 1, epoch + shortMs), epoch + shortMs)?.customer, 0);
  }
  const x = simulation();
  x.write(grant("a", "goodwill", 30, "8.000000"));
  x.write(grant("b", "promotion", 7, "3.000000"));
  x.write(purchase());
  x.write(enable);
  x.run(request(device, "empty", 18750, epoch, "eligible", 2));
  const charged = x.run(request(device, "mixed", 5000000, epoch, "eligible", 2));
  assert.deepEqual(charged?.parts, [
    { lot: "b", amount: 30000000 },
    { lot: "a", amount: 80000000 },
    { lot: "cash", amount: 10000000 },
  ]);
  assert.equal(periods(x.book(), epoch).daily.paid, 10000000);
  const fix = {
    type: "correct",
    lot: "cash",
    attempt: "mixed-first",
    reason: "meter-error",
    verifiedOvercharge: "1.000000",
    amountUSD: "1.000000",
  };
  x.write(fix);
  x.write(fix);
  assert.throws(() => x.write({ ...fix, amountUSD: "0.500000" }));
  assert.equal(x.book().lots.get("cash")?.restored, 10000000);
  assert.throws(() => x.write({ type: "file", lot: "cash", claim: "case" }), /consumed/);
  assert.throws(() => x.write({ type: "file", lot: "a", claim: "case" }), /lot/);
  const y = simulation();
  y.write(grant("early", "promotion", 8));
  y.write(grant("late", "goodwill", 7), epoch + day);
  y.run(request(device, "limit", 18750, epoch + day), epoch + day);
  assert.equal(y.run(request(device, "tie", 1, epoch + day), epoch + day)?.parts[0]?.lot, "early");
  assert.equal(y.book().lots.get("early")?.spent, 24);
  y.run(request(device, "expired", 18750, epoch + 9 * day), epoch + 9 * day);
  assert.throws(
    () => y.write(request(device, "no", 1, epoch + 9 * day), epoch + 9 * day),
    /insufficient/,
  );
}
function refunds() {
  for (const result of ["abort", "void", "unused", "consumed", "pending"]) {
    const s = simulation();
    // At 24 customer units per provider micro-USD, 40 grant units leave
    // exactly $8 reserved and $2 consumed on the purchase after partial use.
    s.run(request(device, "included", 18750));
    s.write(grant("first", "goodwill", 30, "0.000004"));
    s.write(purchase("old", "20.000000"));
    s.write(enable);
    s.write(purchase("new", "20.000000", epoch + 1), epoch + 1);
    const r = request(device, "hold", 3333335, epoch + 1, "eligible", 2);
    s.write(r, epoch + 1);
    assert.deepEqual(s.book().attempts.get(r.attempt)?.parts, [
      { lot: "first", amount: 40 },
      { lot: "old", amount: 80000000 },
    ]);
    if (result !== "abort") s.write(dispatch(r), epoch + 1);
    const claim = { lot: "old", claim: "file" };
    const filed = epoch + 7 * day - 1000;
    s.write({ type: "file", ...claim }, filed);
    const refund = { type: "refund", ...claim, reference: "refund" };
    assert.throws(() => s.write(refund, filed));
    if (result === "abort" || result === "void" || result === "unused") {
      if (result === "abort") s.write({ type: "cancel", ...target(r) }, filed + 2000);
      else if (result === "void")
        s.write({ type: "void", ...target(r), proof: "not-sent" }, filed + 2000);
      else s.write(settle(r, 0), filed + 2000);
      s.write(refund, epoch + 8 * day);
      s.write(refund, epoch + 8 * day);
      assert.throws(() => s.write({ ...refund, reference: "again" }, epoch + 8 * day));
    } else {
      if (result === "consumed") {
        s.write(settle(r, 833335), filed + 2000);
        const old = s.book().lots.get("old");
        assert.ok(old);
        assert.equal(old.amount - old.spent, 180000000);
        assert.equal(old.claim, undefined);
      } else {
        assert.equal(s.book().lots.get("old")?.claim, claim.claim);
      }
      assert.throws(() => s.write(refund, epoch + 8 * day));
    }
  }
}
function regressions() {
  const s = simulation();
  s.write(purchase());
  s.write(enable);
  const r = request(device, "intent", 1, epoch, "eligible", 2);
  assert.throws(() => s.write({ ...r, cache: "on" }), /cache/);
  s.write(r);
  s.write(dispatch(r));
  s.write({ type: "void", ...target(r), proof: "abort" });
  assert.throws(
    () =>
      s.write({
        ...r,
        attempt: "retry",
        replaces: r.attempt,
        route: { ...r.route, mode: "manual", model: "paid" },
      }),
    /intent/,
  );
  const retry = { ...r, attempt: "retry", replaces: r.attempt };
  for (const route of [
    { ...r.route, release: 2 },
    { ...r.route, freeUnavailable: true },
  ])
    assert.throws(() => s.write({ ...retry, route }), /intent/);
  assert.throws(() => s.write({ ...retry, device: crypto.randomUUID() }), /replacement/);
  assert.throws(() => s.write({ ...retry, expires: r.expires + 1 }), /expired/);
  s.write(retry);
  s.write(dispatch(retry));
  assert.throws(() => s.write({ type: "void", ...target(retry), proof: "abort" }));
  s.write({ type: "void", ...target(retry), proof: "abort-retry" });
  assert.throws(
    () => s.write({ ...retry, attempt: "third", replaces: retry.attempt }),
    /replacement/,
  );
  const cash = request(device, "micro", 1, epoch, "manual", 2);
  s.run(cash);
  s.write({
    type: "correct",
    reason: "meter-error",
    lot: "cash",
    attempt: cash.attempt,
    verifiedOvercharge: "0.0000024",
    amountUSD: "0.0000024",
  });
  assert.equal(s.book().lots.get("cash")?.restored, 24);
  const plans = simulation("Plus");
  const month = anniversary(epoch, 12);
  plans.run(request(device, "end", 875000, month - 1), month - 1);
  assert.throws(() => plans.write({ ...term("Plus", month), term: "reset" }, month));
  plans.write({ type: "renew", term: "start", months: 1 }, month);
  assert.equal(windows(plans.book(), month).weekly?.used, 875000);
  assert.equal(windows(plans.book(), month).monthly.used, 0);
  const later = anniversary(epoch, 13);
  plans.write({ type: "renew", term: "start", months: 1 }, later);
  assert.equal(windows(plans.book(), later).weekly?.reset, epoch + 399 * day);
  const t = simulation();
  t.run(request(device, "first", 1));
  const last = request(device, "last", 1, epoch + shortMs - 1);
  t.write(last, epoch + shortMs - 1);
  t.write(dispatch(last), epoch + shortMs - 1);
  t.run(request(device, "fresh", 1, epoch + shortMs), epoch + shortMs);
  t.write(settle(last), epoch + shortMs + 1);
  const w = windows(t.book(), epoch + shortMs + 1);
  assert.equal(w.five?.used, 1);
  assert.equal(w.monthly.used, 3);
}
export function examples() {
  regressions();
  const x = simulation();
  x.write(purchase());
  x.write(enable);
  const inc = request(device, "inc", 18750, epoch, "eligible", 2);
  x.write(inc);
  x.write({ type: "policy", expected: 2, change: { control: "daily", capUSD: "3.000000" } });
  x.write(dispatch(inc));
  x.write(settle(inc));
  x.write(grant("gift", "promotion", 7, "1.000000"));
  const gift = request(device, "gift", 10, epoch, "eligible", 3);
  x.write(gift);
  x.write({ type: "policy", expected: 3, change: { control: "daily", capUSD: null } });
  x.write(dispatch(gift));
  x.write(settle(gift));
  const cash = request(device, "cash", 10, epoch, "manual", 4);
  x.write(cash);
  x.write({ type: "policy", expected: 4, change: { control: "extra", enabled: false } });
  assert.throws(() => x.write(dispatch(cash)), /policy/);
  x.write({ type: "policy", expected: 5, change: { control: "extra", enabled: true } });
  assert.throws(() => x.write(dispatch(cash)), /policy/);
  prices();
  clocks();
  lots();
  refunds();
}
