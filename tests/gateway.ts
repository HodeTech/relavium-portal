import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import type postgres from "postgres";
import { gatewayAuthority, type Profile } from "../apps/api/src/ledger/admission.ts";
import { nightly } from "../apps/api/src/ledger/reconcile.ts";
import type { meter } from "../apps/api/src/ledger/store.ts";
import { windows } from "../apps/api/src/ledger/windows.ts";
import { receive } from "../apps/api/src/publication/review.ts";
import { install } from "../apps/gateway/src/custody.ts";
import {
  Dispatch,
  type Frame,
  type Outcome,
  type Result,
  type Sample,
  type Submission,
} from "../apps/gateway/src/dispatch.ts";
import { observations } from "../apps/gateway/src/observation.ts";
import { Scheduler } from "../apps/gateway/src/schedule.ts";
import type { Address, Intent, Report, View } from "../packages/contracts/src/gateway.ts";
import { deployments } from "./fixtures/deployments.ts";
import { counts, enable, purchase, term } from "./fixtures/ledger.ts";
import { approve, candidate, promote } from "./fixtures/releases.ts";

type Writer = ReturnType<typeof meter>;
type Setup = {
  identity: postgres.Sql;
  root: postgres.Sql;
  seed: (person: string) => Promise<string>;
  time: () => number;
  disconnect: () => Promise<void>;
  advance: (amount: number) => void;
  service: (person: string, role: string) => Writer;
};
const success = (input = 1, output = 1): Report => ({
  state: "settled",
  receipt: `receipt-${crypto.randomUUID()}`,
  actual: { ...counts(input), output },
  outcome: "success",
});
function state() {
  const source = candidate(11);
  const rules = deployments();
  for (const m of source.models) if (m.id === "terra") m.media = true;
  for (const route of rules.routes) {
    if (route.model.id === "terra") route.model.media = true;
    route.checks.quota = 24;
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
  const s = state();
  assert(s.active);
  const profile: Profile = {
    state: s,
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
  const scheduler = new Scheduler<Submission, Result>(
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
    async control(
      _id: Address,
      _cancel: boolean,
      _write: (b: Uint8Array) => void,
    ): Promise<Result> {
      return { state: "accepted" };
    },
    observe: (sample: Sample) => {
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
        return response;
      };
    },
  );
  const make = () =>
    new Dispatch(
      access,
      scheduler,
      time,
      (id, cancel, _signal, write) => actions.control(id, cancel, write),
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
  env.advance(18000000);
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
  const gate = Promise.withResolvers<void>();
  const ready = Promise.withResolvers<void>();
  let active = 0;
  g.actions.send = async (x) => {
    await x.accepted();
    if (++active === 15) ready.resolve();
    await gate.promise;
    return success();
  };
  const started = env.time();
  const batch = Promise.all(
    Array.from({ length: 15 }, (_, i) =>
      g.run(`parallel-${i}`, {}, 1, g.host, i % 2 ? g.token : `${g.token}-other`),
    ),
  );
  await Promise.race([ready.promise, batch.then(() => assert.fail("no concurrency"))]);
  const book = await g.book();
  assert.equal(book.attempts.size, 15);
  assert.equal(windows(book, started).five?.reset, Math.floor(started / 1000) * 1000 + 18000000);
  assert.equal(windows(book, started).five?.held, 60);
  gate.resolve();
  assert((await batch).every((o) => o.state === "success"));
  assert.equal(windows(await g.book(), started).five?.used, 60);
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
  const g = await setup(env, "fallback");
  const opts = { maxUSD: "1.000000", policy: 3 };
  await funding(g, env.time());
  const manual = { ...opts, offer: "sonnet", access: "extra" } as const;
  assert.equal(view(await g.run("manual", manual)).customerTenths, 96);
  assert.equal(windows(await g.book(), env.time()).five?.reset, null);
  g.actions.send = async () => ({ state: "void", reason: "unavailable", proof: "no-execution" });
  const send = g.actions.send;
  let first = true;
  g.actions.send = async (x) => {
    if (first) {
      first = false;
      return send(x);
    }
    await x.accepted();
    return success();
  };
  const safe = view(await g.run("alternate", { ...opts, alternatives: ["sonnet", "luna"] }));
  assert.equal(safe.model, "luna");
  assert.equal(safe.included, true);
  assert.equal((await g.book()).attempts.size, 3);
  const actual = await g.book();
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
    return success();
  };
  const fallback = { ...opts, alternatives: ["sonnet"] };
  const paid = view(await g.run("safe-failure", fallback));
  assert.equal(paid.model, "sonnet");
  assert.equal(paid.customerTenths, 96);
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
  const pending = await g.run("unknown", funded);
  assert(pending.state === "lookup");
  assert.equal(g.sends.length, n + 1);
  assert.equal(view(await g.gateway.status(g.token, pending.id)).state, "unknown");
  assert.equal((await g.run("unknown", funded)).state, "denied");
  assert.equal(g.sends.length, n + 1);
  g.actions.control = async () => success();
  assert.equal((await g.gateway.poll(g.token, pending.id, false, g.host)).state, "success");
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
  assert.equal(g.samples.filter((s) => s.result === "completed").length, 1);
  assert.equal(g.sends.length, 2);
  assert(view(await g.run("recover-job", request)).pending);
}
async function cacheAndInvoice(env: Setup) {
  const g = await setup(env, "cost", "Pro");
  let category: "input" | "cacheWrite" | "cacheRead" = "input";
  const day = 86400000,
    start = Math.floor(env.time() / day) * day;
  const lines = [];
  const base = { deployment: "demo-haiku-11", revision: 1, region: "eu" };
  const costs = [2053, 4101, 2053, 4101, 4101];
  for (const [index, kind] of (
    ["input", "cacheWrite", "cacheRead", "cacheWrite", "cacheWrite"] as const
  ).entries()) {
    if (index === 3) {
      env.advance(301000);
      g.profile.checked = env.time();
      g.profile.readbackUntil = env.time() + 300000;
    }
    category = kind;
    const operation = `cache-${index}`,
      receipt = `bill-${index}`;
    const usage = { ...counts(0), [category]: 2048, reasoning: 1, output: 1 };
    g.actions.send = async (x) => {
      assert.equal(x.cache, index === 0 ? "off" : "5m");
      await x.accepted();
      return { state: "settled", outcome: "success", actual: usage, receipt };
    };
    const v = view(
      await g.run(operation, { cache: index === 0 ? "off" : "5m", reasoning: 1 }, 2048),
    );
    const providerMicroUSD = costs[index];
    assert.equal((await g.book()).operations.get(operation)?.actual?.provider, providerMicroUSD);
    lines.push({ ...base, operation, attempt: v.attempt, receipt, usage, providerMicroUSD });
  }
  assert.equal((await g.run("unsupported", { cache: "5m", offer: "luna" })).state, "denied");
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
  const report = await run(body);
  assert.deepEqual(report.findings, []);
  assert.equal(report.comparisons[0]?.rounding, 3591);
  assert.deepEqual(await run(body), report);
  const before = await g.book();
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
async function revocations(env: Setup) {
  for (const phase of ["held", "queued", "replace"] as const)
    for (const control of ["extra", "fallback", "daily"] as const) {
      const g = await setup(env, `${phase}-${control}`);
      await funding(g, env.time());
      const change =
        control === "extra"
          ? { control, enabled: false }
          : control === "fallback"
            ? { control, enabled: false, monthlyUSD: null }
            : { control, capUSD: "0.000001" };
      const revoke = () =>
        g.account.record(g.scope, "revoke", { type: "policy", expected: 3, change });
      const opts = { policy: 3, maxUSD: "1.000000", alternatives: ["sonnet"] };
      if (phase === "replace") {
        g.actions.send = async () => {
          await revoke();
          return { state: "void", reason: "unavailable", proof: "safe-before" };
        };
        assert.equal((await g.run("replacement", opts)).state, "void");
        assert.equal(g.sends.length, 1);
      } else {
        g.profile.available = (r) => !r.economical;
        if (phase === "held") {
          const prepare = g.access.prepare;
          g.access.prepare = async (...args) => {
            const admission = await prepare(...args);
            return {
              ...admission,
              hold: async () => {
                await admission.hold();
                await revoke();
              },
            };
          };
          assert.equal((await g.run("reserved", opts)).state, "denied");
          assert.equal((await g.book()).operations.get("reserved")?.status, "cancelled");
        } else {
          const waiting = Promise.withResolvers<void>();
          const blocking = Promise.withResolvers<Result>();
          const running = Promise.withResolvers<void>();
          g.scheduler.capacity(false);
          g.actions.send = async (x) => {
            await x.accepted();
            running.resolve();
            return blocking.promise;
          };
          const active = g.run("active", opts);
          await Promise.race([
            running.promise,
            active.then(() => assert.fail("expected a running operation")),
          ]);
          const queued = g.run("waiting", opts, 1, {
            signal: g.host.signal,
            emit: (f) => {
              if (f.event === "waiting") waiting.resolve();
            },
          });
          await Promise.race([
            waiting.promise,
            queued.then(() => assert.fail("expected a waiting operation")),
          ]);
          await revoke();
          blocking.resolve({
            state: "settled",
            outcome: "failure",
            receipt: "zero",
            actual: counts(0),
          });
          await active;
          assert.equal((await queued).state, "denied");
          assert.equal(g.sends.length, 1);
        }
      }
      assert.equal((await g.book()).lots.get("lot")?.spent, 0);
    }
}

async function localClient(env: Setup) {
  for (const enabled of [true, false])
    for (const profile of ["new", "personal"]) {
      const g = await setup(env, `cli-${profile}-${enabled}`);
      const results: string[] = [];
      let pending: Address | undefined;
      const monitor = observations(Math.floor(env.time() / 60000) * 60000, () => true);
      g.actions.observe = (s) => {
        if (!enabled) throw new Error("offline receiver");
        monitor.observe(s);
      };
      let switched = false;
      for (let step = 0; step < 7; step++) {
        const child = spawnSync(
          process.execPath,
          ["--no-env-file", "--no-install", "tests/fixtures/access-cli.ts"],
          {
            input: JSON.stringify({
              confirm: step === 6,
              profile,
              locale: profile === "new" ? "tr" : "en",
              results,
            }),
            encoding: "utf8",
            timeout: 3000,
          },
        );
        assert.equal(child.status, 0, child.stderr);
        const { next, local, selection, notice } = JSON.parse(child.stdout);
        if (next === "local") {
          if (step === 5) {
            assert.equal(selection, "access");
            assert.equal(local, null);
            continue;
          }
          switched = true;
          assert.equal(selection, "byok");
          assert.equal(local.output, 5);
          assert(local.confirmed);
          assert.equal(local.profile, profile === "new" ? "temporary" : "existing");
          assert.match(notice, profile === "new" ? /Tekrar göndermeyin/ : /Do not resend/);
          break;
        }
        assert.equal(selection, "access");
        if (next === "check") {
          assert(pending);
          results.push((await g.gateway.status(g.token, pending)).state);
          continue;
        }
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
        if (result.state === "lookup") pending = result.id;
        results.push(result.state);
      }
      assert(switched);
      assert.deepEqual(results, ["success", "success", "denied", "lookup", "sent"]);
      const book = await g.book();
      assert.equal(book.attempts.size, 3);
      assert.equal(book.operations.get("agent")?.actual?.provider, 4);
      assert.equal(book.operations.get("workflow")?.actual?.provider, 4);
      assert.equal(g.sends.length, 3);
      if (enabled) {
        const summary = monitor.close(env.time() + 60000);
        assert.equal(summary.observation.counts.ok, 2);
        assert.equal(summary.observation.counts.interrupted, 1);
        assert.equal(summary.internal.eligible, book.attempts.size);
      }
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
  install(g.scheduler, { ...handles, revision: 3 }, () => async () => success());
  assert.equal((await g.run("renewed", { policy: 2 })).state, "success");
  const original = g.access.prepare;
  let change = async () => {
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
