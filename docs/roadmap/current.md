# Current development position

**Product Phase 2 · Build Phase 5 · 2026-12-28**

[Option A](../decisions/0007-isolated-development.md) authorizes isolated development of the individual pilot. The [workspace](../project-structure.md) now supports private builds and local rehearsals. Commercial permissions, real integrations and release remain separate.

## Where to resume

[PR 3](p03-evidence.md#pr-3-merge-verification) brings the six private model publication paths into Master. Reuse the [pinned reader examples](p03-evidence.md#releases-and-readback) for regression and the [P02 account inputs](p02-evidence.md#pr-2-merge-verification) for personal ownership. See [P03 remaining checks](tracking.md#p03) before connecting any reader.

[PR 4](p04-evidence.md#pr-4-merge-verification) merged all eight isolated P04 tasks into Master at `c78dbf2`. Use the [journal through migration 013](../reference/usage-ledger.md#policy-transition) for private gateway tests. The [remaining P04 checks](tracking.md#p04) cover connected financial and operational acceptance.

[PR 5](p05-evidence.md#pr-5-merge-verification) merged the isolated gateway into Master at `ca505b8`. P05-01 through P05-06 cover local provider access, capacity, streams, media, spending controls and cost comparison. The [private gateway profile](../reference/inference.md#private-gateway-profile) uses synthetic providers. The [gateway entry point](../../apps/gateway/src/main.ts) exposes readiness and version only.

[PR 6](p06-evidence.md#pr-6-merge-verification) merged all seven [isolated P06 tasks](tracking.md#p06) into Master at `e37b0bf`. The private portal covers individual checkout, subscriptions, manual and automatic top-ups, payment history and protected documents. The [Dodo adapter](../reference/dodo-payments.md) uses synthetic responses. Notices are captured locally. The public preview has no checkout. Follow [merchant qualification](../runbooks/merchant-qualification.md) before external work, including a sandbox.

[PR 8](p07-evidence.md#pr-8-merge-verification) merged all seven [isolated P07 tasks](tracking.md#p07) into Master at `9a42318`. Reuse the tested subscription, renewal, refund, staff adjustment and settlement histories. The [HodeConnect rehearsal](hodeconnect-delivery.md#workflow-decisions) covers nine purposes across three local scopes. [Connected acceptance](p07-evidence.md#connected-acceptance) remains open.

[PR 9](p08-evidence.md#pr-9-merge-verification) merged the six [isolated P08 deliveries](tracking.md#p08) and [HodeConnect M4f](hodeconnect-delivery.md#m4f-delivery-matrix) into Master at `53ff9e2`. The private workspaces cover dashboard and history, staff investigations, support, language checks and plan rehearsals. Plan changes use synthetic terms. No public tariff or external delivery was activated.

[PR 10](p09-evidence.md#pr-10-merge-verification) merged the five [isolated P09 deliveries](tracking.md#p09) into Master at `b11b561`. Staff can review terms, audience, budgets and losses. Customers can combine a first-payment discount on a monthly plan with usage credit when both offers allow it. [Combined reports](../reference/commerce.md#private-contribution-report) count shared transactions once. These flows use synthetic offers and local payment evidence. Campaign mail, merchant qualification and commercial approval remain open.

1. **Prepare [P10-01 and P10-02](p09-evidence.md#p10-input-review) in parallel.** Draft bilingual model evaluation scripts and simulate 50, 150 and 300 streams, repeating each load with one gateway down. P00-08 permits local rehearsals only. P05-07 is the shared dependency for real qualification. Catalog supplies C5-10 for model selection and Portal supplies P08-03 for measurement. Check [P00-07](entry-review.md#real-integration) before using any external environment.
2. **Collect the remaining [P08 evidence](tracking.md#p08).** Relavium owns R5-11 for the same account and term. HodeConnect owns the verified inbound support contract. Billing needs approved terms and renewal consent. Repeat the integrated status and accessibility journeys at P10-04. Keep campaigns off the three transactional email scopes.
3. **Return to [P05-07](p05-evidence.md#client-handoff) with Relavium.** R5-08 through R5-12 consume the [gateway handoff](handoffs.md). R5-13 supplies the installed CLI with Relavium Access. Repeat the Free and existing BYOK journeys on approved joint staging after P00-07 with P00-03 permission for each route. Track [remaining connected work](tracking.md#p05) separately.
4. **Keep the outstanding handoffs visible.** Relavium owns R5-00 amendments from the [P00-05 change list](p00-reconciliation.md). [P02 integration checks](tracking.md#p02) cover real identities and devices. [Team and Enterprise examples](p02-evidence.md#personal-context-and-organization-design-review) remain design studies for P11 and P12.

## Operational and client follow-up

- **Quality checks.** The [Master gate](p09-evidence.md#pr-10-merge-verification) passed at `b11b561` with 89.1% coverage. Sonar reported no bugs or vulnerabilities. All 69 open findings concern repeated SQL literals. The [46 earlier findings](p09-evidence.md#master-review) remain open and the [23 additions](p09-evidence.md#pr-10-analysis) match the reviewed campaign migrations. Preserve applied migration history.
- **Relavium compatibility.** When the MVP ships, [qualify the released client](handoffs.md#resume-after-the-relavium-mvp) for R5-01 and P01-03. Repeat the P01-04 review and storage checks immediately after P01-03 acceptance. Reassess P01-06 when P01-04 and P01-05 are accepted.
- **Helsinki test · P01-05.** The [PR 10 preview comparison](p09-evidence.md#pr-10-merge-verification) covers the six static files only. The [last host check](p01-evidence.md#helsinki-receiver-and-owner-probe) recorded `1143552`. GitHub reported public visibility on 2026-12-28. [ADR-0011](../decisions/0011-portal-test-delivery.md) requires a private repository for both probe and publish. The owner must resolve this before the next [dispatch](../runbooks/helsinki-preview.md#publish-to-helsinki-test). The private account, publication, ledger, gateway, billing and campaign workspaces remain local.

The owner can pursue company formation, merchant acceptance and written provider rights in parallel using the [owner checkpoints](entry-review.md#owner-checkpoints). The owner accepted [K1–K6](../decisions/0016-individual-pilot-policy.md) on 2026-12-23. Verify [financial examples](verification.md#individual-pilot-policy-checks) with seller and merchant evidence at P00-06. Return [shared amendments and operating limits](p00-reconciliation.md#owner-direction-for-r5-00) through R5-00. Leave [open decisions](../decisions/README.md) open until reviewed.

Apply the [real integration checklist](entry-review.md#real-integration) before building any real binding. [P00-07](p00-entry-conditions.md#p00-07-check-product-phase-1-and-r1) requires its own evidence and decision. Follow P10-04, P10-05 and P10-06 for candidate review, controlled purchase and public release.

## Parallel HodeConnect work

The [REST v2 delivery form](hodeconnect-delivery.md) covers nine existing purposes across three synthetic scopes. [ADR-0013](../decisions/0013-hodemail.md) keeps external delivery closed. After P00-07, qualify each approved environment, issuer ownership and release-time revocation with the [handoff owners](handoffs.md#hodeconnect-in-parallel). Inbound support and campaigns require separate contracts.

## Parallel UptimeFinch work

The owner selected [UptimeFinch](../decisions/0006-uptimefinch.md) for `status.relavium.ai`. Compare the [handoff](handoffs.md#uptimefinch-in-parallel) and use a local receiver during isolated development. No UptimeFinch release is required for P00-07 or P05-07. Collect paired evidence in P10 before relying on the public status path.

## Handoff after a session

Keep task state in the [register](tracking.md) alone. Link the last checked revision, unfinished steps, open questions, outcome and next safe action. Read the [review checks](review-actions.md) and the [candidate plan](verification.md) when assessing delivery. Update this page when the operating phase changes, without duplicating task status.
