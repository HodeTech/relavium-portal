// Executed only inside the pinned disposable UptimeFinch archive. No network listener.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

globalThis.fetch = () => {
  throw new Error("External transport disabled");
};
const { createConfig } = await import("./src/config.ts");
const { validateObservationV1, validatePublicStatusV1 } = await import("./src/domain/contracts.ts");
const { syntheticRelavium, withdrawRelaviumFamilyB } = await import(
  "./src/integrations/relavium.ts"
);
const { randomToken } = await import("./src/lib/crypto.ts");
const { createRuntime } = await import("./src/runtime.ts");
const { PublishedBindings } = await import("./src/services/bindings.ts");
const { LocalRunner } = await import("./src/services/local-runner.ts");
const { createIngestApp } = await import("./src/web/ingest.ts");
const { createPublicApp } = await import("./src/web/public.ts");
const lateStatus = Number(process.argv[2]);
assert.ok([202, 422].includes(lateStatus));
const { events, legacy } = JSON.parse(readFileSync("../vectors.json", "utf8"));
const start = Date.UTC(2026, 11, 1, 10);
const step = 60000;
let now = start - step;
const config = createConfig({
  dataDir: resolve("../data"),
  clock: () => now,
  secret: randomToken(),
});
const runtime = createRuntime(config);
try {
  const setup = syntheticRelavium(runtime.registry, runtime.intake, start);
  assert.equal(setup.scope.envId, "relavium-review");
  const ingest = createIngestApp(config, runtime.intake);
  const reader = createPublicApp(
    config,
    new PublishedBindings(config.publicBindingsDir, config.clock),
  );
  const grant = await runtime.intake.token(setup.credentials.exporter);
  const probes = [];
  for (const item of setup.registrations.filter((row) => row.series === "gateway-readiness")) {
    probes.push({
      runner: new LocalRunner(item),
      grant: await runtime.intake.token(setup.credentials[item.region]),
    });
  }
  assert.equal(probes.length, 2);
  async function submit(event, expected, identity = grant) {
    const response = await ingest.request(`http://${config.serviceHost}/v1/observations`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${identity}`,
        "content-type": "application/json",
        "idempotency-key": event.id,
      },
      body: JSON.stringify(event),
    });
    assert.equal(response.status, expected);
    if (expected < 300) {
      assert.deepEqual(await response.json(), {
        id: event.id,
        state: expected === 202 ? "stored" : "duplicate",
      });
    } else {
      const body = await response.text();
      assert.ok(Buffer.byteLength(body) <= 128);
      const failure = JSON.parse(body);
      assert.deepEqual(new Set(Object.keys(failure)), new Set(["error", "reference"]));
      assert.match(failure.error, /^(auth|scope|invalid|map|version|conflict|expired)$/);
      assert.match(failure.reference, /^ref-[a-f\d]{10}$/);
      assert.ok(
        !body.includes(identity) && !body.includes(event.id) && !body.includes("synthetic"),
      );
      return failure.error;
    }
  }
  async function readStates(lang) {
    const response = await reader.request(
      `http://relavium-review.localhost/v1/status?lang=${lang}`,
    );
    assert.equal(response.status, 200);
    const page = await response.json();
    validatePublicStatusV1(page);
    assert.equal(response.headers.get("content-language"), lang);
    assert.equal(page.lang, lang);
    assert.equal(
      page.components.find((c) => c.key === "family-a")?.label,
      lang === "tr" ? "A Ailesi" : "Family A",
    );
    assert.doesNotMatch(
      JSON.stringify(page),
      /portal-review-export|family-[ab]-stream|review-map-(one|two)|review-portal-one|counts|owner-a/,
    );
    const states = new Map(page.components.map((c) => [c.key, c.state]));
    assert.deepEqual(page.notices, []);
    return states;
  }
  const chart = [];
  for (let tick = 0; tick <= 10; tick++) {
    const slot = start + tick * step;
    now = slot + 6000;
    for (const { runner, grant } of probes) {
      const event = runner.sample(slot, {
        result: "pass",
        observedAt: slot + 4000,
        durationMs: 200,
        selfTest: true,
        clockOffsetMs: 0,
      });
      await submit(event, 202, grant);
    }
    if (tick === 1) {
      validateObservationV1(legacy, { nowMs: now });
      await submit(legacy, 403);
      const first = events[0];
      await submit({ ...first, schema: "2.0" }, 422);
      await submit({ ...first, map: "other" }, 422);
      await submit({ ...first, private: "synthetic" }, 422);
      await submit(first, 403, probes[0].grant);
    }
    for (const event of events.filter((event) => Date.parse(event.observed) === slot)) {
      await submit(event, 202);
      await submit(event, 200);
      await submit({ ...event, id: `${event.id}-other` }, 409);
      if (event === events[0]) await submit({ ...event, counts: { ...event.counts, ok: 1 } }, 409);
    }
    if (runtime.evaluator.run(setup.scope.envId).finalized === 0) continue;
    runtime.projector.publish(setup.scope);
    for (const lang of ["en", "tr"]) {
      const states = await readStates(lang);
      assert.equal(states.get("gateway"), "operational");
      if (tick <= 6) assert.equal(states.get("family-b"), "operational");
      assert.equal(states.get("billing"), "unknown");
      assert.equal(states.get("streaming"), "unknown");
      assert.equal(states.get("image-jobs"), "unknown");

      if (lang === "en") chart.push(states.get("family-a"));
      else assert.equal(states.get("family-a"), chart.at(-1));
    }
    if (tick === 6) {
      const prior = events.find(
        (event) =>
          event.series === "family-a-stream" && Date.parse(event.start) === start + 3 * step,
      );
      assert.ok(prior);
      const revision = {
        ...prior,
        id: "revised-slot-three",
        revision: 2,
        replaces: prior.id,
        counts: events[0].counts,
      };
      await submit(revision, 202);
      assert.equal(runtime.evaluator.run(setup.scope.envId).revised, 1);
      runtime.projector.publish(setup.scope);
      for (const lang of ["en", "tr"])
        assert.equal((await readStates(lang)).get("family-a"), "operational");
    }
  }
  assert.deepEqual(chart, [
    "degraded",
    "down",
    "degraded",
    "degraded",
    "operational",
    "degraded",
    "unknown",
    "unknown",
    "unknown",
  ]);
  const db = runtime.stores.environment(setup.scope.envId);
  for (const [edition, expected] of [
    ["observed", "operational"],
    ["revised", "down"],
  ]) {
    const row = db.get(
      "SELECT h.state FROM minute_history h JOIN components c ON c.id=h.component_id WHERE c.key='family-a' AND h.slot=? AND h.edition=?",
      [start + 3 * step, edition],
    );
    assert.equal(row.state, expected);
  }
  for (const index of [5, 6, 7, 8]) {
    const detail = JSON.parse(
      db.get(
        "SELECT h.detail_json FROM minute_history h JOIN components c ON c.id=h.component_id WHERE c.key='family-a' AND h.slot=? AND h.edition='observed'",
        [start + index * step],
      ).detail_json,
    );
    if (index === 7) {
      assert.equal(detail.traffic, undefined);
      assert.equal(detail.sources?.length ?? 0, 0);
      continue;
    }
    const { N, F, excluded, complete } = detail.traffic;
    assert.equal(detail.sources.length, 1);
    assert.deepEqual(
      { N, F, excluded, complete },
      index === 5
        ? { N: 20, F: 1, excluded: 3, complete: true }
        : { N: 0, F: 0, excluded: 0, complete: index === 6 },
    );
  }
  const cutover = start + 12 * step;
  withdrawRelaviumFamilyB(runtime.registry, runtime.intake, setup, cutover);
  for (const lang of ["en", "tr"]) assert.ok((await readStates(lang)).has("family-b"));
  now = cutover;
  for (const lang of ["en", "tr"]) assert.ok(!(await readStates(lang)).has("family-b"));
  now = cutover + step;
  assert.equal((await readStates("en")).get("gateway"), "unknown");
  const after = {
    ...events[0],
    id: "after-cutover",
    start: "2026-12-01T10:12:00Z",
    observed: "2026-12-01T10:13:00Z",
  };
  await submit(after, 422);
  await submit({ ...after, series: "family-b-stream" }, 403);
  await submit({ ...after, map: "review-map-two" }, 202);
  await submit(events[1], 200);
  runtime.evaluator.run(setup.scope.envId);
  runtime.projector.publish(setup.scope);
  for (const lang of ["en", "tr"]) assert.ok(!(await readStates(lang)).has("family-b"));
  now = start + 7 * step + 86400000;
  // Bring the display to the current minute before testing late receipts.
  while (runtime.evaluator.run(setup.scope.envId).finalized > 0) {
    // Each evaluation processes a bounded batch.
  }
  runtime.projector.publish(setup.scope);
  const before = await readStates("en");
  assert.equal(before.get("family-a"), "unknown");
  assert.ok(!before.has("family-b"));
  const fresh = await runtime.intake.token(setup.credentials.exporter);
  const late = {
    ...events[0],
    id: "historical",
    start: "2026-12-01T10:07:00Z",
    observed: "2026-12-01T10:08:00Z",
  };
  const exact = { ...late, id: "at-cutoff", series: "family-b-stream" };
  await submit(exact, 202, fresh);
  now++;
  await submit(exact, 200, fresh);
  const rejected = await submit(late, lateStatus, fresh);
  if (lateStatus === 422) assert.equal(rejected, "expired");
  runtime.evaluator.run(setup.scope.envId);
  runtime.projector.publish(setup.scope);
  for (const lang of ["en", "tr"]) assert.deepEqual(await readStates(lang), before);
  const revised = db.get(
    "SELECT h.detail_json FROM minute_history h JOIN components c ON c.id=h.component_id WHERE c.key='family-a' AND h.slot=? AND h.edition='revised'",
    [start + 7 * step],
  );
  assert.equal(JSON.parse(revised.detail_json).traffic, undefined);
  now = start + 7 * step + 8 * 86400000;
  const retained = await runtime.intake.token(setup.credentials.exporter);
  await submit(exact, 200, retained);
  now++;
  await submit(exact, 422, retained);
  const recent = {
    ...after,
    map: "review-map-two",
    id: "recent",
    start: "2026-12-09T10:06:00Z",
    observed: "2026-12-09T10:07:00Z",
  };
  await submit(recent, 202, retained);
  runtime.intake.revoke(setup.credentials.exporter);
  await submit(recent, 401, retained);
  await submit({ ...recent, id: "revoked" }, 401, retained);
  console.log("New receipt at 24h + 1ms returned", lateStatus);
  console.log(
    "Paired fixtures passed: scoped receipts, EN/TR impact and recovery, zero, gaps and withdrawal",
  );
} finally {
  runtime.stores.close();
}
