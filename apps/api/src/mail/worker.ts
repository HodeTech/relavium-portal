import type postgres from "postgres";
import { z } from "zod";
import type { Notice } from "../checkout/outcomes.ts";
import { billingText, destination, deviceText, type Vault } from "./content.ts";
import { poll, project, record, review, wait } from "./inbox.ts";
import { type Client, MailFault, type Message, type Receipt, timeout } from "./rest.ts";

interface Services {
  db: postgres.Sql;
  client: Client;
  clock: () => number;
  protection: Vault;
  notice?: (scope: string, event: string) => Promise<Notice | undefined>;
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
  checks: z.int(),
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

async function claim({ db, clock, client }: Services) {
  const now = clock();
  return db.begin(async (tx) => {
    // One in-flight request chain per application. Expired leases may be taken over.
    const [s] =
      await tx`select phase,enabled,dispatch_after from mail.stream where family=${client.family} for update skip locked`;
    if (!s) return;
    await tx`update mail.job set sealed=null where deadline<=${now} and sealed is not null`;
    const writing = s.phase === "open" && s.enabled && Number(s.dispatch_after) <= now;
    const [claim] = await tx`select * from mail.reserve(${now})`;
    if (!claim) return;
    const [row] =
      await tx`select event,recipient,key,lease,purpose,language,copy_version,attempts,checks,deadline,binding,late,sealed,message,submission,stop
      from mail.job where lease=${claim.token}`;
    return job.parse({ ...row, proof: claim.proof, writing });
  });
}

const defer = Symbol("defer");
async function permittedBilling(s: Services, j: Job, email: string) {
  if (!s.notice) throw new MailFault("configuration");
  const n = await s.notice(j.recipient, j.event);
  if (
    n?.recipient !== j.recipient ||
    n.key !== j.event ||
    n.purpose !== j.purpose ||
    n.language !== j.language
  )
    return;
  return billingText(email, n, j.deadline);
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
    return deviceText(to, j.purpose === "device-connected", j.language, j.deadline);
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
  await s.client.discover("messages.cancel");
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
async function readStatus(s: Services, j: Job): Promise<Change> {
  if (j.message) return { view: await s.client.status(j.message) };
  const first = await s.client.lookup(j.key, j);
  return "cancelled" in first ? { done: true, stop: true } : { receipt: first };
}

async function send(s: Services, j: Job, rendered: string): Promise<Change> {
  const { client, clock, db, protection } = s;
  const body = j.sealed ? protection.open(j.event, j.sealed) : rendered;
  if (rendered !== body) return cancel(s, j);
  await client.discover("messages.write");
  if (clock() + timeout * 2 >= j.deadline) return { stop: true, done: !j.attempts };
  await client.validate(body, j);
  const current = await permitted(s, j);
  // Before the first attempt a locale change requires fresh validation.
  if (current === defer || (!j.attempts && typeof current === "string" && current !== body))
    return {};
  if (current !== body) return cancel(s, j);
  const now = clock();
  const started =
    await db`update mail.job j set started=coalesce(started,${now}),attempts=attempts+1,
     language=${j.language},binding=${client.family === "identity" ? null : protection.bind(j.event, body)},sealed=coalesce(sealed,${j.sealed ?? protection.seal(j.event, body)})
     from mail.stream s where j.family=s.family and s.enabled and s.dispatch_after<=${now} and s.phase='open' and j.lease=${j.lease}
     and not j.stop and least(j.until_ms,j.deadline)>${now + timeout} returning j.attempts`;
  if (!started.length) return {};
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
  return current;
}

async function priorSubmission(s: Services, j: Job): Promise<Change | undefined> {
  await s.client.discover("messages.read");
  if (j.message) return readStatus(s, j);
  try {
    return await readStatus(s, j);
  } catch (e) {
    if (!(e instanceof MailFault && e.kind === "missing") || j.attempts >= maxAttempts) throw e;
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
function shouldPark(j: Job, issue: MailFault | undefined) {
  if (!issue) return false;
  if (["configuration", "conflict", "invalid"].includes(issue.kind)) return true;
  return j.checks >= 7 || (j.attempts >= maxAttempts && issue.kind === "missing");
}

async function finish({ db, clock }: Services, j: Job, change: Change) {
  const { issue } = change;
  await db.begin(async (tx) => {
    // Serialize the receipt join with pages. A stale lease or restore loses this write.
    await tx`select from mail.stream for update`;
    const [active] = await tx`select done,stop from mail.job where lease=${j.lease} for update`;
    if (!active) return;
    const now = clock();
    if (change.receipt) await record(tx, j.event, change.receipt, now);
    if (change.view) await project(tx, change.view);
    const blocked = issue?.kind === "blocked" && !j.message;
    const park = shouldPark(j, issue);
    if (issue && (park || issue.kind === "late")) await review(tx, j.event, issue.kind);
    if (issue?.kind === "retry")
      await tx`update mail.stream set dispatch_after=greatest(dispatch_after,${now + wait(j.checks, issue.wait)})`;
    const interrupted = active.stop && !j.stop;
    const delay = issue ? wait(j.checks, issue.wait) : 5000;
    const due = park ? Number.MAX_SAFE_INTEGER : now + delay;
    await tx`update mail.job set lease=null,until_ms=0,problem=${issue?.kind ?? null},
       checks=${issue ? j.checks + 1 : 0},late=late or ${issue?.kind === "late"},due=${interrupted ? 0 : due},
       stop=stop or ${!!change.stop || blocked || park},done=done or ${!!change.done || blocked},
       sealed=case when stop or ${!!change.stop || blocked || park || !!change.done} then null else sealed end
       where lease=${j.lease}`;
  });
}
export async function deliverOne(s: Services) {
  const j = await claim(s);
  if (!j) return false;
  try {
    await finish(s, j, await advance(s, j));
  } catch (e) {
    const issue = e instanceof MailFault ? e : new MailFault("unconfirmed");
    await finish(s, j, { issue });
  }
  return true;
}

export async function health(db: postgres.Sql, now: number) {
  return db`select s.family,s.fault,s.phase,s.last_page,s.gaps,s.failures,j.purpose,j.problem,j.current_view->>'state' as state,
   count(*) filter(where not done)::int as pending,
   count(*) filter(where attempts>0 and message is null and not done)::int as uncertain,
   count(*) filter(where stop and not done)::int as cancelling,
   count(message)::int as accepted,max(accepted-created) as longest_acceptance_ms,
   max(${now}::bigint-created) filter(where not done) as oldest_ms,
   (select count(*)::int from mail.event where pending) as unmatched,
   (select count(*)::int from mail.review) as reviews
   from mail.stream s left join mail.job j using(family)
   group by s.family,s.fault,s.phase,s.last_page,s.gaps,s.failures,j.purpose,j.problem,j.current_view->>'state'`;
}

export function mailJobs(s: Services) {
  return {
    family: s.client.family,
    deliver: () => deliverOne(s),
    poll: () => poll(s.db, s.client, s.clock),
    health: async () => ({
      validUntil: await s.client.validUntil(),
      stream: await health(s.db, s.clock()),
    }),
  };
}
