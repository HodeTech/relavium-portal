import assert from "node:assert/strict";
import type postgres from "postgres";
import type { Tariff } from "../apps/api/src/publication/rates.ts";
import { resolve } from "../apps/api/src/publication/release.ts";
import {
  configure,
  ingest,
  inspect,
  personal,
  preflight,
  preview,
  recordReadback,
  snapshot,
} from "../apps/api/src/publication/store.ts";
import { streams } from "../apps/gateway/src/catalog.ts";
import { reconciliation, scheduleCatalog } from "../apps/worker/src/catalog.ts";
import type { Decision } from "../packages/contracts/src/catalog.ts";
import { staffView } from "../packages/contracts/src/staff.ts";
import { row } from "./fixtures/catalog.ts";
import { deployments, selection } from "./fixtures/deployments.ts";
import { sessionCookie } from "./fixtures/identity.ts";
import { laboratory, rehearsal } from "./fixtures/lab.ts";
import { reading } from "./fixtures/observe.ts";
import { directory } from "./fixtures/staff.ts";

export async function catalogSuite(root: postgres.Sql, db: postgres.Sql) {
  const { verify, request } = directory(db);
  async function login(person: string) {
    verify(person);
    return sessionCookie(await request({ action: "signin" }), "staff");
  }
  const owner = await login("owner"),
    employee = await login("staff");
  const view = async (cookie = owner) =>
    staffView.parse(await (await request({ action: "view" }, cookie)).json());
  // Compare the durable desk independently of the clock sampled on every read.
  const deskState = (desk: Awaited<ReturnType<typeof view>>["catalog"]) =>
    desk?.publication
      ? { ...desk, publication: { ...desk.publication, observedAt: undefined } }
      : desk;
  const push = (n: number) => ingest(db, row(n), "notification");
  await assert.rejects(configure(db, deployments()), /source required/);
  await assert.rejects(
    root`insert into workforce.catalog_scope(resource) select id from workforce.resource limit 1`,
    { code: "23514" },
  );
  const [scope] =
    await root`with created as (insert into pilot.owners(tenant,account,billing_owner,owner_ref) values(gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),'catalog') returning scope),
 res as (insert into workforce.resource(scope,label) select scope,'Model catalog' from created returning id)
 insert into workforce.catalog_scope(resource) select id from res returning resource`;
  assert.ok(scope);
  const resource = scope.resource;
  await assert.rejects(root`delete from workforce.catalog_scope`, { code: "55000" });
  const sample = async (index: number) => {
    const entry = await inspect(db);
    assert(entry);
    return reading(entry, index);
  };
  const verifyActive = async (index: number) => {
    const measured = await sample(index);
    assert.deepEqual(await recordReadback(db, measured), []);
    return measured;
  };
  assert.deepEqual(
    (await Promise.all([push(11), push(11)])).sort((a, b) => a.localeCompare(b, "en")),
    ["duplicate", "received"],
  );
  assert.equal((await view(employee)).catalog, undefined);
  const initial = (await view()).catalog;
  assert.equal(initial?.changes.length, 5);
  assert(initial?.changes.every((c) => c.kind === "addition"));
  assert.equal((await db`select from workforce.sources`).length, 1);
  const [stored] = await db`select raw from workforce.sources`;
  assert.equal(stored?.raw, new TextDecoder().decode(row(11)));
  await assert.rejects(db`delete from workforce.sources`, { code: "42501" });
  await assert.rejects(root`update workforce.catalog set event='rewrite'`, { code: "55000" });
  const command = async (decision: Decision, cookie = owner) => {
    const { actor, revision, catalog } = await view(cookie);
    assert(catalog);
    return {
      actor,
      revision,
      operation: crypto.randomUUID(),
      reason: "access-review",
      action: "catalog",
      resource,
      source: catalog.source,
      version: catalog.version,
      decision,
    };
  };
  async function act(decision: Decision, cookie = owner) {
    const input = await command(decision, cookie);
    const first = await request(input, cookie);
    assert.equal(first.status, 200, await first.text());
    assert.equal((await request(input, cookie)).status, 200);
    return input;
  }
  const approve = { kind: "approve" } as const;
  const denied = await command(approve);
  assert.equal((await request({ ...denied, actor: "staff" }, employee)).status, 403);
  assert.equal((await request({ ...denied, resource: crypto.randomUUID() }, owner)).status, 403);
  assert.equal(await configure(db, deployments()), true);
  assert.equal(await configure(db, deployments()), false);
  const role = crypto.randomUUID();
  async function grant(enabled: boolean, permission = "catalog.review") {
    const payload = {
      actor: "owner",
      revision: (await view()).revision,
      operation: crypto.randomUUID(),
      reason: "access-review",
    };
    if (enabled) {
      assert.equal(
        (
          await request(
            {
              ...payload,
              action: "save",
              role: { id: role, label: "Model editors", permissions: [permission] },
            },
            owner,
          )
        ).status,
        200,
      );
    }
    assert.equal(
      (
        await request(
          {
            ...payload,
            revision: (await view()).revision,
            operation: crypto.randomUUID(),
            action: "assign",
            role,
            staff: "staff",
            resource,
            enabled,
          },
          owner,
        )
      ).status,
      200,
    );
  }
  await grant(true, "catalog.publish");
  assert.equal((await view(employee)).catalog, undefined);
  assert.equal(
    (await request({ ...(await command(approve)), actor: "staff" }, employee)).status,
    403,
  );
  await grant(false);
  await grant(true);
  assert.equal((await view(employee)).catalog?.publish, false);
  const exercise = (input: Awaited<ReturnType<typeof command>>) => ({
    action: "exercise",
    actor: input.actor,
    operation: input.operation,
    reason: input.reason,
    revision: input.revision,
    permission: "catalog.review",
    resource,
  });
  const reuse = await command(approve, employee);
  assert.equal((await request(exercise(reuse), employee)).status, 200);
  assert.equal((await request(reuse, employee)).status, 409);
  assert.equal(
    (await request({ ...(await command(approve, employee)), actor: "owner" }, employee)).status,
    403,
  );
  const review = await act(approve, employee);
  assert.equal(
    (
      await request(
        { ...review, resource: resource.toUpperCase(), operation: review.operation.toUpperCase() },
        employee,
      )
    ).status,
    200,
  );
  assert.equal((await request(exercise(review), employee)).status, 409);
  assert.equal((await request({ ...review, reason: "training" }, employee)).status, 409);
  for (const d of [
    { kind: "suspend", id: "luna" },
    { kind: "resume", id: "luna" },
    { kind: "restore" },
    { kind: "promote" },
  ] as const)
    assert.equal((await request(await command(d, employee), employee)).status, 403);
  const contest = await command({ kind: "suspend", id: "luna" });
  const concurrent = await Promise.all([
    request(contest, owner),
    request(exercise(contest), owner),
  ]);
  assert.deepEqual(
    concurrent.map((r) => r.status).sort((a, b) => a - b),
    [200, 409],
  );
  if (concurrent[0]?.status === 200) await act({ kind: "resume", id: "luna" });
  await act({ kind: "stage", selection });
  const restricted = (await view(employee)).catalog?.publication;
  assert(
    restricted &&
      restricted.staged === null &&
      !restricted.canPromote &&
      restricted.stagedPaid.length === 0,
  );
  await act({ kind: "discard" });
  const stage = { kind: "stage", selection } as const;
  assert.equal((await request(await command(stage, employee), employee)).status, 403);
  const pause = await command({ kind: "suspend", id: "luna" }, employee);
  await grant(false);
  assert.equal((await request(pause, employee)).status, 403);
  assert.equal((await view(employee)).catalog, undefined);
  assert.equal((await view()).catalog?.status, "pending");
  assert.equal((await view()).catalog?.recheck, true);
  assert.deepEqual((await view()).catalog?.changes, []);
  await act(approve);
  await act({ kind: "suspend", id: "luna" });
  assert.deepEqual((await view()).catalog?.suspended, ["luna"]);
  await act({ kind: "resume", id: "luna" });
  assert.deepEqual(
    await recordReadback(db, {
      phase: "readback",
      previous: "0",
      version: 0,
      checked: 0,
      seen: {},
    }),
    ["unpublished"],
  );
  await act(stage);
  const promote = { kind: "promote" } as const;
  const obsolete = await command(promote);
  await act({ kind: "suspend", id: "haiku" });
  assert.equal((await request(obsolete, owner)).status, 409);
  await act({ kind: "resume", id: "haiku" });
  await act(stage);
  assert.equal((await request(await command(promote), owner)).status, 409);
  const initialStage = await preview(db);
  assert(initialStage);
  assert.deepEqual(await preflight(db, reading(initialStage, 0)), []);
  await act(promote);
  assert.equal(await personal(db), undefined);
  await verifyActive(0);
  const served = await personal(db);
  assert.equal(served?.offers.length, 5);
  const [deadline] =
    await root`select valid_until::float8 as expires from workforce.readback where version=${served.version} order by sequence desc limit 1`;
  assert.equal(served.validUntil, deadline?.expires);
  assert(served.checked <= served.observedAt && served.observedAt < served.validUntil);
  assert.equal(await push(12), "received");
  const stale = await command(approve);
  let now = 1000;
  let revision = 12;
  const tick = reconciliation(
    () => now,
    async () => row(revision),
    (bytes, signal) => ingest(db, bytes, "poll", signal),
  );
  const stop = new AbortController();
  let scheduled: () => Promise<string> = async () => "unset";
  let cancelled = false;
  assert.equal(
    await scheduleCatalog(tick, stop.signal, (run) => {
      scheduled = run;
      return () => {
        cancelled = true;
      };
    }),
    "duplicate",
  );
  const abort = new AbortController();
  const entered = Promise.withResolvers<void>(),
    proceed = Promise.withResolvers<void>(),
    done = Promise.withResolvers<void>();
  const delayedTick = reconciliation(
    () => 0,
    async () => row(13),
    async (bytes, signal) => {
      entered.resolve();
      await proceed.promise;
      try {
        return await ingest(db, bytes, "poll", signal);
      } finally {
        done.resolve();
      }
    },
  );
  const comparing = delayedTick(abort.signal);
  await entered.promise;
  assert.equal(await delayedTick(), "idle");
  abort.abort();
  assert.equal(await comparing, "unavailable");
  proceed.resolve();
  await done.promise;
  const observed = (await view()).catalog;
  assert.equal(observed?.source, 12);
  const marker = await root`select ctid::text,checked from workforce.comparison`;
  assert.equal(await push(12), "duplicate");
  assert.deepEqual(await root`select ctid::text,checked from workforce.comparison`, marker);
  assert.deepEqual(deskState((await view()).catalog), deskState(observed));
  revision = 13;
  assert.equal(await scheduled(), "idle");
  now += 60000;
  assert.equal(await scheduled(), "received");
  stop.abort();
  assert(cancelled);
  assert.equal((await request(stale, owner)).status, 409);
  const mixed = (await view()).catalog;
  assert.equal(mixed?.approved, 11);
  assert.equal(mixed?.missed, 1);
  assert.equal(mixed?.status, "pending");
  const luna = mixed?.changes.find((c) => c.id === "luna");
  assert.equal(luna?.kind, "behavior");
  assert.equal(luna?.before?.context, 128000);
  assert.equal(luna?.after?.context, 256000);
  assert.equal(await push(12), "stale");
  assert.equal(await ingest(db, new Uint8Array(), "notification"), "invalid");
  assert.deepEqual(deskState((await view()).catalog), deskState(mixed));
  const limit = async () => (await personal(db))?.offers.find((m) => m.id === "luna")?.context;
  await verifyActive(1);
  assert.equal(await limit(), 128000);
  const one = await command(approve),
    two = await command(approve);
  const results = await Promise.all([request(one, owner), request(two, owner)]);
  assert.deepEqual(
    results.map((r) => r.status).sort((a, b) => a - b),
    [200, 409],
  );

  await act(stage);
  assert.equal((await request(await command(promote), owner)).status, 409);
  const staged = await preview(db);
  assert(staged);
  const stagedView = reading(staged, 2);
  const nextStage = async () => {
    const entry = await preview(db);
    assert(entry);
    return reading(entry, 2);
  };
  const live = await sample(1);
  assert.deepEqual(await recordReadback(db, { ...live, seen: { ...live.seen, cli: null } }), [
    "cli",
  ]);
  assert.deepEqual(await preflight(db, stagedView), []);
  assert.equal((await request(await command(promote), owner)).status, 409);
  const repair = await sample(1);
  await ingest(db, row(13), "poll");
  assert.deepEqual(await recordReadback(db, live), ["stale"]);
  assert.deepEqual(await recordReadback(db, repair), []);
  assert.equal(await limit(), 128000);
  await root`insert into workforce.preflight(version,valid_until,mismatch) values(${staged.candidate.version - 1},1,'{}')`;
  assert.equal((await request(await command(promote), owner)).status, 409);
  const badCli = await nextStage();
  assert.deepEqual(await preflight(db, { ...badCli, seen: { ...badCli.seen, cli: null } }), [
    "cli",
  ]);
  assert.equal((await request(await command(promote), owner)).status, 409);
  const badPaid = await nextStage();
  assert.deepEqual(await preflight(db, { ...badPaid, seen: { ...badPaid.seen, paid: null } }), [
    "paid",
  ]);
  assert.equal((await view()).catalog?.publication?.canPromote, false);
  const checkedStage = await nextStage();
  assert.deepEqual(await preflight(db, checkedStage), []);
  assert.equal((await view()).catalog?.publication?.canPromote, true);
  const candidate = await command(promote);
  await root`create function fail_promotion() returns trigger language plpgsql as $$ begin if new.event='promote' then raise exception 'building'; end if;return new;end $$`;
  await root`create trigger interrupt_release before insert on workforce.catalog for each row execute function fail_promotion()`;
  assert.equal((await request(candidate, owner)).status, 503);
  assert.equal((await personal(db))?.release, 1);
  await root`drop trigger interrupt_release on workforce.catalog`;
  await root`drop function fail_promotion()`;
  assert.equal((await request(candidate, owner)).status, 200);
  assert.deepEqual(await recordReadback(db, live), ["stale"]);
  assert.equal(await personal(db), undefined);
  assert.deepEqual(await recordReadback(db, checkedStage), ["stale"]);
  assert.equal(await personal(db), undefined);
  await verifyActive(2);
  const before = await sample(2);
  assert.equal(await limit(), 256000);
  assert.deepEqual(await recordReadback(db, { ...before, seen: { ...before.seen, count: 0 } }), [
    "count",
  ]);
  assert.equal(await personal(db), undefined);
  await push(14);
  assert.equal((await view()).catalog?.publication?.waiting, true);
  const delayed = await sample(2);
  assert.deepEqual(await recordReadback(db, { ...delayed, seen: { ...delayed.seen, cli: null } }), [
    "cli",
  ]);
  assert.equal((await view()).catalog?.publication?.waiting, true);
  assert.equal(await personal(db), undefined);
  assert.deepEqual(await recordReadback(db, delayed), ["stale"]);
  await verifyActive(2);
  assert.equal(await personal(db), undefined);
  await verifyActive(3);
  const corrected = await personal(db);
  assert.equal(corrected?.release, 3);
  assert.equal(corrected.offers.find((m) => m.id === "luna")?.name, "GPT-6 Luna");
  assert.equal((await view()).catalog?.status, "automatic");
  await push(15);
  assert.equal((await view()).catalog?.changes[0]?.kind, "restriction");
  await act({ kind: "reject" });
  assert.equal((await view()).catalog?.limits.find((m) => m.id === "luna")?.context, 64000);
  assert.equal((await view()).catalog?.status, "rejected");
  assert.equal((await request(await command(approve), owner)).status, 409);
  await verifyActive(4);
  assert.equal(await limit(), 64000);
  const caller = {
    scope: "opaque",
    device: "host",
    tenant: "personal",
    payer: "fixture",
    extra: true,
    plan: "free",
  } as const;
  const calls = streams<Tariff>();
  const open = await personal(db);
  assert(open);
  const requestModel = {
    operation: crypto.randomUUID(),
    attempt: crypto.randomUUID(),
    plan: "free",
    funding: "extra",
    offer: "flash",
    input: 100,
    output: 30,
    release: open.release,
    version: open.version,
  };
  const start = (user: Parameters<typeof calls.start>[0], body: unknown) =>
    snapshot(db, (s, checked, at) =>
      calls.start(user, body, (intent) => resolve(s, checked, at, intent, "eu")),
    );
  assert.equal(await start(undefined, requestModel), false);
  for (const change of [
    { operation: requestModel.attempt },
    { plan: "pro" },
    { funding: "included" },
    { version: 0 },
  ])
    assert.equal(await start(caller, { ...requestModel, ...change }), false);
  assert.equal(await start({ ...caller, extra: false }, requestModel), false);
  assert.equal(await start(caller, requestModel), true);
  assert.equal(await start(caller, { ...requestModel, operation: crypto.randomUUID() }), false);
  assert.equal(await start(caller, requestModel), false);
  assert.equal(
    await start(caller, {
      ...requestModel,
      operation: requestModel.operation.toUpperCase(),
      attempt: requestModel.attempt.toUpperCase(),
    }),
    false,
  );
  const upstream = laboratory(rehearsal)
    .provider({ parts: 3, result: "complete" })
    .body?.getReader();
  assert(upstream);
  const startFrame = await upstream.read();
  assert(!startFrame.done);
  let units = startFrame.value.length;
  await push(16);
  await verifyActive(5);
  const after = await personal(db);
  assert(after && !after.offers.some((m) => m.id === "flash"));
  const retry = { ...requestModel, operation: crypto.randomUUID(), attempt: crypto.randomUUID() };
  assert.equal(await start(caller, retry), false);
  assert.equal(await start(caller, { ...retry, version: after.version }), false);
  for (;;) {
    const frame = await upstream.read();
    if (frame.done) break;
    units += frame.value.length;
  }
  assert.equal(units, 3);
  const finish = (payer: string, amount = units) =>
    calls.finish({ ...caller, payer }, requestModel.operation, requestModel.attempt, amount);
  assert.equal(finish("other"), undefined);
  assert.equal(calls.finish(caller, crypto.randomUUID(), requestModel.attempt, units), undefined);
  assert.equal(calls.finish(caller, requestModel.operation, crypto.randomUUID(), units), undefined);
  const receipt = finish(caller.payer);
  assert(receipt && !receipt.replay && receipt.release === 3);
  assert.deepEqual(finish(caller.payer), { ...receipt, replay: true });
  assert.equal(finish(caller.payer)?.rate.revision, 1);
  assert.equal(finish(caller.payer, 4), undefined);
  assert.equal(calls.settled, 1);
  const seen = await sample(5);
  assert(seen);
  assert.deepEqual(await recordReadback(db, { ...seen, seen: { ...seen.seen, cli: open } }), [
    "cli",
  ]);
  assert.deepEqual((await view()).catalog?.publication?.mismatch, ["cli"]);
  await verifyActive(5);
  const last = (await view()).catalog;
  assert.deepEqual(last?.publication?.mismatch, []);
  assert.equal(last?.status, "pending");
  assert.deepEqual(last?.withdrawn, ["flash"]);
  assert.equal(last?.approved, 14);
  assert.equal(await push(14), "stale");
  assert.deepEqual(deskState((await view()).catalog), deskState(last));
  assert.equal((await db`select from workforce.sources`).length, 6);
  console.log(
    "Verified immutable feed, review race, restricted grants, periodic repair and withdrawal",
  );
}
