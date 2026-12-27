# External integration evidence

**Product Phase 2 · Build Phase 5 · 2026-12-19 · Design baseline**

Keep a restricted evidence record for each service tier, host, account class, deployment, region and commercial purpose. A single model family may require several records. Use an opaque reference in the [entry review](../roadmap/p00-entry-conditions.md).

## Scope and timing

Use written evidence for the [owner checkpoints](../roadmap/entry-review.md#owner-checkpoints). Under P00-08 use local substitutes, record their assumptions and leave external checks open. Require P00-07 before implementing a real connection. Compare the eventual service with the written terms and record deviations before relying on it.

## Enterprise release evidence

[Relavium ADR-0015](../../../Relavium/docs/decisions/0015-managed-mode-data-handling-and-compliance.md) separates initial Managed use from Enterprise eligibility. P00-04 records the controls plan, responsible owners and gaps for the pilot. P12-01 requires a restricted SOC 2 Type II report reference, service and deployment coverage, observation period, exceptions and disposition, reviewer, review date and next review trigger. Check shared and dedicated deployments independently. A plan, a supplier's report alone or an unrelated scope cannot qualify the service.

At [P12-07](../roadmap/p12-enterprise.md#p12-07-accept-the-first-commercial-release) match the reviewed scope to the actual candidate and record a decision for each deployment. Hold affected Enterprise availability for missing, stale or insufficient coverage or unresolved blocking exceptions. Only an accepted successor in the owning repository can change the requirement. Keep private reports out of Git.

## Required evidence

- Reviewer, decision date, scope, source title and primary reference, effective dates, next review trigger and excluded uses.
- Contracted entity, operational account, allowed regions, service purpose, customer data categories, retention, training terms, deletion path and relevant sub-processors.
- Documented capability and independently observed test result with matching service version. Separate documented, tested and approved states. Missing, expired or conflicting authority leaves the affected operation unavailable.
- An alternative or withdrawal procedure, expected customer impact and evidence that rights already earned remain attributable.

| Integration | Specific questions |
| --- | --- |
| Managed model deployment | Is metered commercial use under the Relavium account permitted for this model, audience and route? Are tools, streaming, media, cache behavior, quotas, units and usage export observable? Can uncertain attempts be reconciled? |
| Merchant | Are recurring USD charges, prepaid and non-expiring balances, automatic top-ups, grants, partial refunds, disputes and merchant responsibilities all covered? Which party retries? Is Link available for the approved combination? |
| Identity | What authenticates the intended recipient? How are revoked identities and account recovery handled? |
| [HodeConnect](hodeconnect.md) | Which application, environment, sender, content revision and purpose are qualified? Verify data custody through underlying processors, idempotency, delivery gaps, bounce and complaint holds, campaign consent, inbound support handling and independent escalation. |
| FX source | What is the quote timestamp and direction? When unavailable or stale, keep the authoritative USD price visible. |
| [UptimeFinch](uptimefinch.md) | Can independent observers and publishers operate through a simultaneous hosting and Portal identity failure? Check DNS, consent, outside delivery, tenant boundaries, fallback access and revision evidence. |
| Hosting and backups | Can custody, recovery location, administration and alert delivery be verified during loss of the main site? |

A model listing, SDK feature, vendor marketing page or country list cannot establish contractual approval. Recheck before rollout and on terms, routing, rate or evidence changes. Suspend affected paths on withdrawal while keeping unrelated paths available.
