import type { CustomerAction } from "@portal/contracts/access";
import { cases, costSums, pastAlerts, type StaffAction } from "@portal/contracts/staff";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { type DB, refuse, reply } from "../access/common.ts";
import { successful } from "./activity.ts";
import { portfolio } from "./controls.ts";
import { apply, type Entry, event, replay } from "./journal.ts";
import { current, Denied, time } from "./model.ts";
import { project } from "./projection.ts";
import { append, instant } from "./store.ts";
import { anniversary } from "./windows.ts";

export async function history(db: DB, scope: string, sid: string) {
  const rows = await db.execute<Entry>(
    sql`select sequence,body,result from metering.entries(${scope},${sid}) order by sequence`,
  );
  return replay(Array.from(rows), scope);
}
export async function personal(db: DB, owner: string, scope: string, sid: string) {
  return (await personalView(db, owner, scope, sid)).usage;
}
export async function personalView(db: DB, owner: string, scope: string, sid: string) {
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
      { actor: owner, sid },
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
    );
  } else if (!h.book.individual) {
    // A new tie decision must never contradict a cached usage-1 at the same sequence.
    await append(
      db,
      scope,
      h,
      { actor: owner, sid },
      `adopt-${crypto.randomUUID()}`,
      { type: "adopt" },
      now,
    );
  }
  const term = current(h.book);
  return {
    usage: project(h.book, scope, now),
    success: successful(h.book),
    period: {
      anchor: term.anchor,
      end: term.plan === "Free" ? null : anniversary(term.anchor, term.months) + term.paused,
    },
  };
}
function matchesPreview(
  book: Awaited<ReturnType<typeof history>>["book"],
  c: Extract<CustomerAction, { action: "preview-spending" }>,
  observed: number,
) {
  return (
    c.sequence === book.seq &&
    observed === c.revision &&
    book.term?.id === c.term &&
    c.expected === book.policy.revision
  );
}
export async function spending(
  db: DB,
  owner: string,
  sid: string,
  observed: number,
  c: Extract<CustomerAction, { action: "spending" | "preview-spending" }>,
) {
  let h = await history(db, c.scope, sid);
  // A first write has no observed usage. Open or adopt, then require a fresh view.
  if (!h.book.term || !h.book.individual) {
    await personal(db, owner, c.scope, sid);
    h = await history(db, c.scope, sid);
    observed = 0;
  }
  const id = `pref-${c.operation}`;
  const previous = h.prior.get(id)?.input;
  if (previous && previous.type !== "choice") return refuse("conflict", 409);
  const now = await instant(db);
  const intent = JSON.stringify([c.scope, c.revision, c.term, c.expected, c.operation, c.change]);
  if (c.action === "preview-spending") {
    if (previous || !matchesPreview(h.book, c, observed)) return refuse("conflict", 409);
    const expires = project(h.book, c.scope, now).refreshAt;
    function previewChange() {
      // Project an isolated copy for this request. No consent or journal write.
      try {
        apply(h.book, {
          version: "ledger-1",
          rules: "individual-1",
          guards: 2,
          id,
          actor: owner,
          at: now,
          input: { type: "policy", expected: c.expected, change: c.change },
        });
      } catch (error) {
        if (error instanceof Denied) return refuse("conflict", 409);
        throw error;
      }
    }
    const denied = previewChange();
    if (denied) return denied;
    const preview = project(h.book, c.scope, now);
    await db.execute(sql`insert into identity.spending_preview values(${sid},${intent}::jsonb,${c.sequence},${expires})
      on conflict(sid) do update set intent=excluded.intent,ordinal=excluded.ordinal,expires=excluded.expires`);
    return reply(preview);
  }
  if (!previous) {
    const valid = await db.execute(
      sql`select from identity.spending_preview where sid=${sid} and intent=${intent}::jsonb and ordinal=${h.book.seq} and expires>${now}`,
    );
    if (!valid.length) observed = 0;
  }
  try {
    await append(
      db,
      c.scope,
      h,
      { actor: owner, sid },
      id,
      {
        type: "choice",
        term: c.term,
        revision: c.revision,
        observed: previous?.observed ?? observed,
        change: c.change,
        expected: c.expected,
      },
      now,
    );
    if (!h.book.decisions.get(id)) return refuse("conflict", 409);
    return reply({ saved: true, policyRevision: c.expected + 1 });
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
  if (incidents.length) {
    const resources = await db.execute(
      sql`select scope,min(label) as label from workforce.resource group by scope having count(*)=1`,
    );
    const labels = new Map(resources.map((r) => [r.scope, z.string().parse(r.label)]));
    for (const item of incidents) item.label = labels.get(item.scope);
  }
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
  function respond(status: unknown) {
    if (status === "allowed") return reply({ resolved: true });
    if (status === "pending") return refuse("pending-work", 409);
    if (status === "denied") return refuse();
    return refuse("conflict", 409);
  }
  async function record(outcome: string) {
    await db.execute(
      sql`insert into workforce.interventions(actor,decision,intent,revision,outcome) values(${actor},${c.decision},${intent}::jsonb,${revision},${outcome})`,
    );
    return respond(outcome);
  }
  if (!owner || c.actor !== actor) return prior ? refuse() : record("denied");
  if (prior) return respond(prior.same ? prior.outcome : "conflict");
  if (c.revision !== revision) return record("conflict");
  const input = { type: "release", incident: c.incident, reason: c.reason };
  const item = event.parse({
    version: "ledger-1",
    rules: "individual-1",
    guards: 2,
    id: `resolve-${c.decision}`,
    at: await instant(db),
    actor,
    input,
  });
  const effect = JSON.stringify({ closed: c.incident, reason: c.reason });
  const [result] = await db.execute(
    sql`select metering.close_case(${c.scope},${sid},${JSON.stringify(item)},${effect}) as outcome`,
  );
  return record(z.enum(["allowed", "conflict", "pending"]).parse(result?.outcome));
}
