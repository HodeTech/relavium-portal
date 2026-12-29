# Portal decision records

**Product Phase 2 · Build Phase 5 · 2026-12-19 · Design baseline**

Portal ADRs use a repository-local sequence. [Product ADRs](../../../Relavium/docs/decisions/README.md) govern shared Relavium constraints. Portal decisions cannot amend them. Accepted entries below record product boundaries already chosen in the linked decisions. ADR-0007 authorizes isolated work only. Technology adoption and supplier approvals require their own evidence.

| Record | Subject | Status |
| --- | --- | --- |
| Portal ADR-0001 | [Separate Managed services from execution](0001-service-boundaries.md) | Accepted |
| Portal ADR-0002 | [Review one official inventory](0002-official-provider.md) | Accepted |
| Portal ADR-0003 | [Separate selection, spending and payment consent](0003-spend-authority.md) | Accepted |
| Portal ADR-0004 | [Recover financial state from durable records](0004-durable-usage.md) | Proposed |
| Portal ADR-0005 | [Deploy account and streaming services independently](0005-release-isolation.md) | Proposed |
| Portal ADR-0006 | [Use UptimeFinch for independent public status](0006-uptimefinch.md) | Accepted · product and ownership only |
| Portal ADR-0007 | [Start isolated individual pilot development](0007-isolated-development.md) | Accepted · isolated development only |
| Portal ADR-0008 | [Private builds and local test services](0008-isolated-toolchain.md) | Accepted · P01 isolation only |
| Portal ADR-0009 | [Isolated storage and recovery](0009-private-recovery.md) | Accepted · local rehearsal only |
| Portal ADR-0010 | [Place the production pilot on Hetzner](0010-pilot-production.md) | Accepted · Option B architecture only · no allocation |
| Portal ADR-0011 | [Approve a specific Master revision for the Helsinki test](0011-portal-test-delivery.md) | Accepted · Portal test only |
| Portal ADR-0012 | [Private account and device authority](0012-isolated-accounts.md) | Accepted · isolated P02 only · [amended 2026-12-22](0012-isolated-accounts.md#amendment-for-the-pr-2-review) |
| Portal ADR-0013 | [Use HodeConnect for product email](0013-hodemail.md) | Accepted · service choice and ownership · amended 2026-12-27 for isolated REST v2 and [M4f scopes](0013-hodemail.md#m4f-scope-amendment) with the [pinned test revision](../roadmap/hodeconnect-delivery.md#m4f-delivery-matrix) |
| Portal ADR-0014 | [Rehearse the official model release offline](0014-isolated-catalog.md) | Accepted · isolated P03 only |
| Portal ADR-0015 | [Rehearse spending against a single personal journal](0015-isolated-ledger.md) | Accepted · isolated P04 only, amended by [ADR-0016](0016-individual-pilot-policy.md) and [ADR-0017](0017-isolated-gateway.md) |
| Portal ADR-0016 | [Apply the individual pilot decisions at admission and settlement](0016-individual-pilot-policy.md) | Accepted · Portal product policy only · commercial and shared checks pending |
| Portal ADR-0017 | [Rehearse dispatch against the personal journal](0017-isolated-gateway.md) | Accepted · isolated P05 only |
| Portal ADR-0018 | [Settle private checkout in the personal journal transaction](0018-isolated-checkout.md) | Accepted · isolated P06 only |
| Portal ADR-0019 | [Start with Dodo Payments and retain the original merchant](0019-merchant-boundary.md) | Accepted · direction and isolated P06 only |
| Portal ADR-0020 | [Preserve paid value across the private subscription lifecycle](0020-isolated-lifecycle.md) | Accepted · isolated P07 only |
| Portal ADR-0021 | [Read personal history and operate the isolated pilot](0021-isolated-operations.md) | Accepted · isolated P08 only |
| Portal ADR-0022 | [Keep campaign promises with the private purchase](0022-isolated-campaigns.md) | Accepted · isolated P09 only |
| Portal ADR-0023 | [Separate a financial receipt from a retry](0023-private-decision-recovery.md) | Accepted · isolated P07 and P08 only |
| Portal ADR-0024 | [Bind private checkout to approved plan terms](0024-private-plan-catalog.md) | Accepted · isolated P06 and P08 only |

## Approved product amendments

On 2026-12-19 the owner approved Option B for both [F14 · voluntary refund withdrawal](../analysis/private/product-decisions.md#refund-withdrawal-and-plan-changes) and [F17 · first included dispatch](../analysis/private/product-decisions.md#five-hour-window-start). Verify their [acceptance cases](../roadmap/verification.md#approved-product-amendments) at the relevant milestones. The remaining P00-06 items and development authorization are separate.

On 2026-12-23 the owner accepted [K1–K6](../analysis/private/product-decisions.md#individual-pilot-decisions-k1-to-k6). See [Portal ADR-0016](0016-individual-pilot-policy.md) for scope and [policy checks](../roadmap/verification.md#individual-pilot-policy-checks) for the required evidence.

On 2026-12-25 the product owner directed Portal to start with Dodo Payments and keep the merchant replaceable. [ADR-0019](0019-merchant-boundary.md) records that instruction for isolated checkout. It replaces the earlier parallel shortlist as the order of evaluation. K5 purchase and refund rules remain in force. The [merchant agreement](../roadmap/p00-entry-conditions.md#p00-02-secure-one-payment-agreement) and [real integration decision](../roadmap/entry-review.md#real-integration) remain open.

## Decisions still needed

| Owner | Resolve | Evidence |
| --- | --- | --- |
| P00 and R5-00 | Seller, signed merchant approval, route rights, data classes, shared routing amendments, daily risk limits and evidence for K6 | [Entry review](../roadmap/p00-entry-conditions.md) and [proposed product amendment](../../../Relavium/docs/decisions/0251-align-managed-clients-and-account-ownership.md) |
| P00-06 | Confirm K1–K5 against seller terms, taxes, rate precision, processor conversion, custom purchase bounds and timely claims | Signed [checkout examples](../roadmap/verification.md#checkout-financial-checks) and [the upgrade cases](../analysis/private/product-decisions.md#25-value-transferred-at-an-immediate-upgrade) |
| P01 | Deployment runtime, durable storage, identity, real environment isolation, retention and supported client versions beyond the private pins | [Technology evaluation](../tech-stack.md) and consumer examples |
| P03 and P10 | Delivery protocol, safe refresh timing, actual Free models, recommended offers, access and recovery targets | Joint revisions, measurement and rollout record |
| P01 and P10 with UptimeFinch | Readiness criteria, signal contract, public labels, coverage, thresholds, outage fallback and cost allocation | [Integration checks](../roadmap/verification.md#uptimefinch-acceptance) |
| P08 and P09 | Grandfathering, price notification dates and commercial confirmation of the [private first-renewal denominator](0022-isolated-campaigns.md) | Reviewed policy and before/after customer examples |
| P11–P13 | Seat changes below minimum, contract specifics, SLA credit basis and optional integrations | Commercial decisions in the appropriate later scope |

Use [the ADR template](../templates/decision.md). Pick the next unused number from the current tree. Record a scoped amendment, replacement or rejection with the decision maker and date. Keep earlier outcomes traceable.
