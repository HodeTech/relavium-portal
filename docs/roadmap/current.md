# Current development position

**Product Phase 2 · Build Phase 5 · 2026-12-25**

[Option A](../decisions/0007-isolated-development.md) authorizes isolated development of the individual pilot. The [workspace](../project-structure.md) now supports private builds and local rehearsals. Commercial permissions, real integrations and release remain separate.

## Where to resume

[PR 3](p03-evidence.md#pr-3-merge-verification) brings the six private model publication paths into Master. Reuse the [pinned reader examples](p03-evidence.md#releases-and-readback) for regression and the [P02 account inputs](p02-evidence.md#pr-2-merge-verification) for personal ownership. See [P03 remaining checks](tracking.md#p03) before connecting any reader.

[PR 4](p04-evidence.md#pr-4-merge-verification) merged all eight isolated P04 tasks into Master at `c78dbf2`. Use the [journal through migration 013](../reference/usage-ledger.md#policy-transition) for private gateway tests. The [remaining P04 checks](tracking.md#p04) cover connected financial and operational acceptance.

[PR 5](p05-evidence.md#pr-5-merge-verification) merged the isolated gateway into Master at `ca505b8`. P05-01 through P05-06 cover local provider access, capacity, streams, media, spending controls and cost comparison. The [private gateway profile](../reference/inference.md#private-gateway-profile) uses synthetic providers. The [gateway entry point](../../apps/gateway/src/main.ts) exposes readiness and version only.

[P06 private checkout](p06-evidence.md#pr-6-review-and-retest) implements the seven [isolated tasks](tracking.md#p06) on development, pending PR review. It uses private account views, captured notices and a [Dodo protocol rehearsal](p06-evidence.md#dodo-protocol-rehearsal). Dodo is the first intended merchant. Follow the [qualification checklist](../runbooks/merchant-qualification.md) before any external work. The public preview has no checkout. Keep merchant access and external sandboxes closed until P00-02 and P00-07. Verify commercial money rules at P00-06.

1. **Resume with [P07-01](p07-subscription-lifecycle.md#p07-01-preview-a-transfer-of-paid-value) after private review.** Recheck [P06 paid terms](p06-evidence.md#terms-and-funds) and [P04 reservations](p04-usage-ledger.md#p04-05-reserve-and-settle-once). Reproduce the monthly Plus to Pro charges of $40 and $46 and the annual month-six example of $396.67. Keep upgrades, renewal collection and refunds synthetic.
2. **Return to [P05-07](p05-evidence.md#client-handoff) with Relavium.** R5-08 through R5-12 consume the [gateway handoff](handoffs.md). R5-13 supplies the installed CLI with Relavium Access. Repeat the Free and existing BYOK journeys on approved joint staging after P00-07 with P00-03 permission for each route. Track [remaining connected work](tracking.md#p05) separately.
3. **Keep the outstanding handoffs visible.** Relavium owns R5-00 amendments from the [P00-05 change list](p00-reconciliation.md). [P02 integration checks](tracking.md#p02) cover real identities and devices. [Team and Enterprise examples](p02-evidence.md#personal-context-and-organization-design-review) remain design studies for P11 and P12.

## Operational and client follow-up

- **Quality checks.** The SonarCloud gates passed on [PR 5 and Master](p05-evidence.md#pr-5-merge-verification). The PR reported zero new issues. Review the 279 issues on the separate Master baseline and investigate why both reports show 0.0% new-code coverage despite the executed tests.
- **Relavium compatibility.** When the MVP ships, [qualify the released client](handoffs.md#resume-after-the-relavium-mvp) for R5-01 and P01-03. Repeat the P01-04 review and storage checks immediately after P01-03 acceptance. Reassess P01-06 when P01-04 and P01-05 are accepted.
- **Helsinki test · P01-05.** Master `ca505b8` produced the [same six static files](p05-evidence.md#pr-5-merge-verification) as PRs 2–4. The [last host check](p01-evidence.md#helsinki-receiver-and-owner-probe) recorded `1143552`. Keep readiness at `probe`. Check the served files and follow the [owner dispatch procedure](../runbooks/helsinki-preview.md#publish-to-helsinki-test) for any publication. The private account, publication, ledger and gateway workspaces remain local.

The owner can pursue company formation, merchant acceptance and written provider rights in parallel using the [owner checkpoints](entry-review.md#owner-checkpoints). The owner accepted [K1–K6](../decisions/0016-individual-pilot-policy.md) on 2026-12-23. Verify [financial examples](verification.md#individual-pilot-policy-checks) with seller and merchant evidence at P00-06. Return [shared amendments and operating limits](p00-reconciliation.md#owner-direction-for-r5-00) through R5-00. Leave [open decisions](../decisions/README.md) open until reviewed.

Apply the [real integration checklist](entry-review.md#real-integration) before building any real binding. [P00-07](p00-entry-conditions.md#p00-07-check-product-phase-1-and-r1) requires its own evidence and decision. Follow P10-04, P10-05 and P10-06 for candidate review, controlled purchase and public release.

## Parallel HodeMail work

[ADR-0013](../decisions/0013-hodemail.md) selects HodeMail for all email. Keep [P02 capture](p02-evidence.md#hodemail-preparation) local. Review the [proposed templates](handoffs.md#hodemail-in-parallel) for sign-in, recovery, device notices and renewal amounts before qualification. Inbound support and campaigns require separate capabilities.

## Parallel UptimeFinch work

The owner selected [UptimeFinch](../decisions/0006-uptimefinch.md) for `status.relavium.ai`. Compare the [handoff](handoffs.md#uptimefinch-in-parallel) and use a local receiver during isolated development. No UptimeFinch release is required for P00-07 or P05-07. Collect paired evidence in P10 before relying on the public status path.

## Handoff after a session

Keep task state in the [register](tracking.md) alone. Link the last checked revision, unfinished steps, open questions, outcome and next safe action. Read the [review checks](review-actions.md) and the [candidate plan](verification.md) when assessing delivery. Update this page when the operating phase changes, without duplicating task status.
