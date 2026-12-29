import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import type postgres from "postgres";
import { activity, successful } from "../apps/api/src/ledger/activity.ts";
import { gatewayAuthority, type Profile } from "../apps/api/src/ledger/admission.ts";
import { type Entry, event, replay } from "../apps/api/src/ledger/journal.ts";
import { type Book, open, transferOf } from "../apps/api/src/ledger/model.ts";
import { project } from "../apps/api/src/ledger/projection.ts";
import { nightly } from "../apps/api/src/ledger/reconcile.ts";
import type { meter } from "../apps/api/src/ledger/store.ts";
import { windows } from "../apps/api/src/ledger/windows.ts";
import { receive } from "../apps/api/src/publication/review.ts";
import { install } from "../apps/gateway/src/custody.ts";
import {
  Dispatch,
  type Frame,
  type Outcome,
  type Reply,
  type Result,
  type Sample,
  type Submission,
} from "../apps/gateway/src/dispatch.ts";
import { observations } from "../apps/gateway/src/observation.ts";
import { Scheduler } from "../apps/gateway/src/schedule.ts";
import type { Address, Intent, Report, View } from "../packages/contracts/src/gateway.ts";
import { readLimits } from "../packages/contracts/src/limits.ts";
import { deployments } from "./fixtures/deployments.ts";
import {
  counts,
  dispatch,
  enable,
  grant,
  purchase,
  request as reserve,
  settle,
  term,
} from "./fixtures/ledger.ts";
import { approve, candidate, promote } from "./fixtures/releases.ts";

type Writer = ReturnType<typeof meter>;
type Setup = {
  connect: (name: string) => postgres.Sql;
  identity: postgres.Sql;
  root: postgres.Sql;
  seed: (person: string) => Promise<string>;
  time: () => number;
  disconnect: () => Promise<void>;
  advance: (amount: number) => void;
  service: (person: string, role: string, offline?: boolean) => Writer;
};
const success = (input = 1, output = 1): Report => ({
  state: "settled",
  receipt: `receipt-${crypto.randomUUID()}`,
  actual: { ...counts(input), output },
  outcome: "success",
});
function state(cacheProfile: boolean) {
  const source = candidate(11);
  const rules = deployments();
  source.revision = 101;
  rules.revision = cacheProfile ? 103 : 102;
  for (const m of source.models) if (m.id === "terra") m.media = true;
  for (const route of rules.routes) {
    if (route.model.id === "terra") route.model.media = true;
    route.checks.quota = 24;
    if (cacheProfile)
      for (const rate of route.rates) {
        rate.revision = 2;
        rate.provider.input = 2;
        rate.provider.cacheWrite = 3;
      }
  }
  return promote(approve({ ...receive(undefined, source, 1), rules }));
}
const controller = () => new AbortController();
function view(o: Outcome): View {
  assert("attempt" in o, JSON.stringify(o));
  return o;
}
function target(v: View) {
  return { operation: v.operation, scope: v.scope, attempt: v.attempt };
}
const person = (name: string) => `private-gateway-test-${name}`;
async function setup(env: Setup, name: string, plan: Intent["plan"] = "Free") {
  const { time, identity } = env;
  const token = person(name);
  const scope = await env.seed(token);
  const writer = env.service(token, "gateway");
  const account = env.service(token, "account");
  const receipts = env.service(token, "receipts");
  await account.record(scope, "open", term(plan, time()));
  await writer.repair(scope);
  const s = state(name === "cost");
  assert(s.active);
  const profile: Profile = {
    state: s,
    readbackRelease: s.active.release,
    readbackVersion: s.version,
    series: () => "local",
    checked: time(),
    readbackUntil: time() + 300000,
    country: "DE",
    data: "eu",
    allowed: (c) => c === "DE",
    available: () => true,
    cache: (r) => r.model.family === "claude",
    media: (r) => r.model.id === "terra",
    stopped: false,
    restriction: () => "allowed",
  };
  const access = gatewayAuthority(identity, writer, time, () => profile);
  const scheduler = new Scheduler<Submission, Reply>(
    [
      {
        host: "example-host",
        region: "eu",
        deployments: s.active.bindings.map((b) => b.route.id),
        streams: 30,
        tpm: 1000000,
        rpm: 500,
      },
    ],
    time,
    "empty",
  );
  scheduler.capacity(true);
  const samples: Sample[] = [];
  const frames: Frame[] = [];
  const actions = {
    async send(x: Submission): Promise<Result> {
      await x.accepted();
      x.outputBytes(Uint8Array.of(71));
      return success(x.body.length);
    },
    control(_id: Address, _cancel: boolean, _write: (b: Uint8Array) => void): Promise<Result> {
      return Promise.resolve({ state: "accepted" });
    },
    observe: (sample: Sample): void | Promise<void> => {
      samples.push(sample);
    },
  };
  const sends: string[] = [];
  const opens: string[] = [];
  install(
    scheduler,
    { host: "example-host", region: "eu", revision: 1, reference: "dummy-vault" },
    (handle) => {
      opens.push(handle.reference);
      return async (route, input, feedback) => {
        sends.push(route);
        const response = await actions.send(input);
        if (response.state === "void" && response.reason === "throttle") feedback("throttle", 500);
        if (response.state === "void" && response.reason === "auth") feedback("unauthorized");
        return { attempt: input.attempt, result: response };
      };
    },
  );
  const make = (fleet = scheduler) =>
    new Dispatch(
      access,
      fleet,
      time,
      (id, cancel, _signal, write) =>
        actions.control(id, cancel, write).then((result) => ({ attempt: id.attempt, result })),
      (s) => actions.observe(s),
    );
  const gateway = make();
  const host = {
    signal: controller().signal,
    emit: (f: Frame) => {
      frames.push(f);
    },
  };
  function request(operation: string, overrides: Partial<Intent> = {}): Intent {
    return {
      scope,
      plan,
      operation,
      series: "local",
      kind: "chat",
      version: s.version,
      release: 1,
      policy: 1,
      offer: "haiku",
      access: "included",
      region: "eu",
      cache: "off",
      protocol: "gateway-1",
      output: 1,
      tool: 0,
      reasoning: 0,
      format: "stream",
      deadline: time() + 90000,
      maxUSD: null,
      alternatives: [],
      ...overrides,
    };
  }
  const run = (
    op: string,
    overrides: Partial<Intent> = {},
    bytes = 1,
    connection = host,
    grant = token,
  ) => gateway.run(grant, request(op, overrides), new Uint8Array(bytes).fill(89), connection);
  return {
    scope,
    token,
    account,
    receipts,
    access,
    scheduler,
    profile,
    actions,
    sends,
    opens,
    frames,
    samples,
    request,
    run,
    gateway,
    make,
    host,
    writer,
    book: () => writer.inspect(scope),
  };
}
type Lab = Awaited<ReturnType<typeof setup>>;
function query(g: Lab, book: Book) {
  return {
    action: "activity" as const,
    scope: g.scope,
    revision: 1,
    sequence: book.seq,
    offset: 0,
    edges: [book.at - 86400000, book.at + 1],
  };
}
function paidReport(g: Lab, book: Book) {
  assert.equal(successful(book), true);
  const q = query(g, book);
  const first = activity(book, q);
  assert.equal(first.totals.purchased, 96);
  assert.equal(first.totals.included, 0);
  assert.equal(first.rows[0]?.plan, "Free");
  assert.equal(first.rows[0]?.funding, "balance");
  const a = book.operations.get("manual");
  const part = a?.actual?.parts[0];
  assert(a && part);
  // Project a later correction in an isolated replay copy only.
  book.corrections.set(`${a.request.attempt}/${part.lot}`, { limit: part.amount, total: 6 });
  const corrected = activity(book, q);
  assert.equal(corrected.totals.purchased, 90);
  assert.equal(corrected.totals.corrected, 6);
  assert.equal(corrected.days[0]?.purchased, 90);
  assert.equal(corrected.models[0]?.purchased, 90);
}
function replacementReport(g: Lab, book: Book) {
  const view = activity(book, { ...query(g, book), detail: "safe-failure" });
  assert.equal(view.totals.requests, 3);
  assert.equal(view.totals.attempts, 4);
  assert.equal(view.totals.purchased, 192);
  assert.deepEqual(
    view.detail?.attempts.map((a) => [a.index, a.funding, a.outcome]),
    [
      [1, "included", "failure"],
      [2, "balance", "success"],
    ],
  );
}
async function lifecycle(env: Setup) {
  const g = await setup(env, "basic");
  const { run, token, frames, host, actions, profile, sends } = g;
  const denied = { state: "denied" };
  assert.deepEqual(await run("wrong", {}, 1, host, `${token}-unknown`), denied);
  assert.deepEqual(await run("old", { version: 99 }), denied);
  assert.deepEqual(await run("wrong-plan", { plan: "Max" }), denied);
  assert.deepEqual(await run("wrong-region", { region: "us" }), denied);
  assert.deepEqual(await run("unpriced", { offer: "sonnet", access: "extra" }), denied);
  assert.deepEqual(await run("features", { format: "image" }), denied);
  assert.deepEqual(await run("spoof", { series: "other" }), denied);
  profile.readbackRelease++;
  assert.deepEqual(await run("old-readback"), denied);
  profile.readbackRelease--;
  profile.readbackVersion++;
  assert.deepEqual(await run("unmatched"), denied);
  profile.readbackVersion--;
  profile.readbackUntil = env.time();
  assert.deepEqual(await run("expired-readback"), denied);
  profile.readbackUntil += 300000;
  profile.country = "US";
  assert.deepEqual(await run("territory"), denied);
  profile.country = "DE";
  profile.data = "unknown";
  assert.deepEqual(await run("scope"), denied);
  profile.data = "eu";
  profile.stopped = true;
  assert.deepEqual(await run("stop"), denied);
  profile.stopped = false;
  profile.restriction = (_s, series, host) =>
    series === "local" && host === "example-host" ? "review" : "allowed";
  assert.deepEqual(await run("review"), denied);
  profile.restriction = () => "allowed";
  assert.equal(g.opens.length, 0);
  assert.equal(sends.length, 0);
  assert.equal(windows(await g.book(), env.time()).five?.reset, null);
  frames.length = 0;
  const start = env.time();
  const a = view(await run("first", { format: "text" }));
  assert.equal(a.state, "success");
  assert.deepEqual(
    frames.map((x) => x.event),
    ["ack", "progress", "usage", "terminal"],
  );
  assert.equal(a.included, true);
  assert.equal(windows(await g.book(), start).five?.reset, start + 18000000);
  assert.deepEqual(await g.gateway.status(token, target(a)), a);
  assert.deepEqual(await g.gateway.status(token, { scope: g.scope, operation: a.operation }), a);
  assert.deepEqual(await g.gateway.status(`${token}-other`, target(a)), denied);
  assert.deepEqual(await g.gateway.status(token, { ...target(a), operation: "another" }), denied);
  assert.deepEqual(await run("first", { format: "text" }), denied);
  assert.equal(sends.length, 1);
  actions.send = async (x) => {
    await x.accepted();
    env.advance(20);
    x.outputBytes(Uint8Array.of(22));
    env.advance(80);
    return success();
  };
  assert.equal(view(await run("normal")).state, "success");
  assert.equal(g.samples.at(-1)?.firstMs, 20);
  assert.equal(g.samples.at(-1)?.tokensPerSecond, 12.5);
  actions.send = async (x) => {
    await x.accepted();
    x.outputBytes(Uint8Array.of(22));
    throw new Error("private failure");
  };
  const pending = await run("lost", { alternatives: ["luna"] });
  assert(pending.state === "lookup");
  assert.equal(g.samples.at(-1)?.result, "interrupted");
  assert.equal(view(await g.gateway.status(token, pending.id)).pending, true);
  assert.deepEqual(await run("lost"), denied);
  assert.equal(sends.length, 3);
  assert.equal(g.samples.length, 3);
  assert.equal(g.opens.length, sends.length);
  const monitoring = observations(start, () => true);
  for (const s of g.samples) monitoring.observe(s);
  const { internal, observation } = monitoring.close(start + 60000);
  assert.equal(internal.generation.meanTokensPerSecond, 12.5);
  assert.equal(observation.counts.interrupted, 1);
  assert.equal(observation.counts.ok, 1);
  assert.equal(JSON.stringify(observation).includes(g.scope), false);
  const before = await g.book();
  assert.equal(before.attempts.get(pending.id.attempt)?.status, "sent");
  actions.control = async () => success();
  const remaining = start + 18000000 - env.time();
  env.advance(remaining - 1);
  assert.equal(windows(await g.book(), env.time()).five?.held, 4);
  env.advance(1);
  const recovered = await g.gateway.poll(token, pending.id, false, host);
  assert.equal(recovered.state, "success");
  assert.deepEqual(await g.gateway.poll(token, pending.id, false, host), recovered);
  assert.equal(g.samples.length, 3);
  const after = windows(await g.book(), env.time());
  assert.equal(after.monthly.used, 12);
  assert.equal(after.five?.used, 0);
  assert.equal(after.five?.reset, null);
  assert.deepEqual(await run("stale"), denied);
}
async function parallel(env: Setup) {
  const g = await setup(env, "parallel", "Pro");
  const devices = [g.token, `${g.token}-other`];
  for (let i = 2; i < 6; i++) {
    const id = `${g.token}-${i}`;
    await env.root`insert into identity.session(id,"userId",token,"expiresAt","createdAt","updatedAt") values(${id},${g.token},${id},now()+interval '1 hour',now(),now())`;
    await env.root`insert into identity.connection(principal,label,challenge,proof,session_id) values(${g.token},'sample',gen_random_uuid(),gen_random_uuid()::text::bytea,${id})`;
    devices.push(id);
  }
  const full = Promise.withResolvers<void>();
  const gate = Promise.withResolvers<void>();
  const ready = Promise.withResolvers<void>();
  let active = 0;
  g.actions.send = async (x) => {
    await x.accepted();
    if (++active === 15) ready.resolve();
    if (active === 20) full.resolve();
    await gate.promise;
    x.outputBytes(Uint8Array.of(23));
    return success();
  };
  const started = env.time();
  const classes = ["agent", "subagent", "workflow"] as const;
  const batch = Promise.all(
    Array.from({ length: 15 }, (_, i) => {
      const kind = classes[i % classes.length];
      assert(kind);
      return g.run(`parallel-${i}`, { kind }, 1, g.host, devices[i % 6]);
    }),
  );
  await Promise.race([ready.promise, batch.then(() => assert.fail("no concurrency"))]);
  const book = await g.book();
  assert.equal(g.sends.length, 15);
  assert.equal(book.attempts.size, 15);
  assert.equal(windows(book, started).five?.reset, Math.floor(started / 1000) * 1000 + 18000000);
  assert.equal(windows(book, started).five?.held, 60);
  assert.equal(new Set(Array.from(book.attempts.values(), (a) => a.request.device)).size, 6);
  assert.deepEqual(
    new Set(Array.from(book.attempts.values(), (a) => a.request.gateway?.request.kind)),
    new Set(classes),
  );
  const extra = Promise.all(
    devices.slice(0, 5).map((token, i) => g.run(`burst-${i}`, {}, 1, g.host, token)),
  );
  await Promise.race([full.promise, extra.then(() => assert.fail("expected peak capacity"))]);
  const cancel = controller();
  const waiting = await g.run(
    "over-peak",
    {},
    1,
    {
      signal: cancel.signal,
      emit: (f) => {
        if (f.event === "waiting") cancel.abort();
      },
    },
    devices[5],
  );
  assert.equal(waiting.state, "cancelled");
  assert.equal((await g.book()).attempts.size, 20);
  gate.resolve();
  assert((await extra).every((o) => o.state === "success"));
  assert((await batch).every((o) => o.state === "success"));
  assert.equal(g.sends.length, 20);
  assert.equal(windows(await g.book(), started).five?.used, 80);
}
async function funding(g: Lab, at: number) {
  await g.receipts.record(g.scope, "fund", purchase("lot", "5.000000", at));
  await g.account.record(g.scope, "enable", enable);
  await g.account.record(g.scope, "backup", {
    type: "policy",
    expected: 2,
    change: { control: "fallback", enabled: true, monthlyUSD: "0.000012" },
  });
}
async function fallback(env: Setup) {
  let morning = new Date(env.time()).setUTCHours(9, 0, 0, 0);
  if (morning < env.time()) morning += 86400000;
  env.advance(morning - env.time());
  const g = await setup(env, "fallback");
  const opts = { maxUSD: "1.000000", policy: 3 };
  await funding(g, env.time());
  const manual = { ...opts, offer: "sonnet", access: "extra" } as const;
  assert.equal(view(await g.run("manual", manual)).customerTenths, 96);
  paidReport(g, await g.book());
  assert.equal(windows(await g.book(), env.time()).five?.reset, null);
  env.advance(295 * 60000 - 1000);
  g.profile.checked = env.time();
  g.profile.readbackUntil = env.time() + 300000;
  g.actions.send = async () => ({ state: "void", reason: "unavailable", proof: "no-execution" });
  const send = g.actions.send;
  let first = true;
  g.actions.send = async (x) => {
    if (first) {
      first = false;
      env.advance(1000);
      return send(x);
    }
    await x.accepted();
    x.outputBytes(Uint8Array.of(23));
    return success();
  };
  const safe = view(await g.run("alternate", { ...opts, alternatives: ["sonnet", "luna"] }));
  assert.equal(safe.model, "luna");
  assert.equal(safe.included, true);
  assert.equal((await g.book()).attempts.size, 3);
  const actual = await g.book();
  const original = Array.from(actual.attempts.values())[1];
  assert.equal(original?.status, "void");
  assert.equal(original?.actual, undefined);
  assert.equal(original?.candidate, env.time() - 1000);
  assert.equal(windows(actual, env.time()).five?.reset, new Date(morning).setUTCHours(18, 55));
  assert.equal(
    actual.operations.get("alternate")?.request.replaces,
    Array.from(actual.attempts.keys())[1],
  );
  g.actions.send = async (x) => {
    await x.accepted();
    if (g.sends.at(-1) === "demo-haiku-11")
      return {
        state: "settled",
        outcome: "failure",
        safeFailure: "safe-stop",
        receipt: "billed-failure",
        actual: counts(1),
      };
    x.outputBytes(Uint8Array.of(23));
    return success();
  };
  const fallback = { ...opts, alternatives: ["sonnet"] };
  g.profile.available = (r) => r.model.id !== "haiku";
  assert.equal((await g.run("omitted-free", fallback)).state, "denied");
  g.profile.available = (r) => !r.economical || r.model.id === "haiku";
  const paid = view(await g.run("safe-failure", fallback));
  assert.equal(paid.model, "sonnet");
  assert.equal(paid.customerTenths, 96);
  replacementReport(g, await g.book());
  assert.equal(windows(await g.book(), env.time()).monthly.used, 5);
  g.profile.available = (r) => !r.economical;
  await g.receipts.record(g.scope, "topup", purchase("topup", "2.000000", env.time()));
  assert.equal((await g.run("over-cap", fallback)).state, "denied");
  g.profile.available = (r) => r.model.id === "opus";
  assert.equal((await g.run("no-bypass", { ...manual, alternatives: ["opus"] })).state, "denied");
  g.profile.available = (r) => !r.economical;
  assert.equal(view(await g.run("manual-again", manual)).state, "success");
  g.profile.available = () => true;
  g.actions.send = async () => {
    throw new Error("accepted without acknowledgement");
  };
  const n = g.sends.length;
  await g.account.record(g.scope, "increase", {
    type: "policy",
    expected: 3,
    change: { control: "fallback", enabled: true, monthlyUSD: "1.000000" },
  });
  const funded = { ...fallback, policy: 4 };
  g.profile.available = (r) => !r.economical;
  const pending = await g.run("unknown", funded);
  assert.equal(g.sends.at(-1), "demo-sonnet-11");
  assert(pending.state === "lookup");
  assert.equal(g.sends.length, n + 1);
  assert.equal(view(await g.gateway.status(g.token, pending.id)).state, "unknown");
  assert.equal((await g.run("unknown", funded)).state, "denied");
  assert.equal(g.sends.length, n + 1);
  g.actions.control = async () => success();
  assert.equal((await g.gateway.poll(g.token, pending.id, false, g.host)).state, "success");
}
export async function paidCapacity(env: Setup) {
  const { buyOne } = await import("./checkout.ts");
  const g = await setup(env, "capacity");
  g.scheduler.capacity(false);
  assert.equal((await g.run("before")).state, "success");
  await buyOne(env, g.scope, g.token, env.time);
  await g.writer.repair(g.scope);
  assert.equal((await g.run("stale-plan")).state, "denied");
  const release = Promise.withResolvers<void>(),
    ready = Promise.withResolvers<void>();
  let active = 0;
  g.actions.send = async (x) => {
    await x.accepted();
    if (++active === 3) ready.resolve();
    await release.promise;
    x.outputBytes(Uint8Array.of(71));
    return success();
  };
  const paid = { plan: "One" } as const;
  const pending = Promise.all([1, 2, 3].map((i) => g.run(`paid-${i}`, paid)));
  try {
    await Promise.race([
      ready.promise,
      pending.then(() => assert.fail("three paid slots required")),
    ]);
    const stop = controller();
    const fourth = await g.run("paid-fourth", paid, 1, {
      signal: stop.signal,
      emit: (f) => {
        if (f.event === "waiting") stop.abort();
      },
    });
    assert.equal(fourth.state, "cancelled");
    assert.equal(active, 3);
  } finally {
    release.resolve();
  }
  for (const r of await pending) assert.equal(r.state, "success");
  const book = await g.book();
  assert.equal(book.operations.get("before")?.plan, "Free");
  assert.equal(book.operations.get("paid-1")?.plan, "One");
}
export async function gatewaySuite(env: Setup) {
  for (const run of [
    lifecycle,
    parallel,
    fallback,
    media,
    cacheAndInvoice,
    revocations,
    interruption,
    localClient,
    authorityChanges,
    recoveryEdges,
    missingEvidence,
    sendBoundary,
    detached,
    outputEvidence,
    mediaEvidence,
    controlAbort,
    mediaBudget,
    boundaries,
    returnAvailability,
  ]) {
    await run(env);
    await env.disconnect();
  }
  console.log("Gateway device, publication, journal, concurrency and fallback passed");
}
export async function restoredGateway(root: postgres.Sql, service: Setup["service"]) {
  const [row] = await root`select scope from identity.member where principal=${person("basic")}`;
  assert(row);
  const writer = service(person("basic"), "gateway");
  const book = await writer.inspect(String(row.scope));
  assert.equal(book.operations.get("lost")?.actual?.provider, 4);
  assert.equal(book.attempts.size, 3);
  const [m] = await root`select scope from identity.member where principal=${person("media")}`;
  assert(m);
  const recovery = service(person("media"), "gateway");
  const job = (await recovery.inspect(String(m.scope))).operations.get("recover-job");
  assert(job?.status === "sent");
  await recovery.record(String(m.scope), "recover", {
    type: "settle",
    operation: "recover-job",
    attempt: job.request.attempt,
    receipt: "late",
    outcome: "cancelled",
    actual: { ...counts(1), media: 1 },
  });
  assert.equal(
    (await recovery.inspect(String(m.scope))).operations.get("recover-job")?.actual?.provider,
    7,
  );
}

async function media(env: Setup) {
  const g = await setup(env, "media");
  const request = { offer: "terra", format: "image" } as const;
  g.actions.send = async (x) => {
    await x.accepted();
    return { state: "accepted" };
  };
  const first = view(await g.run("picture", request));
  assert(first.pending);
  assert.equal(g.samples[0]?.result, "accepted");
  const id = target(first);
  const restarted = g.make();
  g.scheduler.capacity(false);
  let late: ((chunk: Uint8Array) => void) | undefined;
  let lookups = 0;
  g.actions.control = async (_id, cancel, write) => {
    lookups++;
    late = write;
    if (!cancel) write(Uint8Array.of(78, 79));
    return {
      state: "settled",
      receipt: `bill-${lookups}`,
      outcome: cancel ? "cancelled" : "success",
      actual: { ...counts(1), media: 1 },
    };
  };
  for (const [who, where] of [
    [`${g.token}-other`, id],
    [g.token, { ...id, operation: "wrong" }],
    [g.token, { ...id, scope: crypto.randomUUID() }],
  ] as const)
    assert.equal((await restarted.poll(who, where, true, g.host)).state, "denied");
  assert.equal(lookups, 0);
  const result = await restarted.poll(g.token, id, false, g.host);
  assert.equal(result.state, "success");
  assert.equal(view(result).delivery, "delivered");
  assert.equal(g.samples[1]?.result, "completed");
  assert(late);
  assert.throws(() => late?.(Uint8Array.of(88)));
  assert.deepEqual(g.frames.find((f) => f.event === "progress")?.bytes, Uint8Array.of(78, 79));
  assert.deepEqual(await restarted.poll(g.token, id, false, g.host), result);
  assert.equal(lookups, 1);
  const two = view(await g.run("cancel-job", request));
  const cancelled = await g.gateway.poll(g.token, target(two), true, g.host);
  assert.equal(cancelled.state, "cancelled");
  assert.equal((await g.book()).operations.get("cancel-job")?.actual?.provider, 7);
  const book = await g.book();
  const images = activity(book, query(g, book));
  assert.equal(images.rows.length, 2);
  assert(successful(book));
  assert.equal(images.rows.find((row) => row.operation === "picture")?.outcome, "success");
  assert.equal(book.operations.get("picture")?.settlement?.delivery, undefined);
  await assert.rejects(g.access.mediaDelivered(id, "wrong-receipt"));
  assert(images.rows.every((row) => row.kind === "image"));
  assert.equal(images.rows.find((row) => row.operation === "cancel-job")?.outcome, "cancelled");
  assert.equal(g.samples.filter((s) => s.result === "completed").length, 1);
  assert.equal(g.sends.length, 2);
  const monitor = observations(Math.floor(env.time() / 60000) * 60000, () => true);
  for (const sample of g.samples) monitor.observe(sample);
  const { internal, observation } = monitor.close(env.time() + 60000);
  assert.equal(internal.accepted, 2);
  assert.equal(internal.completed, 1);
  assert.equal(observation.counts.ok, 0);
  assert(view(await g.run("recover-job", request)).pending);
}
async function cacheAndInvoice(env: Setup) {
  const g = await setup(env, "cost", "Pro");
  let expires = 0;
  const day = 86400000,
    start = Math.floor(env.time() / day) * day;
  const lines = [];
  const base = { deployment: "demo-haiku-11", revision: 2, region: "eu" };
  const costs = [4101, 6149, 2053, 6149, 4101];
  for (const [index, kind] of (
    ["input", "cacheWrite", "cacheRead", "cacheWrite", "input"] as const
  ).entries()) {
    if (index === 3) {
      env.advance(301000);
      g.profile.checked = env.time();
      g.profile.readbackUntil = env.time() + 300000;
    }

    const operation = `cache-${index}`,
      receipt = `bill-${index}`;
    const usage = { ...counts(0), [kind]: 2048, reasoning: 1, output: 1 };
    g.actions.send = async (x) => {
      assert.equal(x.cache, index === 0 ? "off" : "5m");
      const actual = { ...counts(0), reasoning: 1, output: 1 };
      const length = x.body.length;
      if (x.cache === "off" || index === 4) actual.input = length;
      else if (env.time() < expires) actual.cacheRead = length;
      else {
        actual.cacheWrite = length;
        expires = env.time() + 300000;
      }
      assert.deepEqual(actual, usage);
      await x.accepted();
      x.outputBytes(Uint8Array.of(23));
      return { state: "settled", outcome: "success", actual, receipt };
    };
    const v = view(
      await g.run(operation, { cache: index === 0 ? "off" : "5m", reasoning: 1 }, 2048),
    );
    const history = await g.book();
    const detail = activity(history, { ...query(g, history), detail: operation }).detail;
    assert.equal(detail?.attempts[0]?.tokens?.input, 2048);
    const providerMicroUSD = costs[index];
    assert.equal((await g.book()).operations.get(operation)?.actual?.provider, providerMicroUSD);
    lines.push({ ...base, operation, attempt: v.attempt, receipt, usage, providerMicroUSD });
  }
  assert.equal((await g.run("unsupported", { cache: "5m", offer: "luna" })).state, "denied");
  const qualified = g.profile.state;
  for (const field of ["cacheWrite", "cacheRead"] as const) {
    const broken = structuredClone(qualified);
    const rate = broken.rules?.routes.find((r) => r.model.id === "haiku")?.rates[0];
    assert(rate);
    Reflect.deleteProperty(rate.provider, field);
    g.profile.state = broken;
    assert.equal(
      (await g.run(`missing-${field.toLowerCase()}`, { cache: "5m" }, 2048)).state,
      "denied",
    );
    g.profile.state = qualified;
  }
  assert.equal(g.sends.length, 5);
  const bill = { ...base, reference: "round", providerMicroUSD: 20000, precision: "cent" };
  const body = {
    scope: g.scope,
    start,
    asOf: start + day,
    export: "file-one",
    lines,
    invoices: [bill],
  };
  const run = (raw: unknown) => nightly(g.writer, g.scope, raw);
  await assert.rejects(run(body), /cutoff/);
  env.advance(start + day - env.time());
  const report = await run(body);
  assert.deepEqual(report.findings, []);
  assert.equal(report.comparisons[0]?.rounding, -2553);
  assert.deepEqual(await run(body), report);
  const before = await g.book();
  assert.deepEqual(await run({ ...body, scope: g.scope.toUpperCase() }), report);
  const split = { ...bill, providerMicroUSD: 10000 };
  const grouped = await run({ ...body, invoices: [split, { ...split, reference: "rest" }] });
  assert.deepEqual(grouped.findings, []);
  assert.deepEqual(grouped.comparisons[0]?.references, ["round", "rest"]);
  await assert.rejects(run({ ...body, invoices: [bill, bill] }), /duplicate/);
  assert.equal((await run({ ...body, invoices: [] })).findings[0]?.reason, "invoice");
  assert.equal((await run({ ...body, lines: [] })).findings.length, 5);
  assert.equal(
    (await run({ ...body, invoices: [{ ...bill, providerMicroUSD: 10000 }] })).findings[0]?.reason,
    "invoice",
  );
  assert.equal(
    (await run({ ...body, invoices: [{ ...bill, deployment: "unmapped" }] })).findings.at(-1)
      ?.reason,
    "aggregate-only",
  );
  assert.equal(
    (await run({ ...body, lines: lines.map((x) => ({ ...x, providerMicroUSD: 9 })) })).findings[0]
      ?.reason,
    "conflict",
  );
  await assert.rejects(run({ ...body, lines: [...lines, lines[0]] }));
  await assert.rejects(run({ ...body, scope: crypto.randomUUID() }));
  assert.deepEqual(await g.book(), before);
  env.advance(day + 1);
  await g.receipts.record(g.scope, "later", purchase("extra", "1.000000", env.time()));
  assert.deepEqual(await run(body), report);
}
const controls = {
  extra: { change: { control: "extra", enabled: false }, reason: /consent/ },
  fallback: {
    change: { control: "fallback", enabled: false, monthlyUSD: null },
    reason: /fallback/,
  },
  daily: { change: { control: "daily", capUSD: "0.000001" }, reason: /cap/ },
} as const;
const paidOptions = { policy: 3, maxUSD: "1.000000", alternatives: ["sonnet"] };
async function queuedChange(g: Lab, change: () => Promise<void>) {
  const waiting = Promise.withResolvers<void>();
  const running = Promise.withResolvers<void>();
  const blocking = Promise.withResolvers<Result>();
  g.scheduler.capacity(false);
  const send = g.actions.send;
  g.actions.send = async (x) => {
    await x.accepted();
    running.resolve();
    return blocking.promise;
  };
  const active = g.run("active", paidOptions);
  await Promise.race([running.promise, active.then(() => assert.fail("expected running request"))]);
  const queued = g.run("waiting", paidOptions, 1, {
    signal: g.host.signal,
    emit: (f) => {
      if (f.event === "waiting") waiting.resolve();
    },
  });
  await Promise.race([waiting.promise, queued.then(() => assert.fail("expected waiting request"))]);
  await change();
  g.actions.send = send;
  blocking.resolve({ state: "settled", outcome: "failure", receipt: "zero", actual: counts(0) });
  await active;
  return queued;
}
async function changedCall(g: Lab, phase: string, change: () => Promise<void>) {
  g.profile.available = (r) => !r.economical;
  if (phase === "queued") return queuedChange(g, change);
  if (phase === "replace") {
    g.profile.available = (r) => !r.economical || r.model.id === "haiku";
    const send = g.actions.send;
    g.actions.send = async () => {
      g.actions.send = send;
      await change();
      return { state: "void", reason: "unavailable", proof: "safe-before" };
    };
    return g.run("replacement", paidOptions);
  }
  const prepare = g.access.prepare;
  g.access.prepare = async (...args) => {
    const a = await prepare(...args);
    g.access.prepare = prepare;
    return {
      ...a,
      hold: async () => {
        await a.hold();
        await change();
      },
    };
  };
  return g.run("reserved", paidOptions);
}
async function revocations(env: Setup) {
  for (const phase of ["queued", "held", "replace"]) {
    const twin = await setup(env, `allowed-${phase}`);
    await funding(twin, env.time());
    const ok = view(await changedCall(twin, phase, () => Promise.resolve()));
    assert.equal(ok.model, "sonnet");
    assert.equal(ok.customerTenths, 96);
    for (const control of ["extra", "fallback", "daily"] as const) {
      const g = await setup(env, `${phase}-${control}`);
      await funding(g, env.time());
      const { change, reason } = controls[control];
      const result = await changedCall(g, phase, async () => {
        await g.account.record(g.scope, "revoke", { type: "policy", expected: 3, change });
      });
      assert.equal(result.state, phase === "replace" ? "void" : "denied");
      assert.equal(g.sends.length, phase === "held" ? 0 : 1);
      const book = await g.book();
      assert.equal(book.lots.get("lot")?.spent, 0);
      assert.equal([...book.attempts.values()].some(open), false);
      assert.equal(windows(book, env.time()).five?.held, 0);
      g.profile.available = (r) => !r.economical;
      const fresh = g.request("fresh", { ...paidOptions, policy: 4 });
      const next = await g.access.prepare(g.token, fresh, 1, "next", env.time() + 1000, null);
      await assert.rejects(next.hold(), reason);
      assert.equal((await g.book()).seq, book.seq);
    }
  }
}
function cli(profile: string, results: string[], confirm: boolean) {
  const child = spawnSync(
    process.execPath,
    ["--no-env-file", "--no-install", "tests/fixtures/access-cli.ts"],
    {
      input: JSON.stringify({ confirm, profile, locale: profile === "new" ? "tr" : "en", results }),
      encoding: "utf8",
      timeout: 3000,
    },
  );
  assert.equal(child.status, 0, child.stderr);
  return JSON.parse(child.stdout);
}
async function hostSequence(g: Lab, profile: string) {
  const results: string[] = [];
  for (const step of ["agent", "workflow", "refuse", "interrupt"]) {
    const { next, selection } = cli(profile, results, false);
    assert.equal(next, step);
    assert.equal(selection, "access");
    if (next === "interrupt")
      g.actions.send = async (x) => {
        await x.accepted();
        x.outputBytes(Uint8Array.of(42));
        throw new Error("lost final");
      };
    const result = await g.run(next, {
      kind: next === "agent" ? "agent" : "workflow",
      version: next === "refuse" ? 99 : g.profile.state.version,
    });
    results.push(result.state);
    if (result.state === "lookup") {
      assert.equal(cli(profile, results, false).next, "check");
      const status = view(await g.gateway.status(g.token, result.id));
      assert(status.pending);
      results.push(status.state);
    }
  }
  assert.deepEqual(results, ["success", "success", "denied", "lookup", "sent"]);
  const before = cli(profile, results, false);
  assert.equal(before.selection, "access");
  assert.equal(before.local, null);
  const { selection, local, notice } = cli(profile, results, true);
  assert.equal(selection, "byok");
  assert.equal(local.output, 5);
  assert(local.confirmed);
  assert.equal(local.profile, profile === "new" ? "temporary" : "existing");
  assert.match(notice, profile === "new" ? /Tekrar göndermeyin/ : /Do not resend/);
}
function clientReport(g: Lab, book: Book) {
  const request = query(g, book);
  const view = activity(book, request);
  assert.equal(successful(book), true);
  assert.equal(view.totals.requests, 3);
  assert.equal(view.totals.included, 2);
  assert.equal(view.totals.pending, 1);
  assert.equal(view.rows.find((r) => r.operation === "interrupt")?.outcome, "pending");
  assert.equal(view.days[0]?.requests, 3);
  assert.equal(view.models[0]?.model, "haiku");
  assert.doesNotMatch(JSON.stringify(view), /tokens|provider|receipt|vault|bytes|route|cache/i);
  const detail = activity(book, { ...request, detail: "agent" });
  assert.deepEqual(detail.detail?.attempts[0]?.tokens, { input: 1, output: 1 });
  assert.throws(() => activity(book, { ...request, sequence: book.seq + 1 }));
  assert.throws(() => activity(book, { ...request, detail: "refuse" }));
  assert.throws(() => activity(book, { ...request, offset: 8, detail: "agent" }));
}
async function localClient(env: Setup) {
  for (const enabled of [true, false])
    for (const profile of ["new", "personal"]) {
      const g = await setup(env, `cli-${profile}-${enabled}`);
      const monitor = observations(Math.floor(env.time() / 60000) * 60000, () => true);
      g.actions.observe = (s) => {
        if (!enabled) throw new Error("offline receiver");
        monitor.observe(s);
      };
      await hostSequence(g, profile);
      const book = await g.book();
      clientReport(g, book);
      assert.equal(book.attempts.size, 3);
      assert.equal(book.operations.get("agent")?.actual?.provider, 4);
      assert.equal(book.operations.get("workflow")?.actual?.provider, 4);
      assert.equal(book.operations.get("interrupt")?.status, "sent");
      assert.equal(g.sends.length, 3);
      const summary = monitor.close(env.time() + 60000);
      assert.equal(summary.observation.counts.ok, enabled ? 2 : 0);
      assert.equal(summary.observation.counts.interrupted, enabled ? 1 : 0);
      assert.equal(summary.internal.eligible, enabled ? book.attempts.size : 0);
    }
}
async function interruption(env: Setup) {
  const g = await setup(env, "interrupt");
  const abort = controller();
  abort.abort();
  assert.equal(
    (await g.run("before", {}, 1, { ...g.host, signal: abort.signal })).state,
    "cancelled",
  );
  assert.equal((await g.book()).attempts.size, 0);
  assert.equal(windows(await g.book(), env.time()).five?.reset, null);
  const first = env.time();
  g.actions.send = async (x) => {
    await x.accepted();
    throw new Error("lost before output");
  };
  const empty = await g.run("before-output");
  assert(empty.state === "lookup");
  const reset = Math.floor(first / 1000) * 1000 + 18000000;
  assert.equal(windows(await g.book(), first).five?.reset, reset);
  g.actions.control = async () => ({
    state: "settled",
    outcome: "failure",
    actual: counts(0),
    receipt: "no-usage",
  });
  assert.equal((await g.gateway.poll(g.token, empty.id, false, g.host)).state, "failure");
  const failed = await g.book();
  assert.equal(successful(failed), false);
  assert.equal(activity(failed, query(g, failed)).rows[0]?.outcome, "failure");
  const resolved = windows(await g.book(), first).five;
  assert.equal(resolved?.reset, reset);
  assert.equal(resolved.used, 0);
  assert.equal(resolved.held, 0);
  const during = controller();
  g.actions.send = async (x) => {
    await x.accepted();
    x.outputBytes(Uint8Array.of(42));
    during.abort();
    assert(x.signal.aborted);
    throw new Error("disconnect");
  };
  const lost = await g.run("during", {}, 1, { ...g.host, signal: during.signal });
  assert(lost.state === "lookup");
  assert.equal(g.samples.at(-1)?.result, "interrupted");
  g.actions.control = async () => success();
  assert.equal((await g.gateway.poll(g.token, lost.id, false, g.host)).state, "success");
  const after = controller();
  g.actions.send = async (x) => {
    await x.accepted();
    x.outputBytes(Uint8Array.of(23));
    return success();
  };
  const settled = view(
    await g.run("after", {}, 1, {
      signal: after.signal,
      emit: (f) => {
        if (f.event === "usage") after.abort();
      },
    }),
  );
  assert(after.signal.aborted);
  assert.deepEqual(await g.gateway.status(g.token, target(settled)), settled);
  g.actions.send = async (x) => {
    await x.accepted();
    env.advance(500);
    throw new Error("timeout");
  };
  const timed = await g.run("late", { deadline: env.time() + 500 });
  assert.equal(timed.state, "lookup");
  assert.equal(g.samples.at(-1)?.result, "timeout");
  g.actions.send = async () => ({ state: "void", proof: "throttled", reason: "throttle" });
  assert.equal((await g.run("limit")).state, "void");
  assert.equal(g.samples.at(-1)?.result, "throttle");
  const cancel = controller();
  const queued = await g.run("queue", {}, 1, {
    signal: cancel.signal,
    emit: (f) => {
      if (f.event === "waiting") cancel.abort();
    },
  });
  assert.equal(queued.state, "cancelled");
  assert.equal((await g.book()).operations.has("queue"), false);
}
async function authorityChanges(env: Setup) {
  const g = await setup(env, "permission");
  await g.receipts.record(g.scope, "fund", purchase("lot", "5.000000", env.time()));
  await g.account.record(g.scope, "allow", enable);
  const manual = {
    policy: 2,
    access: "extra",
    offer: "sonnet",
    alternatives: ["opus"],
    maxUSD: "1.000000",
  } as const;
  g.profile.available = (r) => r.model.id === "opus";
  assert.equal((await g.run("outage", { ...manual, alternatives: ["opus"] })).state, "denied");
  assert.equal(g.sends.length, 0);
  g.profile.available = () => true;
  g.actions.send = async (x) => {
    await x.accepted();
    return {
      state: "settled",
      receipt: "first-bill",
      actual: counts(1),
      outcome: "failure",
      safeFailure: "terminal-safe",
    };
  };
  g.frames.length = 0;
  assert.equal(
    (await g.run("manual-retry", { ...manual, alternatives: ["opus"] })).state,
    "failure",
  );
  assert.equal(g.sends.length, 1);
  assert.deepEqual(
    g.frames.map((f) => f.event),
    ["ack", "usage", "terminal"],
  );
  const handles = { host: "example-host", region: "eu", reference: "dummy", revision: 2 };
  install(g.scheduler, handles, () => undefined);
  assert.equal((await g.run("no-key", { policy: 2 })).state, "void");
  assert.equal((await g.book()).operations.get("no-key")?.status, "void");
  assert.equal(g.sends.length, 1);
  install(g.scheduler, { ...handles, revision: 3 }, () => async (_, x) => {
    await x.accepted();
    x.outputBytes(Uint8Array.of(1));
    g.sends.push("renewed");
    return { attempt: x.attempt, result: success() };
  });
  assert.equal((await g.run("renewed", { policy: 2 })).state, "success");
  const original = g.access.prepare;
  let change: () => void | Promise<void> = () => {
    env.advance(1);
  };
  g.access.prepare = async (...args) => {
    const a = await original(...args);
    return {
      ...a,
      arm: async () => {
        const send = await a.arm();
        await change();
        return send;
      },
    };
  };
  assert.equal((await g.run("stale-send", { policy: 2 })).state, "denied");
  assert.equal((await g.book()).operations.get("stale-send")?.status, "void");
  change = async () => {
    await env.root`delete from identity.session where id=${g.token}`;
  };
  assert.equal((await g.run("revoked", { policy: 2 })).state, "denied");
  assert.equal((await g.book()).operations.get("revoked")?.status, "void");
  assert.equal(
    (await g.gateway.status(g.token, { scope: g.scope, operation: "renewed" })).state,
    "denied",
  );
}

async function recoveryEdges(env: Setup) {
  const g = await setup(env, "recovery");
  g.scheduler.capacity(false);
  const until = env.time() + 100;
  const lease = await g.access.prepare(g.token, g.request("abandoned"), 1, "unused", until, null);
  await lease.hold();
  env.advance(100);
  const id = { scope: g.scope, operation: "abandoned", attempt: "unused" };
  const offline = gatewayAuthority(
    env.identity,
    env.service(g.token, "gateway", true),
    env.time,
    () => g.profile,
  );
  assert.equal(
    (await offline.recover(g.token, { scope: id.scope, operation: id.operation })).state,
    "cancelled",
  );
  assert.equal((await offline.status(g.token, id)).state, "cancelled");
  assert.equal((await g.run("divergent-mirror")).state, "denied");
  await g.writer.repair(g.scope);
  const seq = (await g.book()).seq;
  assert.equal((await g.gateway.status(g.token, id)).state, "cancelled");
  assert.equal((await g.book()).seq, seq);
  const prepare = g.access.prepare;
  g.access.prepare = async (...args) => {
    const a = await prepare(...args);
    return {
      ...a,
      start: (launch) =>
        a.start((at) => {
          env.advance(1);
          return launch(at);
        }),
    };
  };
  assert.equal((await g.run("drift")).state, "denied");
  assert.equal((await g.book()).operations.get("drift")?.status, "void");
  assert.equal(g.sends.length, 0);
  const cancel = controller();
  g.access.prepare = () => new Promise(() => {});
  const preparing = g.run("stop", {}, 1, { ...g.host, signal: cancel.signal });
  cancel.abort();
  assert.equal((await preparing).state, "cancelled");
  g.access.prepare = prepare;
  const blocked = Promise.withResolvers<Result>();
  const begun = Promise.withResolvers<void>();
  const abort = controller();
  g.actions.send = async (x) => {
    await x.accepted();
    begun.resolve();
    return blocked.promise;
  };
  const active = g.run("blocked", {}, 1, { ...g.host, signal: abort.signal });
  await Promise.race([begun.promise, active.then(() => assert.fail("missing accepted stream"))]);
  const ack = g.frames.find((f) => f.event === "ack");
  assert(ack);
  g.actions.control = async () => success();
  assert.equal((await g.gateway.poll(g.token, ack.id, true, g.host)).state, "sent");
  abort.abort();
  assert.equal((await active).state, "lookup");
  const confirmed = view(await g.gateway.poll(g.token, ack.id, false, g.host));
  assert.equal(confirmed.state, "success");
  assert.equal(confirmed.delivery, "interrupted");
  const unconfirmed = await g.book();
  assert(!successful(unconfirmed));
  assert.equal(activity(unconfirmed, query(g, unconfirmed)).rows[0]?.outcome, "interrupted");
  g.actions.send = async () => success();
  assert.equal((await g.run("no-bytes")).state, "interrupted");
  assert.equal((await g.book()).operations.get("no-bytes")?.actual?.provider, 4);
  blocked.resolve(success());
  g.actions.send = async (x) => {
    await x.accepted();
    x.outputBytes(Uint8Array.of(1));
    env.advance(250);
    return success();
  };
  assert.equal((await g.run("late-proof", { deadline: env.time() + 250 })).state, "timeout");
  assert.equal((await g.book()).operations.get("late-proof")?.actual?.provider, 4);
  g.actions.observe = (sample) => {
    g.samples.push(sample);
    return Promise.reject(new Error("offline"));
  };
  const status = g.access.status;
  g.access.status = () => Promise.reject(new Error("revoked view"));
  assert.equal((await g.run("lost-view")).state, "lookup");
  assert.equal(g.samples.at(-1)?.result, "ok");
  g.access.status = status;
  assert.equal(
    (await g.gateway.status(g.token, { scope: g.scope, operation: "lost-view" })).state,
    "success",
  );
}
async function missingEvidence(env: Setup) {
  const g = await setup(env, "late-report");
  const day = 86400000,
    start = Math.floor(env.time() / day) * day;
  await funding(g, env.time());
  g.actions.send = async (x) => {
    await x.accepted();
    throw new Error("lost");
  };
  g.profile.available = (r) => !r.economical;
  const pending = await g.run("paid-late", {
    alternatives: ["sonnet"],
    policy: 3,
    maxUSD: "1.000000",
  });
  assert(pending.state === "lookup");
  const input = {
    scope: g.scope,
    start,
    asOf: start + day,
    export: "incomplete",
    lines: [],
    invoices: [],
  };
  env.advance(start + day - env.time());
  const before = await nightly(g.writer, g.scope, input);
  assert.equal(before.exposure, 4);
  assert.equal(before.findings[0]?.maximum, 4);
  assert.equal(g.sends.length, 1);
  assert.equal(g.sends[0], "demo-sonnet-11");
  await env.root`delete from identity.session where id=${g.token}`;
  assert.equal((await g.gateway.poll(g.token, pending.id, false, g.host)).state, "denied");
  assert.equal(before.findings[0]?.reason, "pending");
  const receipt = {
    state: "settled",
    actual: { ...counts(1), output: 1 },
    receipt: "late",
    outcome: "success",
  } as const;
  await g.access.record(pending.id, receipt);
  assert.equal((await g.gateway.status(g.token, pending.id)).state, "denied");
  assert.equal(g.sends.length, 1);
  const correction = env.service(person("late-report"), "correct");
  await correction.record(g.scope, "fix", {
    type: "correct",
    attempt: pending.id.attempt,
    reason: "meter-error",
    verifiedOvercharge: "0.000001",
    amountUSD: "0.000001",
    lot: "lot",
  });
  env.advance(1);
  assert.deepEqual(await nightly(g.writer, g.scope, input), before);
  const base = { deployment: "demo-sonnet-11", region: "eu", revision: 1, providerMicroUSD: 4 };
  const next = {
    ...input,
    export: "final",
    asOf: env.time(),
    lines: [
      {
        ...base,
        receipt: "late",
        attempt: pending.id.attempt,
        operation: "paid-late",
        usage: receipt.actual,
      },
    ],
    invoices: [{ ...base, precision: "microUSD", reference: "complete" }],
  };
  const saved = await g.book();
  const lot = saved.lots.get("lot");
  assert(lot);
  assert.equal(lot.amount + lot.restored - lot.spent, 50000000 + 10 - 96);
  const after = await nightly(g.writer, g.scope, next);
  assert.deepEqual(await g.book(), saved);
  assert.equal(after.corrections[0]?.reference, "fix");
  assert.equal(after.corrections[0]?.restoredTenths, 10);
  assert.equal(after.exposure, 0);
  assert.deepEqual(after.findings, []);
  assert.deepEqual(await nightly(g.writer, g.scope, next), after);
}

async function sendBoundary(env: Setup) {
  const g = await setup(env, "boundary");
  const prepare = g.access.prepare;
  const entered = Promise.withResolvers<void>();
  const resume = Promise.withResolvers<void>();
  let controls = 0;
  g.actions.control = () => {
    controls++;
    return Promise.resolve({ state: "void", proof: "unsubmitted", reason: "unavailable" });
  };
  g.access.prepare = async (...args) => {
    const permit = await prepare(...args);
    return {
      ...permit,
      start: async (launch) => {
        entered.resolve();
        await resume.promise;
        return permit.start(launch);
      },
    };
  };
  const run = g.run("paused");
  await Promise.race([entered.promise, run.then(() => assert.fail("missing intent"))]);
  const address = { scope: g.scope, operation: "paused" };
  const attempted = view(await g.gateway.status(g.token, address));
  assert.equal(attempted.state, "unknown");
  assert.equal((await g.make().poll(g.token, target(attempted), false, g.host)).state, "unknown");
  assert.equal(controls, 0);
  assert.equal(g.sends.length, 0);
  assert.equal((await g.gateway.status(`${g.token}-other`, address)).state, "denied");
  await g.account.record(g.scope, "policy", enable);
  resume.resolve();
  assert.equal((await run).state, "denied");
  assert.equal(g.sends.length, 0);
  const stopped = (await g.book()).operations.get("paused");
  assert.equal(stopped?.status, "void");
  assert.match(stopped.proof ?? "", /^local-/);
  assert.equal(windows(await g.book(), env.time()).five?.reset, null);
  g.access.prepare = prepare;
  const approved = await g.run("permitted", { policy: 2 });
  assert.equal(approved.state, "success");
  assert.equal(g.sends.length, 1);
}
async function detached(env: Setup) {
  const g = await setup(env, "detached");
  g.scheduler.capacity(false);
  const send = g.actions.send;
  g.actions.send = async (x) => {
    await x.accepted();
    throw new Error("ended");
  };
  for (let i = 0; i < 3; i++) {
    const stop = controller();
    const lost = await g.run(`lost-${i}`, {}, 1, {
      signal: stop.signal,
      emit: (f) => {
        if (f.event === "waiting") stop.abort();
      },
    });
    assert.equal(lost.state, "lookup");
  }
  g.actions.send = send;
  assert.equal((await g.run("available")).state, "success");
  assert.equal(windows(await g.book(), env.time()).five?.held, 12);

  const abort = controller();
  const finish = Promise.withResolvers<Result>();
  const started = Promise.withResolvers<Submission>();
  g.actions.send = (x) => {
    started.resolve(x);
    return finish.promise;
  };
  const run = g.run("late-accept", {}, 1, { ...g.host, signal: abort.signal });
  const transport = await started.promise;
  abort.abort();
  const lost = await run;
  assert(lost.state === "lookup");
  await Promise.all([transport.accepted(), transport.accepted()]);
  assert.equal((await g.book()).operations.get("late-accept")?.status, "sent");
  assert.throws(() => transport.outputBytes(Uint8Array.of(22)));
  finish.resolve(success());
  g.actions.control = () => Promise.resolve(success());
  assert.equal((await g.gateway.poll(g.token, lost.id, false, g.host)).state, "success");
}
async function outputEvidence(env: Setup) {
  const g = await setup(env, "output");
  const broken = {
    ...g.host,
    emit: (f: Frame) => {
      if (f.event === "progress") throw new Error("recipient lost");
    },
  };
  const result = await g.run("host-error", {}, 1, broken);
  assert(result.state === "interrupted");
  const bill = view(await g.gateway.status(g.token, result.id));
  assert.equal(bill.delivery, "interrupted");
  assert(!bill.pending);
  assert.equal((await g.book()).operations.get("host-error")?.actual?.provider, 4);
  assert.equal(g.samples.at(-1)?.firstMs, undefined);
  g.actions.send = async (x) => {
    await x.accepted();
    x.outputBytes(Uint8Array.of(99));
    return {
      state: "settled",
      outcome: "failure",
      safeFailure: "contradiction",
      actual: counts(1),
      receipt: "cost",
    };
  };
  assert.equal((await g.run("part", { alternatives: ["luna"] })).state, "failure");
  const part = (await g.book()).operations.get("part");
  assert.equal(part?.settlement?.safeFailure, undefined);
  assert.equal(part?.settlement?.delivery, "delivered");
  assert.equal(part?.actual?.provider, 1);
  assert(part);
  await assert.rejects(
    g.access.mediaDelivered(
      {
        scope: g.scope,
        operation: part.request.operation,
        attempt: part.request.attempt,
      },
      "cost",
    ),
    /delivery/,
  );
  assert.equal(g.sends.length, 2);
  await assert.rejects(g.access.record(target(bill), success()));
  const original = g.access.status;
  g.access.status = async (...args) => ({ ...(await original(...args)), privateDetail: "invalid" });
  assert.equal((await g.gateway.status(g.token, target(bill))).state, "denied");
}
async function legacyImage(root: Setup["root"], g: Lab) {
  const rows = await root<Entry[]>`select sequence,body,result from metering.journal
    where scope=${g.scope} order by sequence`;
  const last = rows.at(-1);
  assert(last);
  const entry = event.parse(JSON.parse(last.body));
  assert(entry.input.type === "settle" && entry.input.operation === "empty");
  for (const delivery of ["delivered", "interrupted", "timeout"] as const) {
    entry.input.delivery = delivery;
    last.body = JSON.stringify(event.parse(entry));
    const { book } = replay(rows, g.scope);
    const attempt = book.operations.get("empty");
    assert(attempt && !attempt.mediaDelivered);
    const expected = delivery === "timeout" ? "timeout" : "interrupted";
    assert.equal(transferOf(attempt), expected);
    assert.equal(activity(book, query(g, book)).rows[0]?.outcome, expected);
    assert(!successful(book));
  }
}
async function mediaEvidence(env: Setup) {
  const g = await setup(env, "billed-media");
  const other = await setup(env, "other-owner");
  const image = { format: "image", offer: "terra" } as const;
  g.actions.send = async (x) => {
    await x.accepted();
    return { state: "accepted" };
  };
  const job = async (operation: string) => target(view(await g.run(operation, image)));
  const complete = (receipt: string): Report => ({
    state: "settled",
    outcome: "success",
    actual: { ...counts(1), media: 1 },
    receipt,
  });
  const empty = await job("empty");
  await assert.rejects(g.access.mediaDelivered(empty, "empty"));
  assert.equal((await g.gateway.poll(other.token, empty, true, other.host)).state, "denied");
  await assert.rejects(other.access.record(empty, complete("foreign")));
  g.actions.control = () => Promise.resolve(complete("empty"));
  assert.equal((await g.gateway.poll(g.token, empty, false, g.host)).state, "interrupted");
  const billed = view(await g.gateway.status(g.token, empty));
  assert.equal(billed.delivery, "interrupted");
  assert(!billed.pending);
  assert.equal((await g.book()).operations.get("empty")?.actual?.provider, 7);
  await assert.rejects(g.access.mediaDelivered(empty, "empty"));

  await legacyImage(env.root, g);
  const dropped = await job("dropped");
  g.actions.control = (_id, _cancel, write) => {
    write(Uint8Array.of(1));
    return Promise.resolve(complete("dropped"));
  };
  const broken = {
    ...g.host,
    emit(frame: Frame) {
      if (frame.event === "progress") throw new Error("Disconnected");
    },
  };
  assert.equal((await g.gateway.poll(g.token, dropped, false, broken)).state, "interrupted");
  // First marker attempt against a successful, settled job must check the receipt.
  const before = await g.book();
  await assert.rejects(g.access.mediaDelivered(dropped, "incorrect"), /delivery/);
  assert.equal((await g.book()).seq, before.seq);
  const recovered = view(await g.make().poll(g.token, dropped, false, g.host));
  assert.equal(recovered.delivery, "interrupted");
  assert(!recovered.pending);

  const conflict = await job("conflicting");
  g.actions.control = (_id, _cancel, write) => {
    write(Uint8Array.of(1));
    return Promise.resolve({ state: "void", reason: "unavailable", proof: "never" });
  };
  assert.equal((await g.gateway.poll(g.token, conflict, false, g.host)).state, "lookup");
  assert(view(await g.gateway.status(g.token, conflict)).pending);
  g.actions.control = (_id, _cancel, write) => {
    write(Uint8Array.of(1));
    return Promise.resolve({
      state: "settled",
      outcome: "failure",
      safeFailure: "no-retry",
      actual: counts(1),
      receipt: "failure",
    });
  };
  assert.equal((await g.gateway.poll(g.token, conflict, false, g.host)).state, "failure");
  assert.equal((await g.book()).operations.get("conflicting")?.settlement?.safeFailure, undefined);

  const large = await job("oversize");
  const chunk = new Uint8Array(1024 * 1024);
  g.actions.control = (_id, _cancel, write) => {
    for (let i = 0; i < 11; i++) write(chunk);
    return Promise.resolve(complete("large"));
  };
  assert.equal((await g.gateway.poll(g.token, large, false, g.host)).state, "interrupted");
  assert.equal(view(await g.gateway.poll(g.token, large, false, g.host)).delivery, "interrupted");
  const revoke = await job("revoked");
  g.actions.control = async (_id, _cancel, write) => {
    await env.root`delete from identity.session where id=${g.token}`;
    write(Uint8Array.of(1));
    return complete("revoked");
  };
  assert.equal((await g.gateway.poll(g.token, revoke, false, g.host)).state, "denied");
  assert.equal(g.frames.filter((f) => f.event === "progress").length, 0);
  assert.equal(g.samples.filter((s) => s.result === "completed").length, 0);
  const book = await g.book();
  assert(!successful(book));
  const history = activity(book, query(g, book));
  for (const op of ["dropped", "revoked"]) {
    assert.equal(book.operations.get(op)?.actual?.provider, 7);
    assert.equal(history.rows.find((r) => r.operation === op)?.outcome, "interrupted");
  }
  // Simulate independent acceptance of the original receipt after the failed host.
  await g.access.mediaDelivered(dropped, "dropped");
  assert.equal((await g.book()).operations.get("dropped")?.mediaDelivered, true);
  await assert.rejects(g.access.mediaDelivered(dropped, "changed"));

  const ack = await setup(env, "media-ack");
  ack.actions.send = g.actions.send;
  let lookups = 0;
  ack.actions.control = async (_id, _cancel, write) => {
    lookups++;
    write(Uint8Array.of(1));
    return complete("ack");
  };
  const address = target(view(await ack.run("ack", image)));
  const delivered = ack.access.mediaDelivered;
  ack.access.mediaDelivered = async (...args) => {
    await delivered(...args);
    throw new Error("Lost acknowledgement");
  };
  assert.equal((await ack.gateway.poll(ack.token, address, false, ack.host)).state, "lookup");
  assert.equal(
    view(await ack.make().poll(ack.token, address, false, ack.host)).delivery,
    "delivered",
  );
  assert.equal(ack.frames.filter((frame) => frame.event === "progress").length, 1);
  assert.equal(lookups, 1);
  assert.equal((await ack.book()).operations.get("ack")?.actual?.provider, 7);
}
async function controlAbort(env: Setup) {
  const g = await setup(env, "control");
  g.actions.send = async (x) => {
    await x.accepted();
    return { state: "accepted" };
  };
  const id = target(view(await g.run("async", { format: "image", offer: "terra" })));
  const entered = Promise.withResolvers<void>();
  const release = Promise.withResolvers<Result>();
  g.actions.control = (_id, _cancel, write) => {
    write(Uint8Array.of(44));
    entered.resolve();
    return release.promise;
  };
  const stop = controller();
  const poll = g.gateway.poll(g.token, id, false, { ...g.host, signal: stop.signal });
  await entered.promise;
  stop.abort();
  assert.equal((await poll).state, "lookup");
  assert.equal((await g.make().poll(g.token, id, true, g.host)).state, "denied");
  release.resolve({ state: "accepted" });
  assert.equal(
    g.frames.some((f) => f.event === "progress"),
    false,
  );
}

async function mediaBudget(env: Setup) {
  const a = await setup(env, "buffer-a"),
    b = await setup(env, "buffer-b"),
    c = await setup(env, "buffer-c");
  for (const g of [a, b, c])
    g.actions.send = async (x) => {
      await x.accepted();
      return { state: "accepted" };
    };
  const job = async (g: Lab, name: string) =>
    target(view(await g.run(name, { format: "image", offer: "terra" })));
  const release = Promise.withResolvers<Result>();
  async function block(g: Lab, name: string) {
    const id = await job(g, name);
    const start = Promise.withResolvers<void>();
    const stop = controller();
    g.actions.control = (_id, _cancel, write) => {
      write(Uint8Array.of(1));
      start.resolve();
      return release.promise;
    };
    const poll = g.make(a.scheduler).poll(g.token, id, false, { ...g.host, signal: stop.signal });
    await Promise.race([start.promise, poll.then(() => assert.fail("expected control"))]);
    return { id, poll, stop };
  }
  const first = await block(a, "first");
  const others = [await block(a, "second"), await block(b, "third"), await block(b, "fourth")];
  const one = await job(a, "one"),
    two = await job(c, "two");
  const poll = (g: Lab, id: Address) => g.make(a.scheduler).poll(g.token, id, false, g.host);
  const render = (_id: Address, _cancel: boolean, write: (value: Uint8Array) => void) => {
    write(Uint8Array.of(3));
    write(new Uint8Array(1048576).fill(4));
    return Promise.resolve({
      state: "settled",
      receipt: "buffered",
      outcome: "success",
      actual: { ...counts(1), media: 1 },
    } as const);
  };
  a.actions.control = render;
  c.actions.control = render;
  assert.equal((await poll(c, two)).state, "busy");
  others[2]?.stop.abort();
  assert.equal((await others[2]?.poll)?.state, "lookup");
  assert.equal((await poll(a, one)).state, "busy");
  assert.equal((await poll(c, two)).state, "success");
  const chunks = c.frames.filter((f) => f.event === "progress");
  assert.deepEqual(
    chunks.map((f) => f.bytes.length),
    [1048576, 1],
  );
  assert.equal(chunks[0]?.bytes[0], 3);
  assert.equal(chunks[1]?.bytes[0], 4);
  first.stop.abort();
  assert.equal((await first.poll).state, "lookup");
  assert.equal((await poll(a, first.id)).state, "denied");
  assert.equal((await poll(a, one)).state, "success");
  release.resolve({ state: "accepted" });
  await Promise.all(others.map((x) => x.poll));
}

async function boundaries(env: Setup) {
  const g = await setup(env, "boundaries");
  for (const opts of [
    { format: "image", output: 5 },
    { format: "image", reasoning: 1 },
    { cache: "5m", kind: "workflow" },
    { deadline: env.time() + 3600001 },
    { maxUSD: "12345678.123456" },
  ] as const)
    assert.equal((await g.run("bad", opts)).state, "denied");
  assert.equal((await g.run("large", {}, 1048577)).state, "denied");
  assert.equal(
    (await g.gateway.run(g.token, { ...g.request("bad"), extra: true }, Uint8Array.of(1), g.host))
      .state,
    "denied",
  );
  assert.equal(g.sends.length, 0);
  const prepare = g.access.prepare;
  g.access.prepare = () => new Promise(() => {});
  const stop = controller();
  const blocked = Array.from({ length: 8 }, (_, i) =>
    g.run(`wait-${i}`, {}, 1048576, { ...g.host, signal: stop.signal }),
  );
  assert.equal(
    (await g.make().run(g.token, g.request("overflow"), Uint8Array.of(1), g.host)).state,
    "busy",
  );
  stop.abort();
  await Promise.all(blocked);
  g.access.prepare = prepare;

  const marker = "synthetic-body-43";
  const body = new TextEncoder().encode(marker);
  const value = await g.gateway.run(g.token, g.request("private"), body, g.host);
  assert.equal(value.state, "success");
  const history = await env.root`select body, result from metering.journal where scope=${g.scope}`;
  const stored = JSON.stringify([value, g.frames, g.samples, history]);
  for (const excluded of [marker, String(body), "dummy-vault"]) assert(!stored.includes(excluded));

  const binding = { host: "example-host", region: "eu", revision: 2, reference: "offline" };
  assert(
    install(g.scheduler, binding, () => {
      throw new Error("unavailable");
    }),
  );
  assert.equal((await g.run("offline")).state, "void");
  assert(
    install(
      g.scheduler,
      { ...binding, revision: 3 },
      () => () => Promise.resolve({ attempt: "unrelated", result: success() }),
    ),
  );
  assert.equal((await g.run("wrong-address")).state, "lookup");
  assert.equal((await g.book()).operations.get("wrong-address")?.actual, undefined);
}

// J16. The host owns BYOK and its return preference. Both confirmation and
// prior opt-in lead to the same new Managed request at this boundary.
async function returnAvailability(env: Setup) {
  const hour = 3600000;
  const week = 168 * hour;
  const saved = env.time();
  const start = Math.ceil(saved / 1000) * 1000;
  const at = (instant: number) => env.advance(instant - env.time());
  at(start);
  const g = await setup(env, "return", "Plus");
  const before = view(await g.run("prior"));
  assert.equal(before.state, "success");
  assert.equal(before.included, true);
  const prior = (await g.book()).operations.get("prior");
  assert.ok(prior);
  assert.equal(prior.actual?.provider, 4);

  // Fill four separate Plus windows up to 875,000 provider micro-USD each.
  for (let i = 0; i < 4; i++) {
    at(start + i * 5 * hour);
    const r = reserve(prior.request.device, `fill-${i}`, i ? 875000 : 874996, env.time());
    await g.writer.record(g.scope, r.operation, r);
    await g.writer.record(g.scope, `dispatch-${i}`, dispatch(r));
    await g.writer.record(g.scope, `settle-${i}`, settle(r));
  }
  const limits = async () => project(await g.book(), g.scope, env.time());
  const refresh = () => {
    g.profile.checked = env.time();
    g.profile.readbackUntil = env.time() + 300000;
  };
  at(start + 20 * hour - 1);
  const full = await limits();
  assert.deepEqual(readLimits(full, g.scope), full);
  assert.equal(full.windows.monthly?.usedBps, 3500);
  assert.equal(full.windows.five?.state, "exhausted");
  assert.equal(full.windows.weekly?.state, "exhausted");
  assert.equal(full.next, "stop");
  assert.deepEqual(full.actions, ["wait", "review-spending", "plan"]);

  at(start + 20 * hour);
  const short = await limits();
  assert.deepEqual(readLimits(short, g.scope, full), short);
  assert.equal(short.windows.five?.state, "next");
  assert.equal(short.windows.five?.reset, null);
  assert.equal(short.windows.weekly?.reset, start + week);
  assert.equal(short.windows.weekly?.state, "exhausted");
  assert.equal(short.next, "stop");
  assert.deepEqual(short.actions, full.actions);
  refresh();
  assert.equal((await g.run("too-early")).state, "denied");
  assert.equal((await g.book()).seq, full.sequence);

  // "continue" can mean credit. It does not establish included eligibility.
  await env.service(g.token, "worker").record(g.scope, "gift", grant("gift", "goodwill", 10));
  at(start + week - 1);
  const funded = await limits();
  assert.deepEqual(readLimits(funded, g.scope, short), funded);
  assert.equal(funded.next, "goodwill");
  assert.deepEqual(funded.actions, ["continue"]);
  assert.equal(funded.windows.weekly?.state, "exhausted");
  refresh();
  g.profile.readbackUntil = start + week;
  assert.equal((await g.run("credit-only", { maxUSD: null })).state, "denied");

  at(start + week);
  const ready = await limits();
  assert.deepEqual(readLimits(ready, g.scope, funded), ready);
  assert.equal(readLimits(funded, g.scope, ready), "stale");
  assert.equal(ready.next, "included");
  assert.equal(ready.windows.weekly?.reset, start + 2 * week);
  assert.equal(ready.windows.weekly?.usedBps, 0);
  assert.equal(ready.windows.five?.reset, null);
  assert.equal(ready.sequence, funded.sequence);
  assert.equal((await g.run("stale-models")).state, "denied");
  refresh();
  g.profile.available = (route) => route.model.id !== before.model;
  assert.equal((await g.run("missing-model")).state, "denied");
  g.profile.available = () => true;
  assert.equal((await g.book()).seq, ready.sequence);
  assert.equal(g.sends.length, 1);

  const resumed = view(await g.run("resume", { offer: before.model }));
  assert.equal(resumed.state, "success");
  assert.equal(resumed.included, true);
  assert.equal(resumed.model, before.model);
  assert.deepEqual(await g.gateway.status(g.token, target(resumed)), resumed);
  const after = await limits();
  assert.deepEqual(readLimits(after, g.scope, ready), after);
  assert.deepEqual(after.balances, funded.balances);
  assert.equal(after.daily.paid, 0);
  assert.equal(after.windows.five?.reset, start + week + 5 * hour);
  assert.equal(windows(await g.book(), env.time()).monthly.used, 3500004);

  await g.account.record(g.scope, "upgrade", { ...term("Pro", env.time()), term: "new" });
  const changed = await limits();
  assert.deepEqual(readLimits(changed, g.scope, after), changed);
  assert.equal(changed.plan, "Pro");
  assert.equal((await g.run("old-plan")).state, "denied");
  const intent = g.request("revoked", { plan: "Pro" });
  const prepared = await g.access.prepare(g.token, intent, 1, "fresh", intent.deadline, null);
  await env.root`delete from identity.session where id=${g.token}`;
  await assert.rejects(prepared.hold(), /owner/);
  assert.equal((await g.run("revoked", { plan: "Pro" })).state, "denied");
  assert.equal((await g.book()).seq, changed.sequence);
  assert.equal(g.sends.length, 2);
  at(saved);
}
