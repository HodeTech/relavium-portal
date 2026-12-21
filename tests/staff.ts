import assert from "node:assert/strict";
import type postgres from "postgres";
import { capability, staffView } from "../packages/contracts/src/staff.ts";
import { admin, lab, portal } from "./fixtures/identity.ts";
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
    const res = await request(signin);
    assert.equal(res.status, 200);
    return res.headers.get("set-cookie")?.split(";")[0] ?? "";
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
  const initial = await read();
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
  for (const permission of capability.options) {
    const input = { ...check, permission, operation: crypto.randomUUID() };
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
  assert.equal((await request(revoke, owner)).status, 200);
  assert.equal((await request(stale, worker)).status, 409);
  const after = await read(worker);
  assert.deepEqual(after.resources, []);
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
    await root`select actor,target,action,reason,prior_revision,revision,outcome,changed_at from workforce.audit order by sequence`;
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
  await assert.rejects(db`delete from workforce.audit`, { code: "42501" });
  await assert.rejects(root`truncate workforce.audit`, { code: "55000" });
  console.log("Independent staff grants, audit, cross-origin refusals and live revocation passed");
}
