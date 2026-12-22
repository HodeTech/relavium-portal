import type { CustomerAction } from "@portal/contracts/access";
import { cases, costSums, pastAlerts, type StaffAction } from "@portal/contracts/staff";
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
  if (!h.book.term) {
    const [person] = await db.execute(
      sql`select metering.activation(${scope},${sid})::float8 as anchor`,
    );
    const anchor = time.parse(person?.anchor);
    await append(
      db,
      scope,
      h,
      owner,
      `opening-${crypto.randomUUID()}`,
      {
        type: "term",
        term: "personal",
        plan: "Free",
        anchor,
        months: 1,
        calendar: "utc-activation-1",
      },
      now,
      sid,
    );
  } else if (!h.book.individual) {
    // A new tie decision must never contradict a cached usage-1 at the same sequence.
    await append(db, scope, h, owner, `adopt-${crypto.randomUUID()}`, { type: "adopt" }, now, sid);
  }
  return project(h.book, scope, now);
}
export async function spending(
  db: DB,
  owner: string,
  sid: string,
  observed: number,
  c: Extract<CustomerAction, { action: "spending" }>,
) {
  let h = await history(db, c.scope, sid);
  // A first write has no observed term. Open Free as for a read, then retain the refusal.
  if (!h.book.term) {
    await personal(db, owner, c.scope, sid);
    h = await history(db, c.scope, sid);
    observed = 0;
  }
  const id = `pref-${c.operation}`;
  const previous = h.prior.get(id)?.input;
  if (previous && previous.type !== "choice") return refuse("conflict", 409);
  try {
    await append(
      db,
      c.scope,
      h,
      owner,
      id,
      {
        type: "choice",
        term: c.term,
        revision: c.revision,
        observed: previous?.observed ?? observed,
        change: c.change,
        expected: c.expected,
      },
      await instant(db),
      sid,
    );
    if (!h.book.decisions.get(id)) return refuse("conflict", 409);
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
  const { sums, incidents, previous } = z
    .strictObject({ sums: costSums, incidents: cases, previous: pastAlerts })
    .parse(row?.report);
  return { ...portfolio(sums, now), incidents, previous };
}
export async function resolve(
  db: DB,
  actor: string,
  sid: string,
  owner: boolean,
  revision: number,
  c: Extract<StaffAction, { action: "resolve" }>,
) {
  const intent = JSON.stringify(c);
  const previous = await db.execute(
    sql`select outcome,intent=${intent}::jsonb as same from workforce.interventions where actor=${actor} and decision=${c.decision}`,
  );
  const prior = previous[0];
  const respond = (status: unknown) =>
    status === "allowed"
      ? reply({ resolved: true })
      : status === "denied"
        ? refuse()
        : refuse("conflict", 409);
  async function record(outcome: string) {
    await db.execute(
      sql`insert into workforce.interventions(actor,decision,intent,revision,outcome) values(${actor},${c.decision},${intent}::jsonb,${revision},${outcome})`,
    );
    return respond(outcome);
  }
  if (!owner || c.actor !== actor) return prior ? refuse() : record("denied");
  if (prior) return respond(prior.same ? prior.outcome : "conflict");
  if (c.revision !== revision) return record("conflict");
  const h = await history(db, c.scope, sid);
  if (h.book.incident !== c.incident) return record("conflict");
  try {
    await append(
      db,
      c.scope,
      h,
      actor,
      `resolve-${crypto.randomUUID()}`,
      { type: "release", incident: c.incident, reason: c.reason },
      await instant(db),
      sid,
    );
    return record("allowed");
  } catch (e) {
    if (e instanceof Denied) return record("conflict");
    throw e;
  }
}
