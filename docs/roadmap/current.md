# Current development position

**Product Phase 2 · Build Phase 5 · 2026-12-23**

[Option A](../decisions/0007-isolated-development.md) authorizes isolated development of the individual pilot. The [workspace](../project-structure.md) now supports private builds and local rehearsals. Commercial permissions, real integrations and release remain separate.

## Where to resume

[PR 3](p03-evidence.md#pr-3-merge-verification) brings the six private model publication paths into Master. Reuse the [pinned reader examples](p03-evidence.md#releases-and-readback) for regression and the [P02 account inputs](p02-evidence.md#pr-2-merge-verification) for personal ownership. See [P03 remaining checks](tracking.md#p03) before connecting any reader.

[PR 4](p04-evidence.md#pr-4-merge-verification) merged all eight isolated P04 tasks into Master at `c78dbf2`. Use the [journal through migration 013](../reference/usage-ledger.md#policy-transition) for private gateway tests. The [remaining P04 checks](tracking.md#p04) cover connected financial and operational acceptance.

1. **Start [P05-01](p05-inference-gateway.md#p05-01-isolate-provider-access) in isolation.** Recheck [safeguards](p01-evidence.md#safeguards-and-local-receiver) and [synthetic deployment qualification](p03-evidence.md#releases-and-readback). Exercise gateway-only dummy references, rotation, draining and throttling against local substitutes. Require P00-03 and P00-07 before building an actual binding.
2. **Prepare [P05-02](p05-inference-gateway.md#p05-02-schedule-work-fairly) with private inputs.** Use the [hold and recovery protocol](../reference/usage-ledger.md#held-and-uncertain-work), P03-05 offers and the explicit P04-08 fixture only after checking the consumed revisions. Keep waiting work outside reservations. Repeat safety checks after R5-00 policy review. For [P05-03](p05-inference-gateway.md#p05-03-stream-and-finish-requests), extend the P03 stream exercise to cover durable settlement and recovery.
3. **Keep the outstanding handoffs visible.** Relavium owns R5-00 amendments from the [P00-05 change list](p00-reconciliation.md). [P02 integration checks](tracking.md#p02) cover real identities and devices. [Team and Enterprise examples](p02-evidence.md#personal-context-and-organization-design-review) remain design studies for P11 and P12.

## Operational and client follow-up

- **Quality checks.** [PR 4 and Master](p04-evidence.md#pr-4-merge-verification) passed their gates. Portal still needs to assess the reported issues and verify what coverage data reaches SonarCloud. Keep the PR and Master baselines separate.
- **Relavium compatibility.** When the MVP ships, [qualify the released client](handoffs.md#resume-after-the-relavium-mvp) for R5-01 and P01-03. Repeat the P01-04 review and storage checks immediately after P01-03 acceptance. Reassess P01-06 when P01-04 and P01-05 are accepted.
- **Helsinki test · P01-05.** Master `c78dbf2` produced the [same six static files](p04-evidence.md#pr-4-merge-verification) as PR 2 and PR 3. The [last host check](p01-evidence.md#helsinki-receiver-and-owner-probe) recorded `1143552`. Keep readiness at `probe`. Check the served files and follow the [owner dispatch procedure](../runbooks/helsinki-preview.md#publish-to-helsinki-test) for any publication. The private account, publication and ledger workspaces remain local.

The owner can pursue company formation, merchant acceptance and written provider rights in parallel using the [owner checkpoints](entry-review.md#owner-checkpoints). The owner accepted [K1–K6](../decisions/0016-individual-pilot-policy.md) on 2026-12-23. Verify [financial examples](verification.md#individual-pilot-policy-checks) with seller and merchant evidence at P00-06. Return [shared amendments and operating limits](p00-reconciliation.md#owner-direction-for-r5-00) through R5-00. Leave [open decisions](../decisions/README.md) open until reviewed.

Apply the [real integration checklist](entry-review.md#real-integration) before building any real binding. [P00-07](p00-entry-conditions.md#p00-07-check-product-phase-1-and-r1) requires its own evidence and decision. Follow P10-04, P10-05 and P10-06 for candidate review, controlled purchase and public release.

## Parallel HodeMail work

[ADR-0013](../decisions/0013-hodemail.md) selects HodeMail for all email. Keep [P02 capture](p02-evidence.md#hodemail-preparation) local. Review the [proposed templates](handoffs.md#hodemail-in-parallel) for sign-in, recovery, device notices and renewal amounts before qualification. Inbound support and campaigns require separate capabilities.

## Parallel UptimeFinch work

The owner selected [UptimeFinch](../decisions/0006-uptimefinch.md) for `status.relavium.ai`. Compare the [handoff](handoffs.md#uptimefinch-in-parallel) and use a local receiver during isolated development. No UptimeFinch release is required for P00-07 or P05-07. Collect paired evidence in P10 before relying on the public status path.

## Handoff after a session

Keep task state in the [register](tracking.md) alone. Link the last checked revision, unfinished steps, open questions, outcome and next safe action. Read the [review checks](review-actions.md) and the [candidate plan](verification.md) when assessing delivery. Update this page when the operating phase changes, without duplicating task status.
