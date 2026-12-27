import type postgres from "postgres";
import { z } from "zod";
import type { Notice } from "../checkout/outcomes.ts";
import { classification, type Route } from "./config.ts";
import { billingText, destination, deviceText, type Vault } from "./content.ts";
import { evidenceOne } from "./evidence.ts";
import { poll, project, record, review, wait } from "./inbox.ts";
import { type Client, MailFault, type Message, type Receipt, timeout } from "./rest.ts";

export { evidenceOne };

interface Services {
  db: postgres.Sql;
  client: Client;
  clock: () => number;
  protection: Vault;
  notice?: (scope: string, event: string) => Promise<Notice | null | undefined>;
}
const job = z.object({
  event: z.string(),
  recipient: z.uuid(),
  key: z.uuid(),
  lease: z.uuid(),
  proof: z.uuid(),
  purpose: z.string(),
  language: z.enum(["en", "tr"]),
  copy_version: z.literal(1),
  attempts: z.int(),
  policy: z.coerce.number().int().positive().nullable(),
  checks: z.int(),
  observations: z.int(),
  started: z.coerce.number().int().nullable(),
  retention_days: z.int(),
  classification: classification.nullable(),
  scan: z.boolean(),
  revision: z.int(),
  deadline: z.coerce.number().int(),
  binding: z.instanceof(Buffer).nullable(),
  late: z.boolean(),
  sealed: z.instanceof(Buffer).nullable(),
  message: z.string().nullable(),
  submission: z.string().nullable(),
  stop: z.boolean(),
  writing: z.boolean(),
});
type Job = z.infer<typeof job>;
type Change = {
  receipt?: Receipt;
  view?: Message;
  done?: boolean;
  stop?: boolean;
  issue?: MailFault;
};
const maxAttempts = 4;

async function claim({ db, clock, client }: Services, cancellationOnly: boolean) {
  const now = clock();
  return db.begin(async (tx) => {
    // A status timeout must not hold up a separate stop in this application.
    const [s] =
      await tx`select phase,enabled,dispatch_after,fault from mail.stream where family=${client.family}
        and scope=${client.route.scope} for update skip locked`;
    if (!s) return;
    await tx`update mail.job set stop=true,sealed=null,due=0 where family=${client.family}
        and deadline<=${now} and not stop and not done`;
    const writing = s.phase === "open" && !s.fault && s.enabled && Number(s.dispatch_after) <= now;
    const [claim] = cancellationOnly
      ? await tx`select * from mail.reserve_cancel(${now})`
      : await tx`select * from mail.reserve(${now})`;
    if (!claim) return;
    const [row] =
      await tx`select event,recipient,key,lease,purpose,language,copy_version,attempts,checks,observations,deadline,binding,late,sealed,message,submission,stop,
       started,retention_days,classification,policy,scan,coalesce((current_view->>'revision')::int,0) as revision
      from mail.job where lease=${claim.token}`;
    return job.parse({
      ...row,
      proof: claim.proof,
      writing: writing && !row?.scan,
    });
  });
}

const defer = Symbol("defer");
function routeFor(s: Services, j: Job): Route {
  const route = s.client.route;
  if (!j.attempts) return route;
  // Unclassified envelopes and bindings created before migration 024 continue
  // to use their original bytes after the route begins advertising a catalogue.
  return { ...route, classifications: j.classification ? { [j.purpose]: j.classification } : {} };
}
async function permittedBilling(s: Services, j: Job, email: string) {
  if (!s.notice) throw new MailFault("configuration");
  const n = await s.notice(j.recipient, j.event);
  if (!j.attempts && n === null) return defer;
  if (n?.recipient !== j.recipient || n.key !== j.event || n.purpose !== j.purpose) return;
  if (n.language !== j.language) return j.attempts ? undefined : defer;
  return billingText(email, n, j.deadline, routeFor(s, j));
}

async function permitted(s: Services, j: Job) {
  if (j.stop) return;
  const [row] =
    await s.db`select mail.destination(${j.proof}) as target from mail.job where lease=${j.lease} and not stop`;
  if (!row?.target) return;
  if (row.target.defer === true) return defer;
  const to = destination.parse(row.target);
  if (to.language && j.language !== to.language) {
    if (j.attempts) return;
    j.language = to.language;
  }
  if (s.client.family === "billing") return permittedBilling(s, j, to.email);
  if (s.client.family === "device")
    return deviceText(to, j.purpose === "device-connected", j.language, j.deadline, routeFor(s, j));
  if (j.message) return true;
  if (!j.sealed) throw new MailFault("configuration");
  const raw = s.protection.open(j.event, j.sealed);
  if (JSON.parse(raw).to[0].address === to.email) return raw;
}
async function lookup(s: Services, j: Job) {
  await s.client.discover("messages.read");
  return s.client.lookup(j.key, j);
}
async function cancel(s: Services, j: Job): Promise<Change> {
  if (!j.attempts) return { done: true, stop: true };
  const stopped = await s.db`update mail.job set stop=true,sealed=null where lease=${j.lease}`;
  if (!stopped.count) return {};
  j.stop = true;
  // A new barrier after a restore or retention gap says nothing about an
  // earlier submission. Recover the original receipt before interpreting it.
  if (!j.message && (j.scan || outsideRetention(s, j))) return retryCancellation(s, j);
  return submitCancellation(s, j);
}

async function submitCancellation(s: Services, j: Job): Promise<Change> {
  await s.client.discover("messages.cancel");
  const sending =
    await s.db`update mail.job set cancel_started=true where lease=${j.lease} and not done`;
  if (!sending.count) return {};
  const result = await s.client.cancel(j.key);
  if ("cancelled" in result) {
    if (j.message) throw new MailFault("conflict");
    return { done: true, stop: true };
  }
  const first = j.message ? undefined : await lookup(s, j);
  if (first && "cancelled" in first) throw new MailFault("conflict");
  const view = result.results[0];
  if (
    (j.message ?? first?.recipients[0].messageId) !== view.id ||
    (j.submission ?? first?.id) !== result.id
  )
    throw new MailFault("conflict");
  return {
    view,
    stop: true,
    ...(first ? { receipt: first } : {}),
    ...(view.state === "cancelled" ? {} : { issue: new MailFault("late") }),
  };
}
function outsideRetention(s: Services, j: Job) {
  return j.started !== null && s.clock() >= j.started + j.retention_days * 86400000;
}
async function readStatus(s: Services, j: Job): Promise<Change> {
  if (j.message) return { view: await s.client.status(j.message) };
  const first = await s.client.lookup(j.key, j);
  // The durable per-key scan survives an early stream reopen, including
  // a cursor gap that did not increment the generation.
  if ("cancelled" in first && j.scan) throw new MailFault("unconfirmed");
  return "cancelled" in first ? { done: true, stop: true } : { receipt: first };
}

async function send(s: Services, j: Job, rendered: string): Promise<Change> {
  const { client, clock, db, protection } = s;
  const body = j.sealed ? protection.open(j.event, j.sealed) : rendered;
  if (rendered !== body) return cancel(s, j);
  if (j.policy !== null && j.policy !== client.route.policyRevision)
    throw new MailFault("configuration");
  const capabilities = await client.preflight();
  if (clock() + timeout * 2 >= j.deadline) return { stop: true, done: !j.attempts };
  await client.validate(body, j);
  const current = await permitted(s, j);
  // Before the first attempt a locale change requires fresh validation.
  if (current === defer || (!j.attempts && typeof current === "string" && current !== body))
    return {};
  if (current !== body) return cancel(s, j);
  const now = clock();
  if (capabilities.expires <= now + timeout) throw new MailFault("configuration");
  const pair = classification.optional().parse(JSON.parse(body).classification);
  if (pair && pair.key !== j.purpose) throw new MailFault("configuration");
  const started = await db.begin(async (tx) => {
    if (client.family === "billing") {
      const [check] =
        await tx`select mail.billing_ready(${j.proof},${JSON.parse(body).to[0].address},${j.language}) as allowed`;
      if (!check?.allowed) return false;
    }
    const rows =
      await tx`update mail.job j set started=coalesce(started,${now}),attempts=attempts+1,
     policy=coalesce(policy,${client.route.policyRevision}),classification=${pair ? db.json(pair) : null},
     retention_days=case when attempts=0 then ${capabilities.retention} else retention_days end,
     language=${j.language},binding=${client.family === "identity" ? null : protection.bind(j.event, body)},sealed=coalesce(sealed,${j.sealed ?? protection.seal(j.event, body)})
     from mail.stream s where j.family=s.family and s.enabled and s.dispatch_after<=${now} and s.phase='open'
     and s.fault is null and s.scope=${client.route.scope} and j.lease=${j.lease}
     and not j.stop and least(j.until_ms,j.deadline)>${now + timeout} returning j.attempts`;
    return rows.length > 0;
  });
  if (!started) return {};
  j.attempts++;
  if (clock() + timeout >= j.deadline) return { stop: true };
  return { receipt: await client.submit(j.key, body, j) };
}
async function retryCancellation(s: Services, j: Job): Promise<Change> {
  // A dispatching message can return to retry_wait. A previous refusal is not final.
  await s.client.discover("messages.read");
  const current = await readStatus(s, j);
  if (current.view && ["queued", "scheduled", "retry_wait"].includes(current.view.state))
    return cancel(s, j);
  if (current.receipt) return { ...current, stop: true };
  if (!j.message && outsideRetention(s, j)) throw new MailFault("conflict");
  return current;
}

async function priorSubmission(s: Services, j: Job): Promise<Change | undefined> {
  await s.client.discover("messages.read");
  if (j.message) return readStatus(s, j);
  try {
    return await readStatus(s, j);
  } catch (e) {
    if (
      !(e instanceof MailFault && e.kind === "missing") ||
      j.scan ||
      j.attempts >= maxAttempts ||
      outsideRetention(s, j)
    )
      throw e;
  }
}

async function advance(s: Services, j: Job): Promise<Change> {
  if (j.late) return retryCancellation(s, j);
  if (j.stop || s.clock() >= j.deadline) return cancel(s, j);
  const body = await permitted(s, j);
  if (body === defer) return {};
  if (
    !body ||
    (typeof body === "string" && j.binding && !s.protection.bind(j.event, body).equals(j.binding))
  )
    return cancel(s, j);

  if (j.attempts) {
    const previous = await priorSubmission(s, j);
    if (previous) return previous;
  }
  if (!j.writing) return {};
  if (typeof body !== "string") throw new MailFault("configuration");
  return send(s, j, body);
}
function shouldPark(s: Services, j: Job, issue: MailFault | undefined) {
  if (!issue) return false;
  if (j.scan && issue.kind === "unconfirmed") return true;
  if (issue.wait > 86400000 || ["configuration", "conflict", "invalid"].includes(issue.kind))
    return true;
  return (
    j.checks >= 7 ||
    (issue.kind === "missing" && (j.attempts >= maxAttempts || outsideRetention(s, j) || j.scan))
  );
}

function schedule(j: Job, change: Change, park: boolean, now: number) {
  const { issue } = change;
  const passive =
    j.late && change.view && !["queued", "scheduled", "retry_wait"].includes(change.view.state);
  const delay = issue ? wait(j.checks, issue.wait) : 5000 * 2 ** Math.min(6, j.observations);
  const floor = j.stop && issue?.kind === "retry" ? now + delay : 0;
  const due = park ? Number.MAX_SAFE_INTEGER : now + delay;
  return { passive, floor, due };
}
async function finish(s: Services, j: Job, change: Change) {
  const { db, clock } = s;
  const { issue } = change;
  await db.begin(async (tx) => {
    // Serialize the receipt join with pages. A stale lease or restore loses this write.
    await tx`select from mail.stream for update`;
    const [active] =
      await tx`select stop,late,current_view from mail.job where lease=${j.lease} for update`;
    if (!active) return;
    const now = clock();
    if (change.receipt) await record(tx, j.event, change.receipt, now);
    if (change.view) await project(tx, change.view);
    const blocked = issue?.kind === "blocked" && !j.message;
    const park = shouldPark(s, j, issue);
    const stop =
      !!change.stop ||
      blocked ||
      (park && issue?.kind !== "configuration" && issue?.kind !== "retry");
    if (issue && (park || issue.kind === "late")) await review(tx, j.event, issue.kind);
    if (issue?.kind === "retry")
      await tx`update mail.stream set throttles=throttles+1,dispatch_after=greatest(dispatch_after,${now + wait(j.checks, issue.wait)})`;
    // A newer event can make a previously refused stop actionable while
    // a passive status read is still in flight. Preserve its wake-up.
    const reopened =
      active.current_view?.revision > j.revision &&
      ["queued", "scheduled", "retry_wait"].includes(active.current_view.state);
    const interrupted = active.stop && (!j.stop || (!active.late && (j.late || reopened)));
    const { passive, floor, due } = schedule(j, change, park, now);
    // A concurrent event or the response projected above may have parked
    // a contradiction. Release the lease without reopening cancellation.
    const conflict = tx`problem='conflict' and due=${Number.MAX_SAFE_INTEGER}`;
    await tx`update mail.job set lease=null,until_ms=0,
       problem=case when ${conflict} then problem else ${issue?.kind ?? null} end,
       observations=case when ${!!passive && !interrupted} then observations+1 else 0 end,
       cancel_after=greatest(cancel_after,${floor}),checks=${issue ? j.checks + 1 : 0},
       late=late or ${!interrupted && issue?.kind === "late"},
       due=case when ${conflict} then due else ${interrupted ? 0 : due} end,
       evidence_due=case when ${issue?.kind === "late"} and message is not null
        and evidence_fault is distinct from 'retry' then 0 else evidence_due end,
       stop=stop or ${stop},done=done or ${!!change.done || blocked},
       sealed=case when stop or ${stop || !!change.done} then null else sealed end
       where lease=${j.lease}`;
  });
}
export async function deliverOne(s: Services, cancellationOnly = false) {
  const j = await claim(s, cancellationOnly);
  if (!j) return false;
  try {
    await finish(s, j, await advance(s, j));
  } catch (e) {
    const missingKey = j.scan && !j.message && e instanceof MailFault && e.kind === "missing";
    const issue = !missingKey && e instanceof MailFault ? e : new MailFault("unconfirmed");
    await finish(s, j, { issue });
  }
  return true;
}

export async function health(db: postgres.Sql, now: number) {
  return db`select s.family,s.fault,s.phase,s.last_page,s.gaps,s.failures,s.throttles,s.feed_lag_ms,j.purpose,j.problem,j.evidence_fault,j.current_view->>'state' as state,
   count(*) filter(where not done)::int as pending,
   count(*) filter(where attempts>0 and message is null and not done)::int as uncertain,
   count(*) filter(where stop and not done)::int as cancelling,
   count(*) filter(where cancellation_requested)::int as cancellation_requested,
   count(*) filter(where current_view->>'state'='unknown')::int as unknown,
   count(*) filter(where evidence_due is not null)::int as awaiting_evidence,
   count(provider_accepted_at)::int as provider_accepted,count(delivered_at)::int as delivered,
   max(${now}::bigint-floor(extract(epoch from stopped_at)*1000)) filter(where stop and not done) as oldest_cancellation_ms,
   count(message)::int as accepted,max(accepted-created) as longest_acknowledgement_ms,
   max(greatest(0,extract(epoch from (receipt->>'acceptedAt')::timestamptz)*1000-created)) filter(where receipt is not null) as longest_acceptance_ms,
   max(${now}::bigint-created) filter(where not done) as oldest_ms,
   (select count(*)::int from mail.event where pending) as unmatched,
   (select count(*)::int from mail.review) as reviews,
   (select count(*)::int from mail.review r left join mail.review_completion c using(family,event,reason)
    where c.completed_at is null) as pending_reviews
   from mail.stream s left join mail.job j using(family)
   group by s.family,j.purpose,j.problem,j.evidence_fault,j.current_view->>'state'`;
}

export function mailJobs(s: Services) {
  return {
    family: s.client.family,
    deliver: () => deliverOne(s),
    cancel: () => deliverOne(s, true),
    evidence: () => evidenceOne(s),
    poll: () => poll(s.db, s.client, s.clock),
    health: async () => ({
      validUntil: await s.client.validUntil().catch(() => 0),
      http: s.client.metrics(),
      stream: await health(s.db, s.clock()),
    }),
  };
}
