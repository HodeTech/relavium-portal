import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type postgres from "postgres";
import { environment } from "../environment.ts";
export async function verifyOwners(db: postgres.Sql, seed = false) {
  const file = join(environment().socket, "owner-digest");
  const rows =
    await db`select principal,email,scope,tenant,account,billing_owner,plan from identity.member
  join identity.principal on id=principal join pilot.owners using(scope) order by principal`;
  const grants = await db`select * from workforce.assignment order by staff,resource,role`;
  const roles = await db`select * from workforce.role order by id`;
  const audit = await db`select * from workforce.audit order by sequence`;
  const resources = await db`select id,scope,label from workforce.resource order by id`;
  const directory = await db`select id,active,owner from workforce.principal order by id`;
  const changes = await db`select * from workforce.directory_history order by revision`;
  const policy = await db`select revision from workforce.policy`;
  const digest = createHash("sha256")
    .update(JSON.stringify([rows, grants, roles, audit, resources, directory, changes, policy]))
    .digest("hex");
  if (seed) writeFileSync(file, digest, { mode: 0o600, flag: "wx" });
  else assert.equal(readFileSync(file, "utf8"), digest);
}
