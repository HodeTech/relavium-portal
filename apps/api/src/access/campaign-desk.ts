import { createHash } from "node:crypto";
import {
  estimate,
  estimates,
  type MonthlyPrices,
  monthlyPrices,
  type Terms,
  terms,
} from "@portal/contracts/campaigns";
import { type CampaignAction, type CampaignReply, campaignReply } from "@portal/contracts/staff";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { campaignReport } from "../checkout/campaign-report.ts";
import { campaignReady } from "../checkout/campaigns.ts";
import { Denied } from "../ledger/model.ts";
import { instant } from "../ledger/store.ts";
import { type DB, refuse, reply, StaffSessionExpired } from "./common.ts";

type Task = CampaignAction["task"];
type Write = Extract<Task, { kind: "draft" | "publish" | "close" | "expense" }>;
type Result = CampaignReply["result"];
const edit = "campaign.edit";
const publish = "campaign.publish";
const expense = "campaign.expense";
const grants = [edit, publish, expense, "report"];

async function installed(db: DB) {
  const [row] = await db.execute(
    sql`select to_regnamespace('campaigns') is not null as present, ${campaignReady} as ready`,
  );
  if (row?.present && !row.ready) throw new Error("Incomplete campaign schema");
  return !!row?.ready;
}
export async function campaignUsed(db: DB, actor: string, op: string) {
  return (
    (await installed(db)) &&
    !!(
      await db.execute(
        sql`select 1 from campaigns.decision where actor=${actor} and decision=${op}`,
      )
    ).length
  );
}
async function permissions(db: DB, actor: string, owner: boolean) {
  if (!(await installed(db))) return;
  const [scope] = await db.execute(sql`select resource from workforce.catalog_scope`);
  if (!scope) return;
  const resource = z.uuid().parse(scope.resource);
  const allowed = owner
    ? grants
    : (
        await db.execute(sql`select distinct jsonb_array_elements_text(r.permissions) as name
  from workforce.assignment a join workforce.role r on r.id=a.role where a.staff=${actor} and a.resource=${resource}`)
      ).map((row) => String(row.name));
  if (grants.some((g) => allowed.includes(g))) return { resource, allowed };
}
export async function campaignScope(db: DB, actor: string, owner: boolean) {
  return (await permissions(db, actor, owner))?.resource;
}
function canReview(allowed: string[]) {
  return allowed.includes(edit) || allowed.includes(publish);
}
function allowedTask(task: Task, allowed: string[]) {
  switch (task.kind) {
    case "draft":
      return allowed.includes(edit);
    case "close":
    case "publish":
      return allowed.includes(publish);
    case "review":
      return canReview(allowed);
    case "expense":
      return allowed.includes(expense);
    case "report":
      return allowed.includes("report");
    case "list":
      return true;
  }
}
const rowSchema = z.object({
  id: z.uuid(),
  revision: z.int().positive(),
  state: z.enum(["draft", "live", "closed"]),
  terms,
  discount_prices: z.partialRecord(monthlyPrices.keyType, monthlyPrices.valueType),
});
async function currentPrices(db: DB) {
  const [row] = await db.execute(sql`select campaigns.review_prices() as prices`);
  return monthlyPrices.parse(row?.prices);
}
function discountPrices(t: Terms, monthly: MonthlyPrices) {
  return Object.fromEntries(estimates(t, monthly).map(({ plan, price }) => [plan, price]));
}
async function latest(db: DB, id: string) {
  const [row] = await db.execute(
    sql`select * from campaigns.revision where id=${id} order by revision desc limit 1`,
  );
  return row && rowSchema.parse(row);
}
async function list(db: DB, after: string | undefined, details: boolean): Promise<Result> {
  const cursor = after ? sql`where id>${after}` : sql``;
  const rows =
    await db.execute(sql`select distinct on (id) id,revision,state, terms->>'code' as code
 from campaigns.revision ${cursor} order by id,revision desc limit 21`);
  const items = rows.slice(0, 20).map((r) => ({
    id: String(r.id),
    revision: Number(r.revision),
    state: rowSchema.shape.state.parse(r.state),
    ...(details ? { code: String(r.code) } : {}),
  }));
  return {
    kind: "list",
    items,
    monthlyPrices: details ? await currentPrices(db) : undefined,
    next: rows.length > 20 ? (items.at(-1)?.id ?? null) : null,
  };
}
async function fits(db: DB, id: string, next: Terms, prior: Terms | undefined) {
  if (!prior) {
    const [other] = await db.execute(
      sql`select 1 from campaigns.revision where revision=1 and terms->>'code'=${next.code}`,
    );
    return !other;
  }
  if (
    prior.code !== next.code ||
    prior.format !== next.format ||
    prior.benefit.kind !== next.benefit.kind
  )
    return false;
  const [row] = await db.execute(sql`select campaigns.exposure(${id}) as used`);
  const used = z.object({ count: z.int(), budget: z.int(), perAccount: z.int() }).parse(row?.used);
  return (
    next.budget >= used.budget &&
    next.count >= used.count &&
    (next.perAccount === null || next.perAccount >= used.perAccount)
  );
}
async function reviewed(
  db: DB,
  input: CampaignAction,
  t: Extract<Task, { kind: "publish" }>,
  value: Terms,
  monthly: MonthlyPrices,
) {
  const contribution = estimate(value, monthly)?.contribution ?? null;
  if (
    estimates(value, monthly).some((e) => e.net <= 0) ||
    t.contribution !== contribution ||
    (contribution !== null && contribution < 0 && !t.acknowledge)
  )
    return false;
  const [found] = await db.execute(sql`select 1 from campaigns.decision
 where actor=${input.actor} and decision=${t.review} and result->>'kind'='review'
 and coalesce(result->'discountPrices','{}'::jsonb)=${JSON.stringify(discountPrices(value, monthly))}::jsonb
 and intent @> ${JSON.stringify({ id: t.id, expected: t.expected, revision: input.revision, reason: input.reason })}::jsonb`);
  return !!found;
}
async function requireSession(db: DB, sid: string, actor: string) {
  const [live] = await db.execute(sql`select 1 from workforce.session
    where id=${sid} and "userId"=${actor} and "expiresAt">clock_timestamp()`);
  if (!live) throw new StaffSessionExpired();
}
async function recordExpense(
  db: DB,
  actor: string,
  t: Extract<Write, { kind: "expense" }>,
): Promise<Result | undefined> {
  const inserted = await db.execute(sql`insert into campaigns.expense(id,campaign,kind,cents,actor)
     values(${t.reference},${t.id},${t.category},${t.cents},${actor}) on conflict do nothing`);
  if (!inserted.count) return;
  return { kind: "recorded", id: t.id, revision: t.expected };
}
async function write(
  db: DB,
  input: CampaignAction,
  t: Write,
  allowed: string[],
  sid: string,
): Promise<Result | undefined> {
  await db.execute(sql`select campaigns.lock(${t.id})`);
  // The session can reach its expiry while the checkout holds the campaign lock.
  await requireSession(db, sid, input.actor);
  const current = await latest(db, t.id);
  if ((current?.revision ?? 0) !== t.expected) return;
  if (t.kind === "expense") {
    if (!current) return;
    return recordExpense(db, input.actor, t);
  }
  if (current?.state === "closed") return;
  const next = t.kind === "draft" ? t.terms : current?.terms;
  if (!next) return;
  if (t.kind === "draft" && current?.state === "live" && !allowed.includes(publish))
    throw new Denied("authority");
  if (t.kind === "draft" && !(await fits(db, t.id, next, current?.terms))) return;
  let binding = {};
  if (t.kind === "draft" && next.benefit.kind === "discount") {
    const monthly = await currentPrices(db);
    if (estimates(next, monthly).some((e) => e.net <= 0)) return;
    binding = discountPrices(next, monthly);
  }
  if (t.kind === "publish") {
    if (current?.state !== "draft" || next.ends <= (await instant(db))) return;
    const monthly = await currentPrices(db);
    if (!(await reviewed(db, input, t, next, monthly))) return;
    binding = discountPrices(next, monthly);
  }
  const state = { draft: "draft", publish: "live", close: "closed" }[t.kind];
  const revision = t.expected + 1;
  await db.execute(sql`insert into campaigns.revision(id,revision,terms,state,discount_prices)
  values(${t.id},${revision},${JSON.stringify(next)}::jsonb,${state},${JSON.stringify(binding)}::jsonb)`);
  return { kind: "recorded", id: t.id, revision };
}
async function perform(
  db: DB,
  input: CampaignAction,
  allowed: string[],
  sid: string,
): Promise<Result | undefined> {
  const task = input.task;
  if (task.kind === "list") return list(db, task.after, canReview(allowed));
  if (task.kind === "review") {
    const row = await latest(db, task.id);
    if (row?.revision !== task.expected) return;
    const { discount_prices: binding, ...entry } = row;
    const monthly = await currentPrices(db);
    const pausedPlans =
      entry.state === "live"
        ? estimates(entry.terms, monthly)
            .filter((e) => e.price !== binding[e.plan])
            .map((e) => e.plan)
        : [];
    const [prior] =
      entry.revision === 1
        ? []
        : await db.execute(
            sql`select terms from campaigns.revision where id=${task.id} and revision=${entry.revision - 1}`,
          );
    return {
      kind: "review",
      entry: {
        ...entry,
        monthlyPrices: monthly,
        pausedPlans: pausedPlans.length ? pausedPlans : undefined,
        previous: prior ? terms.parse(prior.terms) : undefined,
      },
    };
  }
  if (task.kind === "report") {
    const count = await db.execute(
      sql`select id from campaigns.revision where revision=1 and id in (${sql.join(
        task.ids.map((id) => sql`${id}`),
        sql`,`,
      )})`,
    );
    if (count.length !== task.ids.length) return;
    return {
      kind: "report",
      ids: task.ids,
      report: await campaignReport(db, task.ids, sid, input.actor),
    };
  }
  return write(db, input, task, allowed, sid);
}

function audit(input: CampaignAction) {
  const { task, actor, resource, revision, reason } = input;
  return JSON.stringify({
    actor,
    resource,
    revision,
    reason,
    kind: task.kind,
    ...("id" in task ? { id: task.id, expected: task.expected } : {}),
    ...(task.kind === "report" ? { ids: task.ids } : {}),
    ...(task.kind === "expense" ? { reference: task.reference } : {}),
    ...(task.kind === "publish"
      ? { review: task.review, acknowledge: task.acknowledge, contribution: task.contribution }
      : {}),
    digest: createHash("sha256").update(JSON.stringify(input)).digest("hex"),
  });
}
async function claimDecision(db: DB, actor: string, op: string, reading: boolean) {
  const [other] =
    await db.execute(sql`select from workforce.audit where actor=${actor} and operation=${op}
  union all select from workforce.reviews where actor=${actor} and operation=${op}
  union all select from workforce.interventions where actor=${actor} and decision=${op}
  union all select from workforce.management where actor=${actor} and decision=${op}`);
  if (other) return false;
  // Concurrent readers share policy but never race to record the same operation.
  if (reading)
    await db.execute(
      sql`select pg_advisory_xact_lock(hashtextextended(${actor} || '/' || ${op},9002))`,
    );
  return true;
}
function decisionSummary(result?: Result) {
  if (result?.kind === "recorded") return result;
  if (result?.kind === "review")
    return {
      kind: result.kind,
      discountPrices: discountPrices(result.entry.terms, result.entry.monthlyPrices),
    };
  if (result?.kind === "report") return { kind: result.kind, ids: result.ids };
  return { kind: result?.kind ?? "conflict" };
}

async function mayReplay(db: DB, task: Task, allowed: string[]) {
  if (task.kind !== "draft" || !task.expected || allowed.includes(publish)) return true;
  const [live] = await db.execute(
    sql`select from campaigns.revision where id=${task.id} and revision=${task.expected} and state='live'`,
  );
  return !live;
}

// staff() holds the live session and policy lock across all decision journals.
export async function campaignDesk(
  db: DB,
  input: CampaignAction,
  actor: string,
  revision: number,
  owner: boolean,
  sid: string,
) {
  const { resource, decisionId: op } = input;
  if (!(await installed(db))) return refuse();
  const reading = ["list", "review", "report"].includes(input.task.kind);
  if (!(await claimDecision(db, actor, op, reading))) return refuse("conflict", 409);
  const intent = audit(input);
  const [old] = await db.execute(
    sql`select intent=${intent}::jsonb as same,result from campaigns.decision where actor=${actor} and decision=${op}`,
  );
  const scope = await permissions(db, actor, owner);
  const answer = (result: unknown) =>
    reply(campaignReply.parse({ actor, resource, decisionId: op, result }));
  const record = async (value: object) => {
    await db.execute(
      sql`insert into campaigns.decision(actor,decision,intent,result) values(${actor},${op},${intent}::jsonb,${JSON.stringify(value)}::jsonb)`,
    );
    // Recheck after all waits, including a stalled write to the journal itself.
    await requireSession(db, sid, actor);
  };
  if (
    scope?.resource !== resource ||
    actor !== input.actor ||
    !allowedTask(input.task, scope.allowed)
  ) {
    if (!old) await record({ kind: "denied" });
    return refuse();
  }
  if (old) {
    const prior = z.object({ kind: z.string() }).parse(old.result);
    if (!old.same || prior.kind !== "recorded") return refuse("conflict", 409);
    if (!(await mayReplay(db, input.task, scope.allowed))) return refuse();
    await requireSession(db, sid, actor);
    return answer(old.result);
  }
  async function handleFailure(err: unknown) {
    if (!(err instanceof Denied)) throw err;
    if (err.message === "session") return refuse("session", 401);
    if (err.message === "authority") {
      await record({ kind: "denied" });
      return refuse();
    }
    if (input.task.kind !== "report" || err.message !== "cap") throw err;
    await record({ kind: "cap" });
    return refuse("cap", 422);
  }
  let result: Result | undefined;
  try {
    if (revision === input.revision) result = await perform(db, input, scope.allowed, sid);
  } catch (err) {
    return handleFailure(err);
  }
  await record(decisionSummary(result));
  return result ? answer(result) : refuse("conflict", 409);
}
