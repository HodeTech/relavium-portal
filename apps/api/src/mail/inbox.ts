import type postgres from "postgres";
import { type Client, MailFault, type Message, type Page, type Receipt } from "./rest.ts";

type Tx = postgres.TransactionSql;

export function wait(n: number, minimum = 0) {
  return (
    Math.max(minimum, 1000 * Math.min(30, 2 ** Math.min(n, 5))) + Math.floor(Math.random() * 500)
  );
}
export async function review(db: Tx, event: string, reason: string) {
  await db`insert into mail.review select family,event,${reason} from mail.job where event=${event} on conflict do nothing`;
}
function finished(state: string) {
  return [
    "delivered",
    "bounced",
    "complained",
    "suppressed",
    "failed",
    "expired",
    "cancelled",
  ].includes(state);
}
async function effects(db: Tx, event: string, m: Message) {
  if (["bounced", "complained", "unknown", "suppressed", "failed"].includes(m.state))
    await review(db, event, m.state);
}
function followEvidence({ state, revision }: Message, stopped: boolean) {
  return (
    (state === "dispatching" && stopped) ||
    (revision > 1 && (state === "failed" || state === "suppressed")) ||
    (state === "cancelled" && revision > 2) ||
    ["submitted", "delayed", "unknown", "delivered", "bounced", "complained"].includes(state)
  );
}
export async function project(db: Tx, m: Message) {
  const [row] = await db`select event,receipt,current_view,stop,done,
       provider_accepted_at is not null or delivered_at is not null as proven,current_view=${db.json(m)} as same
      from mail.job where message=${m.id} for update`;
  if (!row) return false;
  if (row.receipt?.acceptedAt !== m.acceptedAt || row.receipt.expiresAt !== m.expiresAt)
    throw new MailFault("conflict");
  const prior: Message | null = row.current_view;
  if (prior?.revision === m.revision && !row.same) throw new MailFault("conflict");
  if (!prior || prior.revision < m.revision) {
    const conflict =
      row.proven && ["queued", "scheduled", "retry_wait", "cancelled"].includes(m.state);
    if (conflict) await review(db, row.event, "conflict");
    const contradictory = !!prior && row.done && m.state === "unknown";
    const retryStop = row.stop && ["queued", "scheduled", "retry_wait"].includes(m.state);
    await db`update mail.job set current_view=${db.json(m)},done=${finished(m.state)},
      stop=stop or ${contradictory},late=case when ${contradictory} then true when ${retryStop} then false else late end,
      due=case when ${conflict} then ${Number.MAX_SAFE_INTEGER}
        when ${retryStop || contradictory} then 0 else due end,
      problem=case when ${conflict} then 'conflict' else problem end,
      evidence_due=case when evidence_fault='retry' then evidence_due
        when ${followEvidence(m, row.stop)} then 0 else null end,
      observations=0,evidence_pending=false,evidence_checks=0 where message=${m.id}`;
  }
  await effects(db, row.event, m);
  return true;
}
export async function record(db: Tx, event: string, r: Receipt, now: number) {
  const first = r.recipients[0];
  const changed =
    await db`update mail.job set message=${first.messageId},submission=${r.id},receipt=${db.json(r)},accepted=${now},sealed=null
  where event=${event} and receipt is null`;
  if (!changed.count) {
    const [same] = await db`select from mail.job where event=${event} and receipt=${db.json(r)}`;
    if (!same) throw new MailFault("conflict");
  }
  await project(db, {
    id: first.messageId,
    state: first.state,
    revision: 1,
    acceptedAt: r.acceptedAt,
    updatedAt: r.acceptedAt,
    expiresAt: r.expiresAt,
  });
  const waiting =
    await db`update mail.event e set pending=false from mail.stream s where e.family=s.family and e.pending and e.message=${first.messageId} returning e.data,e.generation=s.generation as active`;
  for (const e of waiting) {
    if (e.data.message.acceptedAt !== r.acceptedAt || e.data.message.expiresAt !== r.expiresAt)
      throw new MailFault("conflict");
    if (e.active) await project(db, e.data.message);
    else await effects(db, event, e.data.message);
  }
}
async function consume(db: Tx, family: string, generation: number, page: Page) {
  for (const e of page.items) {
    const known = await project(db, e.message);
    const saved = await db`insert into mail.event as old (family,generation,id,message,data,pending)
      values(${family},${generation},${e.eventId},${e.message.id},${db.json(e)},${!known})
      on conflict(family,generation,id) do update set pending=excluded.pending where old.data=excluded.data`;
    if (!saved.count) throw new MailFault("conflict");
  }
}
async function scan(
  client: Client,
  j: {
    key: string;
    message: string | null;
    language: string;
    deadline: string;
    policy: number | null;
  },
) {
  await client.discover("messages.read");
  let receipt: Receipt | undefined;
  try {
    if (j.message) return { view: await client.status(j.message) };
    const first = await client.lookup(j.key, {
      language: j.language,
      deadline: Number(j.deadline),
      policy: j.policy,
    });
    // A post-restore barrier alone cannot disprove earlier acceptance.
    if ("cancelled" in first) return { blocked: true };
    receipt = first;
    return { receipt, view: await client.status(first.recipients[0].messageId) };
  } catch (e) {
    if (e instanceof MailFault && (e.kind === "missing" || e.kind === "conflict"))
      return { missing: e.kind, receipt };
    throw e;
  }
}

export async function poll(db: postgres.Sql, client: Client, now: () => number) {
  const [s] = await db`update mail.stream set reader=gen_random_uuid(),reader_until=${now() + 45000}
      where family=${client.family} and scope=${client.route.scope} and retry<=${now()} and phase<>'review'
      and reader_until<=${now()} returning *`;
  if (!s) return false;
  const owns = (tx: Tx) =>
    tx`select family from mail.stream where family=${s.family} and generation=${s.generation}
       and version=${s.version} and reader=${s.reader} for update`;
  try {
    if (s.phase === "scan") {
      const [j] =
        await db`select event,key,message,language,deadline,lease,policy::float8 as policy from mail.job
          where scan and greatest(until_ms,cancel_after)<=${now()} order by event limit 1`;
      if (j) {
        const result = await scan(client, {
          key: j.key,
          policy: j.policy,
          message: j.message,
          language: j.language,
          deadline: j.deadline,
        });
        return await db.begin(async (tx) => {
          if (!(await owns(tx)).length) return false;
          const [available] =
            await tx`select from mail.job where event=${j.event} and scan and greatest(until_ms,cancel_after)<=${now()}
              and lease is not distinct from ${j.lease} for update skip locked`;
          if (!available) return false;
          // A key barrier cannot disprove acceptance before a gap or restore.
          let missing = result.missing ?? (result.blocked ? "unconfirmed" : undefined);
          if (result.receipt) await record(tx, j.event, result.receipt, now());
          if (result.view) {
            try {
              if (!(await project(tx, result.view))) throw new MailFault("conflict");
            } catch (e) {
              if (!(e instanceof MailFault)) throw e;
              missing = "conflict";
            }
          }
          if (missing) await review(tx, j.event, missing);
          await tx`update mail.job set scan=false,lease=null,until_ms=0,
            done=done and not (${!!missing} and message is null),
            stop=stop or ${!!missing},sealed=case when ${!!missing} then null else sealed end,
            due=case when ${!!missing} then ${Number.MAX_SAFE_INTEGER} else due end,
            problem=coalesce(${missing ?? null},problem)
            where event=${j.event}`;
          await tx`update mail.stream set version=version+1,fault=null,failures=0`;
          return true;
        });
      }
      if ((await db`select from mail.job where scan limit 1`).length) return false;
    }
    await client.discover("events.read");
    const p = await client.events(s.cursor_token ?? undefined);
    if (
      p.items.length &&
      (p.nextCursor === s.cursor_token || s.recent_cursors.includes(p.nextCursor))
    )
      throw new MailFault("stalled");
    return await db.begin(async (tx) => {
      if (!(await owns(tx)).length) return false;
      await consume(tx, s.family, s.generation, p);
      const recoveryPhase = p.items.length ? "overlap" : "review";
      const phase = s.phase === "open" ? "open" : recoveryPhase;
      const last = p.items.at(-1);
      await tx`update mail.stream set version=version+1,cursor_token=${p.nextCursor},phase=${phase},last_page=${now()},fault=null,failures=0,
         recent_cursors=case when cursor_token is null or cursor_token=${p.nextCursor} then recent_cursors
            else array_prepend(cursor_token,recent_cursors[1:31]) end,
         feed_lag_ms=${last ? Math.max(0, now() - Date.parse(last.recordedAt)) : null},
         retry=${now() + (p.items.length ? 0 : 5000)}`;
      return true;
    });
  } catch (e) {
    const issue = e instanceof MailFault ? e : new MailFault("unconfirmed");
    await db.begin(async (tx) => {
      if (!(await owns(tx)).length) return;
      if (issue.kind === "expired" && s.phase !== "scan") {
        await tx`update mail.stream set version=version+1,phase='scan',cursor_token=null,recent_cursors='{}',gaps=gaps+1,fault='expired',retry=0`;
        await tx`update mail.job set scan=(message IS NOT NULL OR attempts>0)`;
      } else {
        const quarantine =
          ["conflict", "invalid", "configuration"].includes(issue.kind) || s.failures >= 7;
        await tx`update mail.stream set version=version+1,fault=${issue.kind},failures=failures+1,
          phase=case when ${quarantine} then 'review' else phase end,
          retry=${now() + wait(s.failures, issue.wait)}`;
      }
    });
    return false;
  } finally {
    await db`update mail.stream set reader=null,reader_until=0 where reader=${s.reader}`;
  }
}
