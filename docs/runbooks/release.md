# Candidate, release and rollback

**Product Phase 2 · Build Phase 5 · 2026-12-19 · Design baseline** · [Private P09 extension · 2026-12-28](../roadmap/p09-evidence.md)

Use the [joint release plan](../roadmap/p10-pilot-release.md). No infrastructure action is authorized by this checklist. Until deployable production services exist, use it to identify required evidence.

## Establish the candidate

Collect the three Managed repository revisions, [UptimeFinch evidence](../roadmap/verification.md#uptimefinch-acceptance), every service artifact, migration level, supported CLI range, Catalog source and public revision, price and policy revisions, deployment scope and review owners. Verify the [P00-07 real integration decision](../roadmap/entry-review.md#real-integration) and any changed provider or merchant approval. Keep separate evidence for a simulated payment and a controlled live purchase.

## Commercial release only

Trace [Enterprise coverage](../reference/integration-evidence.md#enterprise-release-evidence) from P12-01 to the candidate in P12-07. Record a hold for any uncovered deployment. Exercise default prepayment and separately approved credit, funding reconciliation and suspension without cross-owner recovery. The individual pilot requires the P00-04 plan.

## Execution order for an authorized release

1. Expand storage in [reader and writer order](recovery.md#operations-and-mail-recovery). For private checkout apply migrations 014 through 030 in sequence. Before [026–030](../reference/data-ownership.md#campaign-recovery), stop new effects, retire old tabs and drain checkout, campaign, staff, gateway and worker transactions. The indexes require write-blocking locks. Replace the API serving `/private/v1/account` and `/private/v1/staff`, both private UIs and the worker together. Verify [paired readers](../reference/service-contracts.md#private-checkout-reader) before reopening, even with zero offers. The isolated campaign build has no mixed-version negotiation. Qualify connected compatibility separately.
2. Validate approved provider and account views without exposing unapproved offers. Check independent gateway drain, queues, merchant delivery and publication rollback.
3. Run the [candidate checks](../roadmap/verification.md), including review regressions for the target scope. Attach actual results. Hold if versions diverge or required evidence is absent.
4. At P10-05 obtain specific live authority. Confirm the controlled order, actual entitlement and processor record once. Keep its evidence private. A failed live comparison stops opening sales.
5. At P10-06 record the public decision. Recheck registration, a Free call, payment and matching rights, legacy BYOK, staff readiness and an independent read of `status.relavium.ai` and its fallback. Use P10-07 to review actual provider and merchant results.

## If a release fails

Stop new effects. Preserve running operations, confirmed postings, revocations and pending payments. Never roll back a database by deleting business history.

- **Checkout and mail.** Stop purchases, timers and mail selection. Retain readers and reconcilers compatible with all written settings and routes. Follow [checkout recovery](recovery.md#private-checkout-recovery) for captured payments, return claims and mail using their original identifiers. Retain the original issuer binding. A pre-019 capture reader cannot distinguish routed jobs.
- **Private campaigns.** After any term, decision, consent, capture, expense, redemption or grant write, keep the full schema through 030 and the matched API, Portal, Admin and worker. Repair forward. A pre-026 build may resume only on a verified pre-expansion copy before any new writes. [Freeze writers and reconcile](reconciliation.md#private-campaign-comparison) pending orders, grants, expiry dates and reports before reopening. Preserve unresolved holds for lookup. Never recreate a grant or retry a purchase to test recovery.
- **Models.** Use [corrective publication](model-publication.md).

Compare the recovered readers and collect a new decision. For later commercial releases add organization isolation, support duties and credit evidence under P11 and P12. Attach the [release record](../templates/release.md).
