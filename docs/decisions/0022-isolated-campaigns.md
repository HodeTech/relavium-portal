# Portal ADR-0022 — Keep campaign promises with the private purchase

**2026-12-28 · Accepted for isolated P09 only** · Codex, Portal engineering under the owner's delegated implementation authority and [ADR-0007](0007-isolated-development.md). [P09](../roadmap/p09-campaigns.md) uses the private rail, synthetic cohorts and disposable balances. No public offer, merchant terms, marketing delivery or binding price is approved.

## Context

A first monthly payment can carry two promises. A second customer can request the final dollar while the first payment is unresolved. A change to a campaign must preserve the original promise without changing a regular renewal, annual price or existing credit. [Checkout](0018-isolated-checkout.md) already serializes a payer and records uncertain outcomes. [The journal](0015-isolated-ledger.md) already orders promotional and goodwill grants.

## Decision

- Use versioned terms. An authorized staff member reviews the discount for every selected paid plan against its full monthly provider ceiling and a labeled synthetic fee. Require explicit acknowledgment of a negative estimate against those exact terms if any plan shows a loss. Keep expense authority distinct. Recheck staff revision and assignment. Use fixed USD cents for the example offers. Require a positive charge. Never publish an example outside the rehearsal.
- Separate code ownership from audience selection and listing. Recheck registration, subscription history, current plan or named membership under the payer lock. Keep unlisted codes shared. Require current eligibility and affirmative promotional consent at the local handoff. No existing [HodeConnect scope](../reference/hodeconnect.md) can release these messages.
- Preview reserves nothing. At confirmation lock selected campaigns in stable order, reread capacity and reserve count, per-account allowance and budget in the [order transaction](../reference/commerce.md#campaign-transactions). Bind the full promise to its revision. Closure prevents new reservations. Carry holds through unknown outcomes. Consume on verified posting, release on proven failure or cancellation and quarantine contradictions. Post a standalone usage grant without collecting payment. Start each grant's validity at issue. Preserve [K3](0016-individual-pilot-policy.md) and purchased spending consent.
- Carry discounted principal through [refunds and transfers](0020-isolated-lifecycle.md). Tax applies to the net price. Renewals use the regular price. Reject promotion requests on unsupported rails. Keep the prior quote reader rules for historical records and use matching private writers and readers before enabling new terms.
- Attribute a combined sale to both campaigns. For a combined view count each transaction and actual cost once. Pin the simulated payment fee at reservation and count it only for a paid order. Separate fees, refunds and expenses from budget. In this private report divide successful first renewals by due subscriptions with resolved first outcomes. Include a cancellation only at maturity. Show future and unresolved counts separately and a pending rate for an empty denominator. Six renewals, two mature cancellations, one future and one retry give 6/8 (75%). This adopts the [proposed denominator](../analysis/private/product-decisions.md#131-campaign-performance-reports) for the exercise. Confirm commercial reporting policy before public use.

## Amendment · 2026-12-28 · Isolated recovery and retention

Under the same private authority, include every outstanding campaign payer in [reconciliation](../runbooks/reconciliation.md), even outside the active registry. Only a demonstrably unsent expired request or a terminal failure frees a pending promise. Keep paid evidence for inactive accounts pending until reactivation. The custodian supplies scoped services and records any unresolved scope. This provides a recovery path when normal customer traffic stops.

For the [private renewal estimate](../reference/commerce.md#private-contribution-report), follow successor disputes and refund reviews through the first renewal. Exclude open decisions from resolved outcomes. Treat a posted successor refund as ended at maturity and keep acquisition revenue separate. Allow a three-day retry window for an absent first renewal. These conventions, the simulated fee and the abuse limits still require commercial qualification.

## Alternatives and recovery

A cache counter could free a promise on timeout. A separate grant queue would need durable cross-writer recovery before showing the benefit. A list-price transfer would credit money never collected. The shared PostgreSQL transaction adds contention on a popular campaign. Keep lock waits bounded, external work outside the transaction and test overlapping last-slot purchases. Rehearse capacity again before connected use.

Stop new reservations first. Retain matching readers for all pending orders and issued credits. Compare terms, decisions, holds, expenses, consent, order evidence and journal lots on restore. Reconcile uncertain payments by original reference. Never roll back by dropping historical promises, rerouting a payment or reissuing a grant. A pre-expansion build can resume only on a verified pre-write copy. After new writes, recover forward.
