import type { CustomerAction } from "@portal/contracts/access";
import { cases, costSums, type StaffAction } from "@portal/contracts/staff";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { type DB, refuse, reply } from "../access/common.ts";
import { portfolio } from "./controls.ts";
import { type Entry, replay } from "./journal.ts";
import { Denied, time } from "./model.ts";
import { project } from "./projection.ts";
import { append } from "./store.ts";

async function history(db: DB, scope: string, sid: string) {
  const rows = await db.execute<Entry>(
    sql`select sequence,body,result from metering.entries(${scope},${sid}) order by sequence`,
  );
  return replay(Array.from(rows));
}
async function instant(db: DB) {
  const [row] = await db.execute(
    sql`select floor(extract(epoch from clock_timestamp())*1000)::float8 as now`,
  );
  return time.parse(row?.now);
}
export async function personal(db: DB, owner: string, scope: string, sid: string) {
  const h = await history(db, scope, sid);
  const now = await instant(db);
  if (!h.book.seq) {
    // Opt-in private workspace only. Use an explicit, reproducible synthetic Free anchor.
    const [person] = await db.execute(
      sql`select floor(extract(epoch from "createdAt")*1000)::float8 as anchor from identity.principal where id=${owner}`,
    );
    const anchor = time.parse(person?.anchor);
    await append(
      db,
      scope,
      h,
      owner,
      "opening",
      {
        type: "term",
        term: "personal",
        plan: "Free",
        anchor,
        months: 1,
        calendar: "utc-clamp-fixture",
      },
      now,
      sid,
    );
  }
  return project(h.book, scope, now);
}
export async function spending(
  db: DB,
  owner: string,
  sid: string,
  c: Extract<CustomerAction, { action: "spending" }>,
) {
  const h = await history(db, c.scope, sid);
  if (!h.book.term) return refuse("conflict", 409);
  try {
    await append(
      db,
      c.scope,
      h,
      owner,
      `pref-${c.operation}`,
      { type: "policy", change: c.change, expected: c.expected },
      await instant(db),
      sid,
    );
    return reply({ saved: true, revision: c.expected + 1 });
  } catch (e) {
    if (e instanceof Denied) return refuse("conflict", 409);
    throw e;
  }
}
export async function report(db: DB, sid: string) {
  const now = await instant(db),
    date = new Date(now);
  const start = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1);
  const [row] = await db.execute(sql`select metering.report(${sid},${start},${now + 1}) as report`);
  const { sums, incidents } = z
    .strictObject({ sums: costSums, incidents: cases })
    .parse(row?.report);
  return { ...portfolio(sums, now), incidents };
}
export async function resolve(
  db: DB,
  actor: string,
  sid: string,
  c: Extract<StaffAction, { action: "resolve" }>,
) {
  const h = await history(db, c.scope, sid);
  try {
    await append(
      db,
      c.scope,
      h,
      actor,
      `resolve-${c.incident}`,
      { type: "release", incident: c.incident, reason: c.reason },
      await instant(db),
      sid,
    );
    return reply({ resolved: true });
  } catch (e) {
    if (e instanceof Denied) return refuse("conflict", 409);
    throw e;
  }
}
