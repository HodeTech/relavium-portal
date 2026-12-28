import assert from "node:assert/strict";
import type postgres from "postgres";
import {
  capability,
  type StaffChange,
  staffView,
  timelineReply,
} from "../packages/contracts/src/staff.ts";
import { admin, lab, portal, sessionCookie } from "./fixtures/identity.ts";
import { directory } from "./fixtures/staff.ts";
export async function staffSuite(root: postgres.Sql, identity: postgres.Sql, db: postgres.Sql) {
  const { api, verify, request } = directory(db);
  await root`insert into workforce.principal(id,name,email,owner,"emailVerified","createdAt","updatedAt")
 select x,x,x||'@staff.invalid',x='owner',true,now(),now() from unnest(array['owner','staff','reviewer']) x`;
  await root`insert into workforce.resource(scope,label) select scope,'Case '||row_number() over(order by scope)
 from identity.member where active`;
  const signin = { action: "signin" };
  const event = crypto.randomUUID();
  for (const extra of [
    { userVerified: false },
    { audience: portal },
    { method: "password" },
    { expires: 0 },
  ]) {
    verify("owner", extra);
    assert.equal((await request(signin)).status, 403);
  }
  async function login(person: string) {
    verify(person, person === "owner" ? { event } : {});
    return sessionCookie(await request(signin), "staff");
  }
  const owner = await login("owner");
  verify("owner", { event });
  assert.equal((await request(signin)).status, 403);
  const worker = await login("staff");
  const view = { action: "view" };
  const read = async (cookie = owner) =>
    staffView.parse(await (await request(view, cookie)).json());
  const account = lab(identity);
  account.offer("bob@example.invalid", "two");
  const signed = await account.request({ action: "login", issuer: "github", language: "en" });
  const browser = signed.headers.get("set-cookie")?.split(";")[0] ?? "";
  assert.equal((await request(view, browser)).status, 401);
  assert.equal((await account.request(view, owner)).status, 401);
  assert.equal((await request(view, owner, portal)).status, 403);
  assert.equal((await api.request(`${admin}/private/v1/account`)).status, 404);
  await assert.rejects(identity`select * from workforce.principal`, { code: "42501" });
  await assert.rejects(db`select * from identity.principal`, { code: "42501" });
  assert.equal((await request(view, `${owner}x`)).status, 401);
  assert.equal((await request(view, owner)).headers.has("set-cookie"), false);
  const initial = await read();
  const summary = { action: "mail-summary", actor: "owner", revision: initial.revision };
  assert.deepEqual(await (await request(summary, owner)).json(), { actor: "owner", rows: [] });
  for (const [actor, key] of [
    ["owner", worker],
    ["staff", worker],
    ["staff", owner],
  ] as const)
    assert.equal((await request({ ...summary, actor }, key)).status, 403);
  assert.equal((await request({ ...summary, revision: initial.revision + 1 }, owner)).status, 409);
  const { scope, revision } = await (await account.request(view, browser)).json();
  const personal = { action: "notices", scope, revision };
  assert.deepEqual(await (await account.request(personal, browser)).json(), { scope, rows: [] });
  assert.equal(
    (await account.request({ ...personal, scope: crypto.randomUUID() }, browser)).status,
    409,
  );
  assert.ok(initial.budget);
  assert.equal((await read(worker)).budget, undefined);
  const [one, two] = initial.resources;
  assert.ok(one && two);
  const id = crypto.randomUUID();
  const common = {
    actor: "owner",
    operation: crypto.randomUUID(),
    reason: "access-review",
    revision: initial.revision,
  };
  const save = {
    ...common,
    action: "save",
    role: {
      id,
      label: "Customer care",
      permissions: ["support", "payment.read", "catalog.review"],
    },
  };
  assert.equal((await request(save, worker)).status, 403);
  assert.equal((await request(save, owner)).status, 200);
  assert.equal((await request(save, owner)).status, 200);
  assert.equal((await request({ ...save, reason: "training" }, owner)).status, 409);
  const grant = {
    ...common,
    action: "assign",
    staff: "staff",
    role: id,
    resource: one.id,
    enabled: true,
    operation: crypto.randomUUID(),
    revision: initial.revision + 1,
  };
  assert.equal((await request(grant, owner)).status, 200);
  const authorized = await read(worker);
  assert.deepEqual(authorized.staff, []);
  assert.deepEqual(authorized.roles, []);
  assert.equal(authorized.resources.length, 1);
  const check = {
    actor: "staff",
    action: "exercise",
    resource: one.id,
    reason: "case-review",
    revision: authorized.revision,
  };
  const inquiry = { ...check, action: "timeline", offset: 0 };
  const payments = timelineReply.parse(await (await request(inquiry, worker)).json());
  assert.equal(payments.report, null);
  assert.deepEqual(payments.payments, []);
  assert.equal((await request({ ...inquiry, resource: two.id }, worker)).status, 403);
  assert.equal((await request({ ...inquiry, actor: "owner" }, worker)).status, 409);
  assert.equal((await request({ ...inquiry, offset: -1 }, worker)).status, 400);
  assert.equal((await request(inquiry, browser)).status, 401);
  const allowed = { ...check, permission: "support", operation: crypto.randomUUID() };
  for (const permission of capability.options) {
    const input =
      permission === "support" ? allowed : { ...check, permission, operation: crypto.randomUUID() };
    assert.equal(
      (await request(input, worker)).status,
      save.role.permissions.includes(permission) ? 200 : 403,
    );
  }
  assert.equal(
    (
      await request(
        { ...check, permission: "support", operation: crypto.randomUUID(), resource: two.id },
        worker,
      )
    ).status,
    403,
  );
  const stale = { ...check, permission: "payment.read", operation: crypto.randomUUID() };
  const revoke = {
    ...grant,
    enabled: false,
    operation: crypto.randomUUID(),
    revision: authorized.revision,
  };
  assert.equal((await request(allowed, worker)).status, 200);
  assert.equal((await request(revoke, owner)).status, 200);
  assert.equal((await request(allowed, worker)).status, 409);
  const [receipt] =
    await root`select rehearsal,before_state is null as absent from workforce.audit where operation=${allowed.operation}`;
  assert.ok(receipt?.rehearsal && receipt.absent);
  assert.equal((await request(stale, worker)).status, 409);
  const after = await read(worker);
  assert.deepEqual(after.resources, []);
  assert.equal((await request(inquiry, worker)).status, 409);
  assert.equal((await request({ ...inquiry, revision: after.revision }, worker)).status, 403);
  assert.equal(
    (await request({ ...stale, operation: crypto.randomUUID(), revision: after.revision }, worker))
      .status,
    403,
  );
  assert.equal(
    (await request({ ...grant, operation: crypto.randomUUID(), revision: after.revision }, owner))
      .status,
    200,
  );
  const audits =
    await root`select actor,target,action,reason,scope,operation,prior_revision,revision,outcome,changed_at from workforce.audit order by sequence`;
  assert.equal(audits.length, capability.options.length + 8);
  assert.ok(
    audits.every(
      (row) =>
        row.actor &&
        row.target &&
        row.reason &&
        row.changed_at &&
        row.revision >= row.prior_revision,
    ),
  );
  assert.ok(
    audits.some(
      (row) => row.actor === "staff" && row.action === "refund" && row.outcome === "denied",
    ),
  );
  assert.equal(audits.find((r) => r.operation === stale.operation)?.scope, null);
  assert.ok(audits.find((r) => r.actor === "staff" && r.outcome === "allowed")?.scope);
  assert.ok(audits.every((r) => r.outcome === "allowed" || r.scope === null));
  assert.equal((await request(stale, worker)).status, 409);
  assert.equal((await request(save, worker)).status, 403);

  const rev = (await read()).revision;
  const personalResource = initial.resources.find((row) => row.id !== initial.campaignResource);
  assert(personalResource);
  for (const permission of capability.options.filter((name) => name.startsWith("campaign."))) {
    const operation = crypto.randomUUID();
    const campaignCheck: StaffChange = {
      action: "exercise",
      reason: "access-review",
      actor: "owner",
      resource: personalResource.id,
      revision: rev,
      permission,
      operation,
    };
    assert.equal((await request(campaignCheck, owner)).status, 403);
    const [denied] =
      await root`select outcome,scope from workforce.audit where operation=${operation}`;
    assert.equal(denied?.outcome, "denied");
    assert.equal(denied?.scope, null);
  }
  const snapshot = await read();
  for (const input of [save, { ...grant, resource: two.id }, revoke]) {
    const operation = crypto.randomUUID();
    assert.equal(
      (await request({ ...input, actor: "staff", revision: rev, operation }, worker)).status,
      403,
    );
    const [receipt] =
      await root`select outcome,scope from workforce.audit where actor='staff' and operation=${operation}`;
    assert.equal(receipt?.outcome, "denied");
    assert.equal(receipt?.scope, null);
  }
  const retained = await read();
  assert.deepEqual(retained.assignments, snapshot.assignments);
  assert.deepEqual(retained.roles, snapshot.roles);
  assert.equal(retained.revision, snapshot.revision);
  const edit = { ...save, revision: rev, role: { ...save.role, permissions: ["support"] } };
  const edits = await Promise.all(
    [1, 2].map(() => request({ ...edit, operation: crypto.randomUUID() }, owner)),
  );
  assert.deepEqual(edits.map((r) => r.status).sort(), [200, 409]);
  assert.deepEqual((await read(worker)).resources[0]?.permissions, ["support"]);
  const expiredPayment = { ...stale, revision: rev + 1, operation: crypto.randomUUID() };
  assert.equal((await request(expiredPayment, worker)).status, 403);
  assert.equal(
    (await request({ ...save, revision: rev + 1, operation: crypto.randomUUID() }, owner)).status,
    200,
  );
  assert.equal((await request(expiredPayment, worker)).status, 403);

  const reviewer = await login("reviewer");
  const assign = { ...grant, staff: "reviewer", revision: rev + 2, operation: crypto.randomUUID() };
  assert.equal((await request(assign, owner)).status, 200);
  const remove = { ...assign, enabled: false, revision: rev + 3, operation: crypto.randomUUID() };
  const exercise = {
    ...stale,
    actor: "reviewer",
    revision: rev + 3,
    operation: crypto.randomUUID(),
  };
  const [decision, withdrawal] = await Promise.all([
    request(exercise, reviewer),
    request(remove, owner),
  ]);
  assert.equal(withdrawal.status, 200);
  const order =
    await root`select operation from workforce.audit where operation in (${remove.operation},${exercise.operation}) order by sequence`;
  assert.equal(order.length, 2);
  assert.equal(decision.status, order[0]?.operation === remove.operation ? 409 : 200);
  assert.deepEqual((await read(reviewer)).resources, []);
  assert.equal(
    (await request({ ...assign, revision: rev + 4, operation: crypto.randomUUID() }, owner)).status,
    200,
  );
  await root`update workforce.principal set active=false where id='reviewer'`;
  assert.equal((await request(view, reviewer)).status, 401);
  await assert.rejects(root`update workforce.principal set active=true where id='reviewer'`, {
    code: "55000",
    message: "Remove assignments before reactivating inactive staff",
  });
  const roster = await read();
  assert.ok(roster.staff.some((p) => p.id === "reviewer" && !p.active));
  assert.equal(
    (await request({ ...remove, revision: roster.revision, operation: crypto.randomUUID() }, owner))
      .status,
    200,
  );
  await root`update workforce.principal set active=true where id='reviewer'`;
  assert.equal((await request(view, reviewer)).status, 401);
  assert.deepEqual((await read(await login("reviewer"))).resources, []);
  const changes = await root`select * from workforce.directory_history order by revision`;
  assert.deepEqual(
    changes.map((row) => [row.target, row.reason, row.previous_active, row.active]),
    [
      ["reviewer", "deactivate", true, false],
      ["reviewer", "reactivate", false, true],
    ],
  );
  assert.ok(changes.every((row) => row.actor && row.changed_at));
  assert.equal(changes[1]?.revision, (await read()).revision);
  await assert.rejects(root`truncate workforce.directory_history`, { code: "55000" });
  await assert.rejects(db`delete from workforce.audit`, { code: "42501" });
  await assert.rejects(root`truncate workforce.audit`, { code: "55000" });
  const leaving = await login("reviewer");
  const signedOut = await request({ action: "signout" }, leaving);
  assert.equal(signedOut.status, 200);
  assert.ok(
    signedOut.headers
      .getSetCookie()
      .some((v) => v.startsWith("__Secure-staff.session_token=") && v.includes("Max-Age=0")),
  );
  assert.equal((await request(view, leaving)).status, 401);
  const expired = await login("reviewer");
  await root`update workforce.session set "expiresAt"=now() where "userId"='reviewer'`;
  assert.equal((await request(view, expired)).status, 401);
  for (const value of ['["unknown"]', '["refund","refund"]', "[{}]", "{}"]) {
    await assert.rejects(
      db`update workforce.role set permissions=${value}::text::jsonb where id=${id}`,
      { code: "23514" },
    );
  }
  await assert.rejects(db`update workforce.policy set revision=revision-1`, { code: "55000" });
  await assert.rejects(root`truncate workforce.policy`, { code: "55000" });
  await assert.rejects(root`update workforce.principal set active=false where owner`, {
    code: "23514",
  });
  await assert.rejects(root`update workforce.principal set owner=false where owner`, {
    code: "55000",
  });
  // Ownership changes on active staff must not remove or require removing existing grants.
  for (const next of ["staff", "owner"]) {
    await root.begin(async (tx) => {
      await tx`update workforce.principal set owner=false where owner`;
      await tx`update workforce.principal set owner=true where id=${next}`;
    });
  }
  assert.equal((await request(view, owner)).status, 401);
  assert.equal((await request(view, worker)).status, 401);
  assert.equal(
    (
      await root`select from workforce.assignment where staff='staff' and role=${id} and resource=${one.id}`
    ).length,
    1,
  );
  assert.equal(
    (await root`select from workforce.directory_history where reason='owner-change'`).length,
    4,
  );
  console.log("Independent staff grants, audit, cross-origin refusals and live revocation passed");
}
