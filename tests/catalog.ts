import assert from "node:assert/strict";
import type postgres from "postgres";
import { ingest } from "../apps/api/src/publication/store.ts";
import { reconciliation, scheduleCatalog } from "../apps/worker/src/catalog.ts";
import type { Decision } from "../packages/contracts/src/catalog.ts";
import { staffView } from "../packages/contracts/src/staff.ts";
import { row } from "./fixtures/catalog.ts";
import { sessionCookie } from "./fixtures/identity.ts";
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
  const push = (n: number) => ingest(db, row(n), "notification");
  const [scope] =
    await root`with created as (insert into pilot.owners(tenant,account,billing_owner,owner_ref) values(gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),'catalog') returning scope),
 res as (insert into workforce.resource(scope,label) select scope,'Model catalog' from created returning id)
 insert into workforce.catalog_scope(resource) select id from res returning resource`;
  assert.ok(scope);
  const resource = scope.resource;
  assert.deepEqual((await Promise.all([push(11), push(11)])).sort(), ["duplicate", "received"]);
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
  const review = await act(approve, employee);
  assert.equal((await request(exercise(review), employee)).status, 409);
  assert.equal((await request({ ...review, reason: "training" }, employee)).status, 409);
  const contest = await command({ kind: "suspend", id: "luna" }, employee);
  const concurrent = await Promise.all([
    request(contest, employee),
    request(exercise(contest), employee),
  ]);
  assert.deepEqual(concurrent.map((r) => r.status).sort(), [200, 409]);
  if (concurrent[0]?.status === 200) await act({ kind: "resume", id: "luna" }, employee);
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
  const observed = (await view()).catalog;
  assert.equal(await push(12), "duplicate");
  assert.deepEqual((await view()).catalog, observed);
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
  assert.deepEqual((await view()).catalog, mixed);
  const one = await command(approve),
    two = await command(approve);
  const results = await Promise.all([request(one, owner), request(two, owner)]);
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);

  await push(14);
  assert.equal((await view()).catalog?.status, "automatic");
  await push(15);
  assert.equal((await view()).catalog?.changes[0]?.kind, "restriction");
  await act({ kind: "reject" });
  assert.equal((await view()).catalog?.limits.find((m) => m.id === "luna")?.context, 64000);
  assert.equal((await view()).catalog?.status, "rejected");
  assert.equal((await request(await command(approve), owner)).status, 409);
  await push(16);
  const last = (await view()).catalog;
  assert.equal(last?.status, "pending");
  assert.deepEqual(last?.withdrawn, ["flash"]);
  assert.equal(last?.approved, 14);
  assert.equal(await push(14), "stale");
  assert.deepEqual((await view()).catalog, last);
  assert.equal((await db`select from workforce.sources`).length, 6);
  console.log(
    "Verified immutable feed, review race, restricted grants, periodic repair and withdrawal",
  );
}
