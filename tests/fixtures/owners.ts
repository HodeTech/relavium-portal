import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type postgres from "postgres";
import { environment } from "../environment.ts";
// Hash canonical rows on the private writer. Never persist or print individual proofs.
export async function verifySnapshot(db: postgres.Sql, seed = false) {
  const file = join(environment().socket, "access-digest");
  const digest = createHash("sha256");
  for (const table of [
    "identity.member",
    "identity.principal",
    "identity.account",
    "identity.history",
    "identity.session",
    "identity.verification",
    "identity.claims",
    "identity.challenge",
    "identity.deviceCode",
    "identity.connection",
    "identity.notice",
    "identity.allowance",
    "identity.observations",
    "identity.spending_preview",
    "pilot.owners",
    "pilot.devices",
    "pilot.authority",
    "pilot.access_history",
    "workforce.principal",
    "workforce.session",
    "workforce.interventions",
    "workforce.finance_refusals",
    "workforce.claims",
    "workforce.catalog_scope",
    "workforce.readback",
    "workforce.preflight",
    "metering.journal",
    "metering.costs",
    "checkout.settings",
    "checkout.orders",
    "metering.decisions",
    "checkout.exceptions",
    "checkout.closures",
    "checkout.refusals",
    "checkout.evidence",
    "checkout.conflicts",
    "checkout.notices",
    "mail.stream",
    "mail.job",
    "mail.event",
    "mail.review",
    "checkout.merchants",
    "checkout.methods",
    "checkout.routes",
    "checkout.links",
    "checkout.deliveries",
    "checkout.delivery_conflicts",
    "checkout.document_access",
    "workforce.sources",
    "workforce.catalog",
    "workforce.comparison",
    "workforce.reviews",
  ]) {
    const rows = await db`select to_jsonb(t)::text as item from ${db(table)} t order by 1`;
    digest.update(JSON.stringify([table, rows.map((r) => r.item)]));
  }
  const definitions = await db`select pg_get_functiondef(oid) as body, proacl::text as privileges
    from pg_proc where pronamespace in ('metering'::regnamespace,'checkout'::regnamespace,'mail'::regnamespace) order by 1`;
  const triggers = await db`select pg_get_triggerdef(oid) as body, tgenabled from pg_trigger
    where (tgrelid in ('metering.journal'::regclass,'identity.challenge'::regclass,'identity.notice'::regclass,'identity.member'::regclass) or tgrelid in
      (select oid from pg_class where relnamespace in ('checkout'::regnamespace,'mail'::regnamespace))) and not tgisinternal order by 1`;
  const privileges = await db`select relname,relrowsecurity,relforcerowsecurity,relacl::text,
    attname,attacl::text from pg_class c join pg_attribute a on a.attrelid=c.oid
    where relnamespace in ('checkout'::regnamespace,'mail'::regnamespace) and attnum>0 order by relname,attname`;
  const policies =
    await db`select * from pg_policies where schemaname in ('checkout','mail') order by tablename,policyname`;
  const constraints = await db`select conname,pg_get_constraintdef(oid) as definition
    from pg_constraint where connamespace in ('checkout'::regnamespace,'mail'::regnamespace) order by conname,definition`;
  digest.update(JSON.stringify([definitions, triggers, privileges, policies, constraints]));
  const hash = digest.digest("hex");
  if (seed) writeFileSync(file, hash, { mode: 0o600, flag: "wx" });
  else assert.equal(readFileSync(file, "utf8"), hash);
}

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
