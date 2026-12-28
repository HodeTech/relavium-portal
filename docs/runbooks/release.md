# Candidate, release and rollback

**Product Phase 2 · Build Phase 5 · 2026-12-19 · Design baseline**

Use the [joint release plan](../roadmap/p10-pilot-release.md). No infrastructure action is authorized by this checklist. Until deployable production services exist, use it to identify required evidence.

## Establish the candidate

Collect the three Managed repository revisions, [UptimeFinch evidence](../roadmap/verification.md#uptimefinch-acceptance), every service artifact, migration level, supported CLI range, Catalog source and public revision, price and policy revisions, deployment scope and review owners. Verify the [P00-07 real integration decision](../roadmap/entry-review.md#real-integration) and any changed provider or merchant approval. Keep separate evidence for a simulated payment and a controlled live purchase.

## Commercial release only

Trace [Enterprise coverage](../reference/integration-evidence.md#enterprise-release-evidence) from P12-01 to the candidate in P12-07. Record a hold for any uncovered deployment. Exercise default prepayment and separately approved credit, funding reconciliation and suspension without cross-owner recovery. The individual pilot requires the P00-04 plan.

## Execution order for an authorized release

1. Expand storage compatibly. For checkout, follow [reader and writer ordering](recovery.md#operations-and-mail-recovery) and apply migrations 014 through 029 in order before enabling the [paired private readers](../reference/service-contracts.md#private-checkout-reader). Drain checkout, campaign, staff and worker transactions before [026–029](../reference/data-ownership.md#campaign-recovery). The indexes require write-blocking locks. Retire earlier tabs and deploy readers that understand both forms. Keep new effects disabled until incompatible readers are gone or explicitly handled.
2. Validate approved provider and account views without exposing unapproved offers. Check independent gateway drain, queues, merchant delivery and publication rollback.
3. Run the [candidate checks](../roadmap/verification.md), including review regressions for the target scope. Attach actual results. Hold if versions diverge or required evidence is absent.
4. At P10-05 obtain specific live authority. Confirm the controlled order, actual entitlement and processor record once. Keep its evidence private. A failed live comparison stops opening sales.
5. At P10-06 record the public decision. Recheck registration, a Free call, payment and matching rights, legacy BYOK, staff readiness and an independent read of `status.relavium.ai` and its fallback. Use P10-07 to review actual provider and merchant results.

## If a release fails

Stop the affected new effects. Preserve running operations, confirmed postings, revocations and pending payments. Return to compatible application artifacts. For checkout, stop new purchases, retain the compatible reconciler and follow [checkout recovery](recovery.md#private-checkout-recovery). Never downgrade a routed writer to a reader that cannot resolve the original issuer. After writing lifecycle settings or selecting a mail route, retain the 017–029 readers, stop new purchases, timers and mail selection, and reconcile captured payments, return claims and mail by their original identifiers. A pre-019 capture reader cannot distinguish routed jobs. See the [recovery sequence](recovery.md#private-checkout-recovery). For model rollback use [corrective publication](model-publication.md). Avoid database rollback that deletes business history. Reconcile, compare the same readers and collect a new decision. Never use an ordinary purchase retry as a recovery check.

For later commercial releases add organization isolation, support duties and credit evidence under P11 and P12. Attach the [release record](../templates/release.md).
