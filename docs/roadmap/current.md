# Current development position

**Product Phase 2 · Build Phase 5 · 2026-12-22**

[Option A](../decisions/0007-isolated-development.md) authorizes isolated development of the individual pilot. The [workspace](../project-structure.md) now supports private builds and local rehearsals. Commercial permissions, real integrations and release remain separate.

## Where to resume

Start with the [PR 2 merge verification](p02-evidence.md#pr-2-merge-verification) and [remaining integration checks](tracking.md#p02). The account, onboarding, device, session and staff journeys use synthetic inputs. [Team and Enterprise examples](p02-evidence.md#personal-context-and-organization-design-review) remain design studies for P11 and P12.

1. **Start with [P00-05](p00-entry-conditions.md#p00-05-reconcile-existing-contracts-and-decisions).** List outdated domain, login, routing, spending and reporting rules. Identify each contract owner and the decision needed for [R5-00](../../../Relavium/docs/roadmap/phases/phase-5-managed-inference.md#r5-00-reconcile-product-decisions). This review can proceed during the Relavium MVP.
2. **Prepare [P03-01](p03-model-publication.md#p03-01-ingest-verified-candidates), the next Portal feature.** Before importing model candidates, verify the P01-04 storage inputs and obtain [R5-02 reader examples](../../../Relavium/docs/roadmap/phases/phase-5-managed-inference.md#r5-02-define-the-official-provider-reader) for trusted, malformed, stale, revoked and unsupported revisions. The [R5-01 account reader](p01-evidence.md#relavium-account-reader) covers a different contract. Hold ingestion until the [isolated input checks](entry-review.md#isolated-development) pass.
3. **Parallel work.** Catalog can freeze [C5-01 compatibility examples](../../../relavium-catalog/docs/roadmap/phase-5-managed-inference.md#c5-01-freeze-the-compatibility-baseline). While waiting for R5-02, Portal can verify P01-04 inputs and prepare [P04-01](p04-usage-ledger.md#p04-01-version-the-price-basis) with synthetic rates. Binding prices require P00-06.

## Operational and client follow-up

- **Relavium compatibility.** When the MVP ships, [qualify the released client](handoffs.md#resume-after-the-relavium-mvp) for R5-01 and P01-03. Repeat the P01-04 review and storage checks immediately after P01-03 acceptance. Reassess P01-06 when P01-04 and P01-05 are accepted.
- **Helsinki test · P01-05.** Master `cfd2c51` produced a [verified static pair](p02-evidence.md#pr-2-preview-digests). The [last host check](p01-evidence.md#helsinki-receiver-and-owner-probe) recorded `1143552`. Keep readiness at `probe`. Check the served files and follow the [owner dispatch procedure](../runbooks/helsinki-preview.md#publish-to-helsinki-test) for any publication. The private account flows remain local.

The owner can pursue company formation, merchant acceptance and written provider rights in parallel using the [owner checkpoints](entry-review.md#owner-checkpoints). Verify [F14 and F17](verification.md#approved-product-amendments) and resolve the remaining financial cases at P00-06. Leave [open decisions](../decisions/README.md) open until reviewed.

Apply the [real integration checklist](entry-review.md#real-integration) before building any real binding. [P00-07](p00-entry-conditions.md#p00-07-check-product-phase-1-and-r1) requires its own evidence and decision. Follow P10-04, P10-05 and P10-06 for candidate review, controlled purchase and public release.

## Parallel HodeMail work

[ADR-0013](../decisions/0013-hodemail.md) selects HodeMail for all email. Keep [P02 capture](p02-evidence.md#hodemail-preparation) local. Review the [proposed templates](handoffs.md#hodemail-in-parallel) for sign-in, recovery, device notices and renewal amounts before qualification. Inbound support and campaigns require separate capabilities.

## Parallel UptimeFinch work

The owner selected [UptimeFinch](../decisions/0006-uptimefinch.md) for `status.relavium.ai`. Compare the [handoff](handoffs.md#uptimefinch-in-parallel) and use a local receiver during isolated development. No UptimeFinch release is required for P00-07 or P05-07. Collect paired evidence in P10 before relying on the public status path.

## Handoff after a session

Keep task state in the [register](tracking.md) alone. Link the last checked revision, unfinished steps, open questions, outcome and next safe action. Read the [review checks](review-actions.md) and the [candidate plan](verification.md) when assessing delivery. Update this page when the operating phase changes, without duplicating task status.
