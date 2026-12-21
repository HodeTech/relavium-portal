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
  const digest = createHash("sha256").update(JSON.stringify(rows)).digest("hex");
  if (seed) writeFileSync(file, digest, { mode: 0o600, flag: "wx" });
  else assert.equal(readFileSync(file, "utf8"), digest);
}
