import { desk } from "@portal/contracts/catalog";
import type { StaffChange } from "@portal/contracts/staff";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import type postgres from "postgres";
import { z } from "zod";
import { type DB, refuse, reply } from "../access/common.ts";
import { policy as rules } from "./qualification.ts";
import { compare, type Observations } from "./readback.ts";
import {
  accountView,
  correct,
  fresh,
  publish,
  replaceRules,
  summary,
  validUntil,
} from "./release.ts";
import { pending, receive, review, type State, state } from "./review.ts";
import { verifiedSource } from "./source.ts";

async function mismatch(db: DB) {
  const [last] = await db.execute(
    sql`select cardinality(mismatch)>0 as failed from workforce.readback order by sequence desc limit 1`,
  );
  return last?.failed === true;
}
export async function head(db: DB) {
  const [entry] = await db.execute(
    sql`select body, floor(extract(epoch from effective_at)*1000)::float8 as effective from workforce.catalog order by version desc limit 1`,
  );
  if (!entry) return;
  return {
    current: state.parse(JSON.parse(z.string().parse(entry.body))),
    effective: z.int().parse(entry.effective),
  };
}
export async function append(db: DB, next: State, actor: string, event: string) {
  const body = JSON.stringify(state.parse(next));
  await db.execute(
    sql`insert into workforce.catalog(version,source,actor,event,body) values(${next.version},${next.source.revision},${actor},${event},${body})`,
  );
}
// Private push and pull share the same pins and serialized high-water mark.
export async function ingest(
  database: postgres.Sql,
  bytes: Uint8Array,
  channel: "notification" | "poll",
  signal?: AbortSignal,
) {
  const item = verifiedSource(bytes);
  if (!item) return "invalid";
  return drizzle(database).transaction(async (db) => {
    await db.execute(sql`set local lock_timeout='2s'`);
    await db.execute(sql`set local statement_timeout='3s'`);
    const [policy] = await db.execute(sql`select revision from workforce.policy for update`);
    signal?.throwIfAborted();
    const prior = (await head(db))?.current;
    const previous = prior?.source.revision ?? 0;
    const revision = item.source.revision;
    if (revision < previous) return "stale";
    if (revision === previous && channel === "notification") return "duplicate";
    if (revision !== previous) {
      await db.execute(
        sql`insert into workforce.sources(revision,raw,digest) values(${revision},${item.raw},${item.digest})`,
      );
      const authorityRevision = z.int().parse(policy?.revision);
      const received = receive(prior, item.source, authorityRevision);
      const next =
        received.status === "automatic" &&
        prior?.active &&
        prior.approved?.revision === prior.active.source &&
        (await mismatch(db))
          ? { ...received, deferred: prior.active.source }
          : correct(prior, received, authorityRevision, Date.now());
      await append(db, next, "catalog", next.status === "automatic" ? "automatic" : channel);
    }
    const loss = previous ? Math.max(0, revision - previous - (channel === "poll" ? 0 : 1)) : 0;
    await db.execute(sql`insert into workforce.comparison as c(source,checked,missed)
 values(${revision},floor(extract(epoch from clock_timestamp())*1000),${loss})
 on conflict(singleton) do update set source=excluded.source,checked=excluded.checked,missed=c.missed+excluded.missed`);
    signal?.throwIfAborted();
    return revision === previous ? "duplicate" : "received";
  });
}
async function authority(db: DB, actor: string, owner: boolean) {
  const [row] = await db.execute(sql`select c.resource,
 coalesce(bool_or(r.permissions ? 'catalog.review'),false) as review,
 coalesce(bool_or(r.permissions ? 'catalog.publish'),false) as publish
 from workforce.catalog_scope c left join workforce.assignment a on c.resource=a.resource and a.staff=${actor}
 left join workforce.role r on a.role=r.id group by c.resource`);
  if (!row) return;
  return {
    resource: z.uuid().parse(row.resource),
    review: owner || row.review === true,
    publish: owner || row.publish === true,
  };
}
export async function catalogView(db: DB, actor: string, owner: boolean, policy: number) {
  const access = await authority(db, actor, owner);
  if (!access?.review) return;
  const entry = await head(db);
  if (!entry) return;
  const { current, effective } = entry;
  const [comparison] = await db.execute(
    sql`select checked::float8,missed from workforce.comparison where source=${current.source.revision}`,
  );
  const [last] = await db.execute(
    sql`select version,floor(extract(epoch from checked)*1000)::float8 as compared,to_jsonb(mismatch) as issues from workforce.readback order by sequence desc limit 1`,
  );
  const now = Date.now();
  const checked = z.int().parse(comparison?.checked);
  const publication = summary(current, policy, checked, now);
  const preflight = current.stage ? await inspected(db, current, now) : undefined;
  const issues = z.array(z.string()).parse(last?.issues ?? []);
  const problems = issues.length
    ? issues
    : (preflight?.issues ??
      (!last
        ? ["missing"]
        : last.version !== current.version || !fresh(Number(last.compared), now)
          ? ["stale"]
          : []));
  return desk.parse({
    ...access,
    publication: publication
      ? {
          ...publication,
          compared: (issues.length ? last?.compared : (preflight?.at ?? last?.compared)) ?? 0,
          mismatch: problems,
          canPromote:
            !!preflight &&
            problems.length === 0 &&
            !!publish(current, { kind: "promote" }, policy, checked, now),
        }
      : undefined,
    version: current.version,
    source: current.source.revision,
    approved: current.approved?.revision ?? 0,
    status: pending(current, policy) ? "pending" : current.status,
    checked: comparison?.checked,
    missed: comparison?.missed,
    effective,
    recheck: current.status !== "pending" && pending(current, policy),
    changes: current.status !== "pending" && pending(current, policy) ? [] : current.changes,
    suspended: current.suspended,
    withdrawn: current.withdrawn,
    models: current.source.models,
    limits: current.limits,
  });
}
type Command = Extract<StaffChange, { action: "catalog" }>;
export async function moderate(
  db: DB,
  input: Command,
  actor: string,
  owner: boolean,
  policy: number,
) {
  const intent = JSON.stringify(input);
  const [prior] = await db.execute(
    sql`select intent=${intent}::jsonb as same,outcome from workforce.reviews where actor=${actor} and operation=${input.operation}`,
  );
  if (prior) {
    if (!prior.same || prior.outcome === "conflict") return refuse("conflict", 409);
    return prior.outcome === "allowed" ? reply({ recorded: true, outcome: "allowed" }) : refuse();
  }
  async function finish(outcome: "allowed" | "denied" | "conflict") {
    await db.execute(
      sql`insert into workforce.reviews(actor,operation,intent,outcome,revision) values(${actor},${input.operation},${intent}::jsonb,${outcome},${policy})`,
    );
    if (outcome === "allowed") return reply({ outcome, revision: policy });
    return outcome === "denied" ? refuse() : refuse("conflict", 409);
  }
  const access = await authority(db, actor, owner);
  if (actor !== input.actor || access?.resource !== input.resource || !access.review)
    return finish("denied");
  const current = (await head(db))?.current;
  if (
    !current ||
    input.version !== current.version ||
    input.source !== current.source.revision ||
    input.revision !== policy
  )
    return finish("conflict");
  const approval = ["stage", "promote", "restore"].includes(input.decision.kind);
  if (approval && !access.publish) return finish("denied");
  if (
    input.decision.kind === "promote" &&
    ((await mismatch(db)) || (await inspected(db, current, Date.now())).issues.length)
  )
    return finish("conflict");
  const next = approval
    ? publish(current, input.decision, policy, await comparisonTime(db, current), Date.now())
    : review(current, input.decision, actor, policy, Date.now());
  if (!next) return finish("conflict");
  await append(db, next, actor, input.decision.kind);
  return finish("allowed");
}

async function comparisonTime(db: DB, s: State) {
  const [entry] = await db.execute(
    sql`select checked::float8 from workforce.comparison where source=${s.source.revision}`,
  );
  return z.int().parse(entry?.checked);
}
// The private fixture custodian supplies policy separately. No staff command accepts these bytes.
export function configure(database: postgres.Sql, value: unknown) {
  const incoming = rules.parse(value);
  return drizzle(database).transaction(async (db) => {
    await db.execute(sql`select revision from workforce.policy for update`);
    const s = (await head(db))?.current;
    if (!s || incoming.revision <= (s.rules?.revision ?? 0)) return false;
    await append(db, replaceRules(s, incoming, Date.now()), incoming.owner, "policy");
    return true;
  });
}
export async function snapshot<T>(database: postgres.Sql, read: (s: State, checked: number) => T) {
  return drizzle(database).transaction(async (db) => {
    await db.execute(sql`set local lock_timeout='2s'`);
    await db.execute(sql`select revision from workforce.policy for share`);
    const s = (await head(db))?.current;
    if (s) return read(s, (await mismatch(db)) ? 0 : await comparisonTime(db, s));
  });
}
export function personal(database: postgres.Sql) {
  return snapshot(database, (s, checked) =>
    checked ? accountView(s, "free", checked, Date.now()) : undefined,
  );
}

export function recordReadback(database: postgres.Sql, observed: Observations) {
  return drizzle(database).transaction(async (db) => {
    await db.execute(sql`set local lock_timeout='2s'`);
    await db.execute(sql`select revision from workforce.policy for update`);
    const s = (await head(db))?.current;
    if (!s?.active) return ["unpublished"];
    const mismatch = compare(s, "free", await comparisonTime(db, s), Date.now(), observed);
    await db.execute(
      sql`insert into workforce.readback(version,mismatch) values(${s.version},array(select jsonb_array_elements_text(${JSON.stringify(mismatch)}::jsonb)))`,
    );
    if (!mismatch.length && s.deferred) {
      const [staff] = await db.execute(sql`select revision from workforce.policy`);
      const corrected = correct(
        s,
        { ...s, version: s.version + 1 },
        z.int().parse(staff?.revision),
        Date.now(),
      );
      if (corrected.active?.release !== s.active.release)
        await append(db, corrected, "catalog", "automatic");
    }
    return mismatch;
  });
}

async function inspected(db: DB, s: State, at: number) {
  const [row] = await db.execute(
    sql`select version,floor(extract(epoch from checked)*1000)::float8 as at,valid_until::float8 as expires,to_jsonb(mismatch) as issues from workforce.preflight order by sequence desc limit 1`,
  );
  if (!row) return { at: 0, issues: ["missing"] };
  const time = z.int().parse(row.at);
  return {
    at: time,
    issues:
      row.version !== s.version || !fresh(time, at) || Number(row.expires) <= at
        ? ["stale"]
        : z.array(z.string()).parse(row.issues),
  };
}
// A local comparison reads only the proposed release. No callback runs inside this transaction.
export function preview(database: postgres.Sql) {
  return drizzle(database).transaction(async (db) => {
    const [staff] = await db.execute(sql`select revision from workforce.policy for share`);
    const s = (await head(db))?.current;
    if (!s?.stage) return;
    const checked = await comparisonTime(db, s);
    const candidate = publish(
      s,
      { kind: "promote" },
      z.int().parse(staff?.revision),
      checked,
      Date.now(),
    );
    if (candidate) return { candidate, checked };
  });
}
export function preflight(database: postgres.Sql, observed: Observations) {
  return drizzle(database).transaction(async (db) => {
    const [staff] = await db.execute(sql`select revision from workforce.policy for update`);
    const s = (await head(db))?.current;
    if (!s?.stage) return;
    const checked = await comparisonTime(db, s);
    const now = Date.now();
    const candidate = publish(s, { kind: "promote" }, z.int().parse(staff?.revision), checked, now);
    if (!candidate) return;
    const issues = compare(candidate, "free", checked, now, observed);
    await db.execute(
      sql`insert into workforce.preflight(version,valid_until,mismatch) values(${s.version},${validUntil(candidate, now)},array(select jsonb_array_elements_text(${JSON.stringify(issues)}::jsonb)))`,
    );
    return issues;
  });
}
