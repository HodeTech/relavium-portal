# Current development position

**Product Phase 2 · Build Phase 5 · 2026-12-27**

[Option A](../decisions/0007-isolated-development.md) authorizes isolated development of the individual pilot. The [workspace](../project-structure.md) now supports private builds and local rehearsals. Commercial permissions, real integrations and release remain separate.

## Where to resume

[PR 3](p03-evidence.md#pr-3-merge-verification) brings the six private model publication paths into Master. Reuse the [pinned reader examples](p03-evidence.md#releases-and-readback) for regression and the [P02 account inputs](p02-evidence.md#pr-2-merge-verification) for personal ownership. See [P03 remaining checks](tracking.md#p03) before connecting any reader.

[PR 4](p04-evidence.md#pr-4-merge-verification) merged all eight isolated P04 tasks into Master at `c78dbf2`. Use the [journal through migration 013](../reference/usage-ledger.md#policy-transition) for private gateway tests. The [remaining P04 checks](tracking.md#p04) cover connected financial and operational acceptance.

[PR 5](p05-evidence.md#pr-5-merge-verification) merged the isolated gateway into Master at `ca505b8`. P05-01 through P05-06 cover local provider access, capacity, streams, media, spending controls and cost comparison. The [private gateway profile](../reference/inference.md#private-gateway-profile) uses synthetic providers. The [gateway entry point](../../apps/gateway/src/main.ts) exposes readiness and version only.

[PR 6](p06-evidence.md#pr-6-merge-verification) merged all seven [isolated P06 tasks](tracking.md#p06) into Master at `e37b0bf`. The private portal covers individual checkout, subscriptions, manual and automatic top-ups, payment history and protected documents. The [Dodo adapter](../reference/dodo-payments.md) uses synthetic responses. Notices are captured locally. The public preview has no checkout. Follow [merchant qualification](../runbooks/merchant-qualification.md) before external work, including a sandbox.

[PR 8](p07-evidence.md#pr-8-merge-verification) merged all seven [isolated P07 tasks](tracking.md#p07) into Master at `9a42318`. Reuse the tested subscription, renewal, refund, staff adjustment and settlement histories. The [HodeConnect rehearsal](hodeconnect-delivery.md#verification) covers nine purposes across three local scopes. [Connected acceptance](p07-evidence.md#connected-acceptance) remains open.

1. **Prepare [P08-01](p08-operations.md#p08-01-complete-the-customer-dashboard).** Ask Relavium for [R5-11 output](handoffs.md#direct-dependencies-across-repositories) for the same account and term. Use the [P08 input review](p07-evidence.md#p08-input-review) to separate onboarding, spending and renewal checks from the CLI comparison. Keep P08-02 dependent on P05-07.
2. **Start independent work with [P08-03](p08-operations.md#p08-03-build-operational-views).** Reproduce the three local inputs under [P00-08](entry-review.md#isolated-development). Trace a synthetic account from a Free call through an upgrade and refund. Check read-only access and keep provider costs and staff notes private. P08-06 builds on these views.
3. **Return to [P05-07](p05-evidence.md#client-handoff) with Relavium.** R5-08 through R5-12 consume the [gateway handoff](handoffs.md). R5-13 supplies the installed CLI with Relavium Access. Repeat the Free and existing BYOK journeys on approved joint staging after P00-07 with P00-03 permission for each route. Track [remaining connected work](tracking.md#p05) separately.
4. **Keep the outstanding handoffs visible.** Relavium owns R5-00 amendments from the [P00-05 change list](p00-reconciliation.md). [P02 integration checks](tracking.md#p02) cover real identities and devices. [Team and Enterprise examples](p02-evidence.md#personal-context-and-organization-design-review) remain design studies for P11 and P12.

## Operational and client follow-up

- **Quality checks.** The [Master gate](p07-evidence.md#pr-8-merge-verification) passed at `9a42318` with 86.7% coverage. All five findings behind the [PR 7 merge failure](p06-evidence.md#pr-7-quality-verification) cleared. The remaining 36 PostgreSQL literal suggestions are [24 historical](p06-evidence.md#master-maintenance-after-pr-7) and [12 from PR 8](p07-evidence.md#sonar-review-at-743e900). Preserve the database and restore checks when changing those definitions.
- **Relavium compatibility.** When the MVP ships, [qualify the released client](handoffs.md#resume-after-the-relavium-mvp) for R5-01 and P01-03. Repeat the P01-04 review and storage checks immediately after P01-03 acceptance. Reassess P01-06 when P01-04 and P01-05 are accepted.
- **Helsinki test · P01-05.** The [PR 8 package](p07-evidence.md#pr-8-merge-verification) still matches the six public preview files from PRs 2–7. The [last host check](p01-evidence.md#helsinki-receiver-and-owner-probe) recorded `1143552`. GitHub reported public visibility on 2026-12-27. [ADR-0011](../decisions/0011-portal-test-delivery.md) requires a private repository for both probe and publish. The owner must resolve this before the next [dispatch](../runbooks/helsinki-preview.md#publish-to-helsinki-test). The private account, publication, ledger, gateway and billing workspaces remain local.

The owner can pursue company formation, merchant acceptance and written provider rights in parallel using the [owner checkpoints](entry-review.md#owner-checkpoints). The owner accepted [K1–K6](../decisions/0016-individual-pilot-policy.md) on 2026-12-23. Verify [financial examples](verification.md#individual-pilot-policy-checks) with seller and merchant evidence at P00-06. Return [shared amendments and operating limits](p00-reconciliation.md#owner-direction-for-r5-00) through R5-00. Leave [open decisions](../decisions/README.md) open until reviewed.

Apply the [real integration checklist](entry-review.md#real-integration) before building any real binding. [P00-07](p00-entry-conditions.md#p00-07-check-product-phase-1-and-r1) requires its own evidence and decision. Follow P10-04, P10-05 and P10-06 for candidate review, controlled purchase and public release.

## Parallel HodeConnect work

The [REST v2 delivery form](hodeconnect-delivery.md) covers nine existing purposes across three synthetic scopes. [ADR-0013](../decisions/0013-hodemail.md) keeps external delivery closed. After P00-07, qualify each approved environment, issuer ownership and release-time revocation with the [handoff owners](handoffs.md#hodeconnect-in-parallel). Inbound support and campaigns require separate contracts.

## Parallel UptimeFinch work

The owner selected [UptimeFinch](../decisions/0006-uptimefinch.md) for `status.relavium.ai`. Compare the [handoff](handoffs.md#uptimefinch-in-parallel) and use a local receiver during isolated development. No UptimeFinch release is required for P00-07 or P05-07. Collect paired evidence in P10 before relying on the public status path.

## Handoff after a session

Keep task state in the [register](tracking.md) alone. Link the last checked revision, unfinished steps, open questions, outcome and next safe action. Read the [review checks](review-actions.md) and the [candidate plan](verification.md) when assessing delivery. Update this page when the operating phase changes, without duplicating task status.
