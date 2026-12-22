# Current development position

**Product Phase 2 · Build Phase 5 · 2026-12-21**

[Option A](../decisions/0007-isolated-development.md) authorizes isolated development of the individual pilot. The [workspace](../project-structure.md) now supports private builds and local rehearsals. Commercial permissions, real integrations and release remain separate.

## Where to resume

Start with the [P02 isolated results](p02-evidence.md#handoff) and [task register](tracking.md#p02). The next operational step and the next development work can proceed independently.

1. **Helsinki test · P01-05.** The [receiver upgrade and owner probe](p01-evidence.md#helsinki-receiver-and-owner-probe) passed for Master `116c7c03`. Keep the unchanged web pair at `1143552` and readiness at `probe`. A [publication](../runbooks/helsinki-preview.md#publish-to-helsinki-test) requires a separately approved run for the exact reviewed Master revision. The [Relavium Access](../product-scope.md#relavium-access) preview is a development change.
2. **Decision review · [P00-05](p00-entry-conditions.md#p00-05-reconcile-existing-contracts-and-decisions).** Map conflicting legacy rules and contract owners for [R5-00](../../../Relavium/docs/roadmap/phases/phase-5-managed-inference.md#r5-00-reconcile-product-decisions). This can proceed during the Relavium MVP. Catalog can collect [C5-01](../../../relavium-catalog/docs/roadmap/phase-5-managed-inference.md#c5-01-freeze-the-compatibility-baseline) examples independently.
3. **Next Portal feature · [P03-01](p03-model-publication.md#p03-01-ingest-verified-candidates).** Before ingestion, verify the [isolated inputs](entry-review.md#isolated-development) from P01-04 and R5-02, including the trusted official reader examples. Hold ingestion if missing. Continue decision mapping and fixture preparation independently. Keep real identity, delivery, publication and provider routes disabled.
4. **Relavium compatibility.** The [offline account reader and source comparison](p01-evidence.md#relavium-account-reader) are complete. When the MVP ships, [qualify the released version](handoffs.md#resume-after-the-relavium-mvp) for R5-01 and P01-03. Repeat the P01-04 review and storage checks immediately after P01-03 acceptance. Reassess P01-06 when P01-04 and P01-05 are accepted.

The owner can pursue company formation, merchant acceptance and written provider rights in parallel using the [owner checkpoints](entry-review.md#owner-checkpoints). Verify [F14 and F17](verification.md#approved-product-amendments) and resolve the remaining financial cases at P00-06. Leave [open decisions](../decisions/README.md) open until reviewed.

Apply the [real integration checklist](entry-review.md#real-integration) before building any real binding. [P00-07](p00-entry-conditions.md#p00-07-check-product-phase-1-and-r1) requires its own evidence and decision. Follow P10-04, P10-05 and P10-06 for candidate review, controlled purchase and public release.

## Parallel HodeMail work

[ADR-0013](../decisions/0013-hodemail.md) selects HodeMail for all email. Keep [P02 capture](p02-evidence.md#hodemail-preparation) local. Coordinate [template and rollout gaps](handoffs.md#hodemail-in-parallel) now, especially recovery, device notices and renewal amounts. Inbound support and campaigns require separate capabilities. No live binding follows from this choice.

## Parallel UptimeFinch work

The owner selected [UptimeFinch](../decisions/0006-uptimefinch.md) for `status.relavium.ai`. Compare the [handoff](handoffs.md#uptimefinch-in-parallel) and use a local receiver during isolated development. No UptimeFinch release is required for P00-07 or P05-07. Collect paired evidence in P10 before relying on the public status path.

## Handoff after a session

Keep task state in the [register](tracking.md) alone. Link the last checked revision, unfinished steps, open questions, outcome and next safe action. Read the [review checks](review-actions.md) and the [candidate plan](verification.md) when assessing delivery. Update this page when the operating phase changes, without duplicating task status.
