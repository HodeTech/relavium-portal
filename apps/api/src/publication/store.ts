import { desk, freshnessMs, type Plan } from "@portal/contracts/catalog";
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
import { constrain, pending, receive, review, type State, state } from "./review.ts";
import { verifiedSource } from "./source.ts";

async function limits(db: DB) {
  await db.execute(sql`set local lock_timeout='2s'`);
  await db.execute(sql`set local statement_timeout='3s'`);
}
async function clock(db: DB) {
  const [row] = await db.execute(
    sql`select floor(extract(epoch from clock_timestamp())*1000)::float8 as now`,
  );
  return z.int().parse(row?.now);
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
export async function append(
  db: DB,
  next: State,
  actor: string,
  event: string,
  operation?: string,
) {
  const body = JSON.stringify(state.parse(next));
  await db.execute(
    sql`insert into workforce.catalog(version,source,actor,event,body,operation) values(${next.version},${next.source.revision},${actor},${event},${body},${operation ?? null})`,
  );
}
// Private push and pull share the same pins and serialized high-water mark.
export async function ingest(
  database: postgres.Sql,
  bytes: Uint8Array,
  channel: "notification" | "poll",
  signal?: AbortSignal,
) {
  signal?.throwIfAborted();
  const item = verifiedSource(bytes);
  if (!item) return "invalid";
  return await drizzle(database).transaction(async (db) => {
    await limits(db);
    const [policy] = await db.execute(sql`select revision from workforce.policy for update`);
    signal?.throwIfAborted();
    const prior = (await head(db))?.current;
    const previous = prior?.source.revision ?? 0;
    const revision = item.source.revision;
    if (revision < previous) return "stale";
    if (revision === previous && channel === "notification") return "duplicate";
    let now: number;
    if (revision !== previous) {
      await db.execute(
        sql`insert into workforce.sources(revision,raw,digest) values(${revision},${item.raw},${item.digest})`,
      );
      const authorityRevision = z.int().parse(policy?.revision);
      const received = receive(prior, item.source, authorityRevision);
      const active =
        prior?.active && received.status === "automatic"
          ? await inspected(db, prior, "readback")
          : undefined;
      now = await clock(db);
      const verified = !active || matches(active, now);
      const next = correct(prior, received, authorityRevision, now, verified);
      await append(db, next, "catalog", next.status === "automatic" ? "automatic" : channel);
    } else now = await clock(db);
    const delivered = channel === "poll" ? 0 : 1;
    const loss = previous ? Math.max(0, revision - previous - delivered) : 0;
    await db.execute(sql`insert into workforce.comparison as c(source,checked,missed)
 values(${revision},${now},${loss})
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
  const checked = z.int().parse(comparison?.checked);
  const publication = await report(db, current, policy, checked, access.publish);
  const recheck = current.status !== "pending" && pending(current, policy);
  return desk.parse({
    ...access,
    publication,
    version: current.version,
    source: current.source.revision,
    approved: current.approved?.revision ?? 0,
    status: pending(current, policy) ? "pending" : current.status,
    checked: comparison?.checked,
    missed: comparison?.missed,
    effective,
    recheck,
    changes: recheck ? [] : current.changes,
    suspended: current.suspended,
    withdrawn: current.withdrawn,
    models: current.source.models,
    limits: current.limits.flatMap((cap) => {
      const model = current.source.models.find((m) => m.id === cap.id);
      return model ? [constrain(model, cap)] : [];
    }),
  });
}
async function report(db: DB, current: State, policy: number, checked: number, publisher: boolean) {
  const active = current.active ? await inspected(db, current, "readback") : undefined;
  const staged = current.stage && publisher ? await inspected(db, current, "preflight") : undefined;
  const now = await clock(db);
  const publication = summary(current, policy, checked, now);
  if (!publication) return;
  const valid = Math.min(
    validUntil(current, now),
    checked + freshnessMs,
    active?.until ?? Infinity,
    staged?.until ?? Infinity,
  );
  return {
    ...publication,
    observedAt: now,
    staged: publisher ? publication.staged : null,
    stagedPaid: publisher ? publication.stagedPaid : [],
    compared: active?.at ?? 0,
    mismatch: active ? issuesAt(active, now) : ["unpublished"],
    preflight: staged ? issuesAt(staged, now) : [],
    validUntil: valid,
    canPromote:
      !!staged &&
      valid > now &&
      (!active || matches(active, now)) &&
      matches(staged, now) &&
      !!publish(current, { kind: "promote" }, policy, checked, now),
  };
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
    const replay = () => {
      if (!prior.same || prior.outcome === "conflict") return refuse("conflict", 409);
      return prior.outcome === "allowed" ? reply({ recorded: true, outcome: "allowed" }) : refuse();
    };
    return replay();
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
  const publication = ["stage", "promote", "restore", "discard"].includes(input.decision.kind);
  if (
    !access.publish &&
    (publication || input.decision.kind === "suspend" || input.decision.kind === "resume")
  )
    return finish("denied");
  const checked = publication ? await comparisonTime(db, current) : 0;
  const activating = input.decision.kind === "promote";
  const active =
    activating && current.active ? await inspected(db, current, "readback") : undefined;
  const staged = activating ? await inspected(db, current, "preflight") : undefined;
  const now = await clock(db);
  if ((active && !matches(active, now)) || (staged && !matches(staged, now)))
    return finish("conflict");
  const next = publication
    ? publish(current, input.decision, policy, checked, now)
    : review(current, input.decision, actor, policy, now);
  if (!next) return finish("conflict");
  await append(db, next, actor, input.decision.kind, input.operation);
  return finish("allowed");
}

async function comparisonTime(db: DB, s: State) {
  const [entry] = await db.execute(
    sql`select checked::float8 from workforce.comparison where source=${s.source.revision}`,
  );
  return z.int().parse(entry?.checked);
}
// The private fixture custodian supplies policy separately. No staff command accepts these bytes.
export async function configure(database: postgres.Sql, value: unknown) {
  const incoming = rules.parse(value);
  return await drizzle(database).transaction(async (db) => {
    await limits(db);
    await db.execute(sql`select revision from workforce.policy for update`);
    const s = (await head(db))?.current;
    if (!s) throw new Error("Catalog source required");
    if (incoming.revision <= (s.rules?.revision ?? 0)) return false;
    await append(db, replaceRules(s, incoming, await clock(db)), incoming.owner, "policy");
    return true;
  });
}
// A diagnostic read remains available during a hold. Only snapshot admits work.
export function inspect(database: postgres.Sql) {
  return drizzle(database).transaction(async (db) => {
    await limits(db);
    await db.execute(sql`select revision from workforce.policy for share`);
    const s = (await head(db))?.current;
    if (s?.active) {
      const checked = await comparisonTime(db, s),
        at = await clock(db);
      return capture(db, s, s, checked, at, "readback");
    }
  });
}
export async function snapshot<T>(
  database: postgres.Sql,
  read: (s: State, checked: number, at: number, until: number) => T,
  signal?: AbortSignal,
) {
  signal?.throwIfAborted();
  return await drizzle(database).transaction(async (db) => {
    if (signal) {
      await db.execute(sql`set local statement_timeout='150ms'`);
      await db.execute(sql`set local lock_timeout='120ms'`);
    } else await limits(db);
    signal?.throwIfAborted();
    await db.execute(sql`select revision from workforce.policy for share`);
    const s = (await head(db))?.current;
    if (!s?.active) return;
    const checked = await comparisonTime(db, s);
    const active = await inspected(db, s, "readback");
    const at = await clock(db);
    signal?.throwIfAborted();
    if (matches(active, at) && fresh(checked, at)) return read(s, checked, at, active.until);
  });
}
export function personalPlans(database: postgres.Sql, signal?: AbortSignal) {
  return snapshot(
    database,
    (s, checked, now, until) => (plan: Plan) => {
      const account = accountView(s, plan, checked, now);
      if (account)
        return { ...account, observedAt: now, validUntil: Math.min(account.validUntil, until) };
    },
    signal,
  );
}
export async function personal(database: postgres.Sql, signal?: AbortSignal) {
  return (await personalPlans(database, signal))?.("free");
}

type Phase = "readback" | "preflight";
type Sample = { version: number; checked: number; phase: Phase; previous: string };
export type Capture = { candidate: State; at: number; sample: Sample };
type Reading = Sample & { seen: Observations };
async function capture(
  db: DB,
  head: State,
  candidate: State,
  checked: number,
  at: number,
  phase: Phase,
): Promise<Capture> {
  const { sequence } = await inspected(db, head, phase);
  return { candidate, at, sample: { version: head.version, checked, phase, previous: sequence } };
}
type Comparison = { sequence: string; at: number; until: number; issues: string[] };
function issuesAt(result: Comparison, at: number) {
  if (!result.at) return result.issues;
  return !fresh(result.at, at) || result.until <= at ? ["stale"] : result.issues;
}
function matches(result: Comparison, at: number) {
  return issuesAt(result, at).length === 0;
}
async function inspected(db: DB, s: State, kind: Phase): Promise<Comparison> {
  const table = kind === "readback" ? sql`workforce.readback` : sql`workforce.preflight`;
  const [row] = await db.execute(
    sql`select sequence::text as sequence,floor(extract(epoch from checked)*1000)::float8 as at,valid_until::float8 as expires,to_jsonb(mismatch) as issues from ${table} where version=${s.version} order by sequence desc limit 1`,
  );
  if (!row) return { sequence: "0", at: 0, until: Infinity, issues: ["missing"] };
  const time = z.int().parse(row.at);
  const until = Math.min(time + freshnessMs, z.int().parse(row.expires));
  return {
    sequence: z.string().parse(row.sequence),
    at: time,
    until,
    issues: z.array(z.string()).parse(row.issues),
  };
}
// A local comparison reads only the proposed release. No callback runs inside this transaction.
export function preview(database: postgres.Sql) {
  return drizzle(database).transaction(async (db) => {
    await limits(db);
    const [staff] = await db.execute(sql`select revision from workforce.policy for share`);
    const s = (await head(db))?.current;
    if (!s?.stage) return;
    const checked = await comparisonTime(db, s);
    const at = await clock(db);
    const candidate = publish(s, { kind: "promote" }, z.int().parse(staff?.revision), checked, at);
    if (candidate) return capture(db, s, candidate, checked, at, "preflight");
  });
}
function record(database: postgres.Sql, reading: Reading, staged: boolean) {
  return drizzle(database).transaction(async (db) => {
    await limits(db);
    const [staff] = await db.execute(sql`select revision from workforce.policy for update`);
    const s = (await head(db))?.current;
    if (!s || (staged ? !s.stage : !s.active)) return ["unpublished"];
    const checked = await comparisonTime(db, s);
    const prior = await inspected(db, s, staged ? "preflight" : "readback");
    const now = await clock(db);
    const policy = z.int().parse(staff?.revision);
    const candidate = staged ? publish(s, { kind: "promote" }, policy, checked, now) : s;
    if (
      !candidate ||
      reading.phase !== (staged ? "preflight" : "readback") ||
      reading.version !== s.version ||
      reading.previous !== prior.sequence ||
      reading.checked > checked ||
      !fresh(reading.checked, now)
    )
      return ["stale"];
    // A successful poll of identical source bytes can advance checked during observation.
    const mismatch = compare(candidate, "free", reading.checked, now, reading.seen);
    const until = Math.min(validUntil(candidate, now), reading.checked + freshnessMs);
    const table = staged ? sql`workforce.preflight` : sql`workforce.readback`;
    await db.execute(
      sql`insert into ${table}(version,valid_until,mismatch) values(${s.version},${until},array(select jsonb_array_elements_text(${JSON.stringify(mismatch)}::jsonb)))`,
    );
    if (!staged && !mismatch.length && s.deferred) {
      const corrected = correct(s, { ...s, version: s.version + 1 }, policy, now);
      await append(
        db,
        corrected,
        "catalog",
        corrected.status === "automatic" ? "automatic" : "recheck",
      );
    }
    return mismatch;
  });
}
export const recordReadback = (database: postgres.Sql, reading: Reading) =>
  record(database, reading, false);
export const preflight = (database: postgres.Sql, reading: Reading) =>
  record(database, reading, true);
