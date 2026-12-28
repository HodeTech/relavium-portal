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
    "workforce.inspection",
    "workforce.management",
    "workforce.plan_notice",
    "workforce.suspensions",
    "campaigns.revision",
    "campaigns.expense",
    "campaigns.decision",
    "campaigns.redemption",
    "campaigns.consent",
    "campaigns.capture",
    "helpdesk.ticket",
    "helpdesk.event",
    "helpdesk.audit",
    "helpdesk.mailbox",
    "helpdesk.inbound",
    "helpdesk.quarantine",
    "helpdesk.delivery",
    "workforce.claims",
    "workforce.catalog_scope",
    "workforce.readback",
    "workforce.preflight",
    "metering.journal",
    "metering.costs",
    "checkout.settings",
    "checkout.orders",
    "checkout.ticks",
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
    "mail.review_completion",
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
  const schemas = [
    "pilot",
    "identity",
    "workforce",
    "metering",
    "checkout",
    "mail",
    "helpdesk",
    "campaigns",
  ];
  const namespaces =
    await db`select nspname,nspowner::regrole::text as owner,nspacl::text as privileges
    from pg_namespace where nspname in ${db(schemas)} order by 1`;
  const definitions = await db`select pg_get_functiondef(p.oid) as body, proacl::text as privileges,
    proowner::regrole::text as owner from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname in ${db(schemas)} order by 1`;
  const triggers = await db`select pg_get_triggerdef(t.oid) as body, tgenabled from pg_trigger t
    join pg_class c on c.oid=t.tgrelid join pg_namespace n on n.oid=c.relnamespace
    where n.nspname in ${db(schemas)} and not tgisinternal order by 1`;
  const privileges = await db`select n.nspname,c.relname,c.relowner::regrole::text as owner,
    relrowsecurity,relforcerowsecurity,relacl::text,attname,attacl::text,attnotnull,attidentity,attgenerated,
    pg_get_expr(d.adbin,d.adrelid) as expression
    from pg_class c join pg_namespace n on n.oid=c.relnamespace join pg_attribute a on a.attrelid=c.oid
    left join pg_attrdef d on d.adrelid=c.oid and d.adnum=a.attnum
    where n.nspname in ${db(schemas)} and attnum>0 and not attisdropped order by 1,2,attname`;
  const policies =
    await db`select * from pg_policies where schemaname in ${db(schemas)} order by schemaname,tablename,policyname`;
  const constraints = await db`select n.nspname,conrelid::regclass::text as relation,conname,
    pg_get_constraintdef(c.oid) as definition,convalidated from pg_constraint c join pg_namespace n on n.oid=c.connamespace
    where n.nspname in ${db(schemas)} order by 1,2,3,4`;
  const indexes = await db`select pg_get_indexdef(i.indexrelid) as definition,indisvalid,indisready
    from pg_index i join pg_class c on c.oid=i.indrelid join pg_namespace n on n.oid=c.relnamespace
    where n.nspname in ${db(schemas)} order by 1`;
  const roles = await db`select rolname,rolsuper,rolbypassrls,rolinherit,rolcanlogin,
    array(select roleid::regrole::text from pg_auth_members where member=r.oid order by 1) as grants
    from pg_roles r where left(rolname,2)='p_' order by 1`;
  digest.update(
    JSON.stringify([
      definitions,
      triggers,
      privileges,
      policies,
      constraints,
      indexes,
      roles,
      namespaces,
    ]),
  );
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
