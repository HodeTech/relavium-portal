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
    where family=${client.family} and evidence_due<=${now} and not scan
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
  proof: Delivery,
  retry: number | null,
) {
  const provider = proof.providerAcceptedAt ?? null;
  const delivered = proof.deliveredAt ?? null;
  const result = await tx`update mail.job set
    cancellation_requested=cancellation_requested or ${proof.cancellationRequested},
    stop=stop or ${proof.cancellationRequested},
    provider_accepted_at=coalesce(provider_accepted_at,${provider}),
    delivered_at=coalesce(delivered_at,${delivered}),
    evidence_fault=null,evidence_checks=evidence_checks+1,evidence_failures=0,
    evidence_due=case when coalesce(provider_accepted_at,${provider}) is not null
      and coalesce(delivered_at,${delivered}) is not null then null else ${retry}::bigint end
    where event=${event} and message=${proof.id}
    and (provider_accepted_at is null or ${provider}::timestamptz is null or provider_accepted_at=${provider})
    and (delivered_at is null or ${delivered}::timestamptz is null or delivered_at=${delivered})`;
  if (!result.count) throw new MailFault("conflict");
}

export async function evidenceOne(s: EvidenceServices) {
  const { db, client, clock } = s;
  const j = await claim(s);
  if (!j) return false;
  const owns = (tx: postgres.TransactionSql) =>
    tx`select from mail.stream where evidence_reader=${j.evidence_reader} for update`;
  try {
    const view: Message = j.current_view;
    const horizon = Date.parse(view.updatedAt) + j.retention_days * 86400000;
    const proof = await client.delivery(j.message);
    const next = clock() + Math.min(3600000, 5000 * 2 ** Math.min(j.evidence_checks, 10));
    await db.begin(async (tx) => {
      if (!(await owns(tx)).length) return;
      await save(tx, j.event, proof, next < horizon ? next : null);
    });
    // The unversioned proof stands even when its newer status is temporarily
    // unavailable. Only a status or event may replace the revisioned view.
    if (proof.state !== view.state) {
      const current = await client.status(j.message);
      await db.begin(async (tx) => {
        if ((await owns(tx)).length) await project(tx, current);
      });
    }
  } catch (e) {
    const issue = e instanceof MailFault ? e : new MailFault("unconfirmed");
    const park = !["retry", "unconfirmed"].includes(issue.kind) || j.evidence_failures >= 7;
    await db.begin(async (tx) => {
      if (!(await owns(tx)).length) return;
      if (park) await review(tx, j.event, issue.kind);
      await tx`update mail.job set evidence_fault=${issue.kind},evidence_failures=${j.evidence_failures + 1},
        evidence_due=${park ? null : clock() + wait(j.evidence_failures, issue.wait)} where event=${j.event}`;
    });
  } finally {
    await db`update mail.stream set evidence_reader=null,evidence_until=0 where evidence_reader=${j.evidence_reader}`;
  }
  return true;
}
