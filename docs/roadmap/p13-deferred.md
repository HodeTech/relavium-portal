# P13 — Deferred decisions and future boundaries

**Product Phase 2 · Build Phase 5 · Deferred review · 2026-12-19**

[Roadmap](README.md) · [Status and evidence](tracking.md#p13) · [Verification](verification.md)

This is a review queue. Each item needs a later decision on scope and timing. None blocks the public pilot or the base commercial offer.

**Product decisions** [69](../analysis/private/product-decisions.md#69-enterprise-support-hours), [72](../analysis/private/product-decisions.md#72-enterprise-first-response-sla), [73](../analysis/private/product-decisions.md#73-managed-inference-gateway-availability-target), [74](../analysis/private/product-decisions.md#74-model-provider-outages), [75](../analysis/private/product-decisions.md#75-enterprise-gateway-uptime-sla), [76](../analysis/private/product-decisions.md#76-enterprise-gateway-uptime-guarantee-level), [77](../analysis/private/product-decisions.md#77-gateway-sla-service-credit-basis), [132](../analysis/private/product-decisions.md#132-external-campaign-expenses).

**For this phase** [Future decisions](../decisions/README.md) · [Contract review](../templates/contract-change.md) · [Measurement](../reference/operations.md)

## Work and acceptance

### P13-01 Review optional service guarantees

**Depends on** [P10-07](p10-pilot-release.md#p10-07-review-the-first-operating-period), [P12-06](p12-enterprise.md#p12-06-operate-support-tiers).

Use observed gateway availability, separate upstream failure measures, staffing, redundancy and tested recovery. Define measurement, exclusions, escalation, incident support and quote terms per deployment before offering a contractual SLA.

**Acceptance.** Keep decision 77 open until the owner selects a credit basis, rate, cap and application process. A 99.9% internal target cannot set a customer guarantee.

### P13-02 Revisit advertising imports

**Depends on** [P09-05](p09-campaigns.md#p09-05-warn-and-report-contribution), [P10-07](p10-pilot-release.md#p10-07-review-the-first-operating-period).

Assess demand for automated campaign expense imports after manual reporting is proven. Evaluate permission, duplicate spend and attribution rules before proposing an integration.

**Acceptance.** Document a separate proceed or defer decision. Manual expenses and historical reports keep their meaning.

### P13-03 Scope future cloud execution

If commissioned separately, use R5-00 and the [Phase 6 ownership correction](../../../Relavium/docs/roadmap/phases/phase-6-cloud-execution-portal.md) to assign only new execution needs. Reuse Portal identities, billing, roles and quotas. Evaluate the platform or chat domain, remote execution boundary and contracts. No worker in this plan may execute customer workflows remotely.

**Acceptance.** Record a separate scope decision before assigning cloud execution work. The Managed path remains operational without it.

## Phase exit

Return only approved future work to an active phase. Leave undecided items deferred.
