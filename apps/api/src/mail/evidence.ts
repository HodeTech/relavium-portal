import type postgres from "postgres";
import { project, review, wait } from "./inbox.ts";
import { type Client, type Delivery, MailFault, type Message } from "./rest.ts";

interface EvidenceServices {
  db: postgres.Sql;
  client: Client;
  clock: () => number;
}

// Evidence has no revision. Follow incomplete proofs independently of status
// and do not consume a writer or cancellation lease while waiting for HTTP.
async function claim({ db, client, clock }: EvidenceServices) {
  const now = clock();
  const [row] = await db`with candidate as (
    select event,message,current_view,evidence_checks,evidence_failures,retention_days from mail.job
    where family=${client.family} and evidence_due<=${now} and not scan and current_view is not null
    order by evidence_due limit 1
  )
  update mail.stream s set evidence_reader=gen_random_uuid(),evidence_until=${now + 30000}
    from candidate j where s.scope=${client.route.scope} and s.family=${client.family}
    and s.evidence_until<=${now}
    returning s.evidence_reader,j.*`;
  return row;
}

async function save(
  tx: postgres.TransactionSql,
  event: string,
  revision: number,
  proof: Delivery,
  retry: number | null,
  audit: number | null,
) {
  const provider = proof.providerAcceptedAt ?? null;
  const delivered = proof.deliveredAt ?? null;
  // An event may have advanced the view during HTTP. Merge independent
  // timestamps, but leave the newer revision's reconciliation schedule intact.
  const [result] = await tx`update mail.job set
    evidence_pending=case when current_view->>'revision'=${String(revision)}
      then evidence_pending or current_view->>'state' is distinct from ${proof.state}
      else evidence_pending end,
    cancellation_requested=cancellation_requested or ${proof.cancellationRequested},
    stop=stop or ${proof.cancellationRequested},
    provider_accepted_at=least(provider_accepted_at,${provider}::timestamptz),
    delivered_at=least(delivered_at,${delivered}::timestamptz),
    evidence_fault=null,evidence_checks=case when current_view->>'revision'=${String(revision)}
      then evidence_checks+1 else evidence_checks end,evidence_failures=0,
    evidence_due=case
      when current_view->>'revision' is distinct from ${String(revision)} then evidence_due
      when current_view->>'state'=${proof.state} and coalesce(provider_accepted_at,${provider}) is not null
      and coalesce(delivered_at,${delivered}) is not null then ${audit}::bigint else ${retry}::bigint end
    where event=${event} and message=${proof.id} returning evidence_pending`;
  if (!result) throw new MailFault("conflict");
  return result.evidence_pending;
}

export async function evidenceOne(s: EvidenceServices) {
  const { db, client, clock } = s;
  const j = await claim(s);
  if (!j) return false;
  const owns = (tx: postgres.TransactionSql) =>
    tx`select from mail.stream where evidence_reader=${j.evidence_reader} for update`;
  const view: Message = j.current_view;
  const updated = Date.parse(view.updatedAt);
  const horizon = updated + j.retention_days * 86400000;
  try {
    const proof = await client.delivery(j.message);
    // Even a complete pair can be corrected without a new revision.
    // Bound extra lookups to four checkpoints, independent of send rate.
    const now = clock();
    const audit =
      [1, 24, 168, 720].map((h) => updated + h * 3600000).find((at) => at > now && at < horizon) ??
      null;
    // A partial pair gets one short follow-up, then the same checkpoints.
    const next = j.evidence_checks === 0 && now + 5000 < horizon ? now + 5000 : audit;
    const pending = await db.begin(async (tx) => {
      if (!(await owns(tx)).length) return false;
      return save(tx, j.event, view.revision, proof, next, audit);
    });
    // The unversioned proof stands even when its newer status is temporarily
    // unavailable. Only a status or event may replace the revisioned view.
    if (pending) {
      const current = await client.status(j.message);
      await db.begin(async (tx) => {
        if (!(await owns(tx)).length) return;
        await project(tx, current);
        // A newer revision supersedes the proof in project(). An unchanged
        // status only resolves the conflict if it now agrees with the proof.
        if (current.state === proof.state) {
          await tx`update mail.job set evidence_pending=false where event=${j.event}
            and current_view=${tx.json(current)} and evidence_pending`;
        } else if (current.revision <= view.revision) {
          const [unresolved] = await tx`select from mail.job where event=${j.event}
            and current_view=${tx.json(view)} and evidence_pending`;
          if (unresolved) await review(tx, j.event, "conflict");
        }
      });
    }
  } catch (e) {
    const issue = e instanceof MailFault ? e : new MailFault("unconfirmed");
    const park = !["retry", "unconfirmed"].includes(issue.kind) || j.evidence_failures >= 7;
    await db.begin(async (tx) => {
      if (!(await owns(tx)).length) return;
      const retry = clock() + wait(j.evidence_failures, issue.wait);
      if (park) await review(tx, j.event, issue.kind);
      await tx`update mail.job set evidence_fault=${issue.kind},evidence_failures=${j.evidence_failures + 1},
        evidence_due=${park || retry >= horizon ? null : retry}
        where event=${j.event} and current_view->>'revision'=${String(view.revision)}`;
    });
  } finally {
    await db`update mail.stream set evidence_reader=null,evidence_until=0 where evidence_reader=${j.evidence_reader}`;
  }
  return true;
}
