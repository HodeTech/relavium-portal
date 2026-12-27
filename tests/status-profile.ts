import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { empty, type Traffic, traffic } from "../packages/contracts/src/index.ts";
import { Exporter, Minute } from "../packages/operations/src/index.ts";
import { incidentReview } from "../packages/operations/src/status.ts";
import { example } from "../packages/ui/src/status-model.ts";
import { environment } from "./environment.ts";

const { socket } = environment();
const start = Date.UTC(2026, 11, 1, 10);
const step = 60000;
const series = ["family-a-stream", "family-b-stream"] as const;

// An explicit second fixture namespace. Never replace the pilot-1 writer or install a transport.
function review(value: Traffic, family: (typeof series)[number]) {
  const sample = traffic.parse(value);
  return {
    ...sample,
    id: `review-${family}-${Date.parse(sample.start)}`,
    producer: "portal-review-export",
    series: family,
    map: "review-map-one",
    release: "review-portal-one",
  };
}

let now = start;
const events: ReturnType<typeof review>[] = [];
let legacy: Traffic | undefined;
const diagnostics: ReturnType<Minute["close"]>["internal"][] = [];
for (let i = 0; i <= 8; i++) {
  // No collection at minute seven. Silence must not be filled with empty counters.
  if (i === 7) continue;
  const at = start + step * i;
  now = at + step;
  for (const family of series) {
    const collector = new Minute(at);
    if (i === 8) collector.invalidate();
    let count = i < 5 ? 20 : 0;
    if (i === 5) count = 23;
    for (let j = 0; j < count; j++) {
      let outcome = family === "family-a-stream" && i < 2 ? "supplier" : "ok";
      if (i === 5 && j >= 19) outcome = ["uncertain", "limit", "limit", "balance"][j - 19] ?? "";
      const sample = {
        scope: "owner-a",
        operation: `call-${j}`,
        attempt: `first-${family}-${i}-${j}`,
        result: outcome,
        ended: at + 1200,
        queueMs: 13,
        durationMs: 900,
        ...(j < 20 ? { firstMs: 700 } : {}),
      };
      assert.ok(collector.observe(sample));
      assert.ok(!collector.observe(sample));
    }
    const { observation, internal } = collector.close(now, {
      reservationAgeMs: 0,
      paymentLagMs: 0,
      releaseDrift: false,
    });
    if (i < 2) diagnostics.push(internal);
    const exporter = new Exporter(
      () => now,
      async (event) => {
        legacy ??= event;
        events.push(review(event, family));
        return { id: event.id, state: "stored" };
      },
    );
    assert.ok(exporter.enqueue(observation));
    await exporter.tick();
    assert.deepEqual(exporter.status(), { buffered: 0, lost: 0, quarantined: null });
  }
}
assert.ok(legacy);
assert.ok(traffic.safeParse(legacy).success);
assert.equal(events.length, 16);
assert.equal(new Set(events.map((e) => e.id)).size, 16);
assert.deepEqual([...new Set(events.map((e) => e.series))], ["family-a-stream", "family-b-stream"]);
for (const family of series) {
  const seriesEvents = events.filter((event) => event.series === family);
  assert.deepEqual(
    seriesEvents.map((event) => (Date.parse(event.start) - start) / step),
    [0, 1, 2, 3, 4, 5, 6, 8],
  );
  for (const [index, event] of seriesEvents.entries()) {
    assert.equal(event.id, `review-${family}-${Date.parse(event.start)}`);
    assert.equal(event.producer, "portal-review-export");
    assert.equal(event.map, "review-map-one");
    assert.equal(event.release, "review-portal-one");
    for (const label of ["producer", "map", "release", "series"] as const)
      assert.ok(!traffic.safeParse({ ...legacy, [label]: event[label] }).success);
    const totals = empty();
    if (index < 5) totals[family === "family-a-stream" && index < 2 ? "supplier" : "ok"] = 20;
    if (index === 5) Object.assign(totals, { ok: 19, uncertain: 1, limit: 2, balance: 1 });
    assert.equal(event.complete, index !== 7);
    assert.deepEqual(event.counts, totals);
  }
}
for (const event of events) {
  assert.ok(!traffic.safeParse(event).success);
  assert.ok(
    !/owner-a|call-|firstMs|queueMs|durationMs|paymentLag|releaseDrift/.test(JSON.stringify(event)),
  );
}
// The admission window includes its final millisecond and never extends on retry.
now = start + 86400000;
let attempts = 0;
const late = new Exporter(
  () => now,
  async () => {
    attempts++;
    return { status: 503 };
  },
);
assert.ok(late.enqueue(legacy));
await late.tick();
assert.equal(attempts, 1);
now++;
await late.tick();
assert.deepEqual(late.status(), { buffered: 0, lost: 1, quarantined: null });
assert.equal(late.enqueue(legacy), false);
assert.deepEqual(late.status(), { buffered: 0, lost: 2, quarantined: null });
assert.equal(attempts, 1);
// Use the same four private minutes as the A/B export. Only explicit, separate
// communications authority can attach an editorial notice to measured impact.
const [a, b, c, d] = diagnostics;
assert.ok(a && b && c && d);
const responder = Symbol("responder");
const staff = Symbol("support");
const editor = Symbol("communications");
let active = true;
const office = incidentReview(
  start,
  [
    { first: a, second: b },
    { first: c, second: d },
  ],
  "operational",
  (seat) => seat === responder,
  (seat) => active && seat === editor,
);
const readAt = start + 3 * step;
const begins = Date.UTC(2026, 11, 2, 3);
const ends = begins + 30 * step;
assert.equal(office.inspect(responder)?.[0].first.totals.supplier, 20);
const sampled = office.inspect(responder);
assert.ok(sampled);
Object.assign(sampled[0].first.totals, { supplier: 1 });
assert.equal(office.inspect(responder)?.[0].first.totals.supplier, 20);
assert.equal(office.inspect(editor), undefined);
assert.equal(office.inspect(staff), undefined);
for (const seat of [staff, responder]) {
  assert.equal(office.publish(seat, readAt), false);
  assert.equal(office.schedule(seat, begins, ends), false);
}
assert.equal(office.read(readAt).incident, undefined);
assert.equal(office.read(readAt).components.first, "down");
assert.equal(office.publish(editor, start + step), false);
assert.equal(office.publish(editor, start + 5 * step), false);
assert.equal(office.publish(editor, readAt), true);
assert.equal(office.publish(editor, readAt), false);
active = false;
assert.equal(office.schedule(editor, begins, ends), false);
active = true;
assert.equal(office.schedule(editor, ends, begins), false);
assert.equal(office.schedule(editor, begins, ends), true);
assert.deepEqual(office.read(readAt), example);
assert.equal(office.read(start + 5 * step - 1).components.first, "down");
const expired = office.read(start + 5 * step);
assert.deepEqual(Object.values(expired.components), Array(4).fill("unknown"));
assert.equal(expired.incident, undefined);
assert.equal(expired.maintenance, undefined);
const inconsistent = incidentReview(
  start,
  [
    { first: a, second: b },
    { first: d, second: c },
  ],
  "unknown",
  () => false,
  (seat) => seat === editor,
);
assert.equal(inconsistent.publish(editor, readAt), false);
assert.deepEqual(Object.values(inconsistent.read(readAt).components), Array(4).fill("unknown"));

writeFileSync(join(socket, "vectors.json"), JSON.stringify({ legacy, events }), {
  flag: "wx",
  mode: 0o600,
});
console.log(
  "Portal review profile passed: two distinct families, 16 closed buckets, gap, replay and independent communication",
);
