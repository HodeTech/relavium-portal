# Portal ADR-0016 — Apply the individual pilot decisions at admission and settlement

**2026-12-23 · Accepted for Portal product policy** · Author Codex · Decision owner and approver, project owner. The owner accepted the recommendations in the 2026-12-22 decision report, recorded in [K1–K6](../analysis/private/product-decisions.md#individual-pilot-decisions-k1-to-k6). This record makes the engineering consequences available in a clean checkout.

## Context

[ADR-0015](0015-isolated-ledger.md) chose a fixed test precision, a supplied Free anchor, refusal of exact funding ties and an explicit account incident for isolated replay. Those choices describe the original evidence. They cannot determine real tariffs, change existing receipts or authorize automatic containment. The owner has now settled the individual pilot direction. Team and Enterprise terms are separate.

## Decision

| Choice | Portal boundary | Alternative considered |
| --- | --- | --- |
| K1 · Time | Derive [Free periods](../reference/money-and-entitlements.md#individual-calendar) from verified activation. Preserve the original UTC day and keep the first included send independent. | Calendar months can refresh a new account twice in quick succession. First use makes the reset uncertain before dispatch. |
| K2 · Money | Preserve [exact quantities and units](../reference/money-and-entitlements.md#dimensions) through admission and settlement. Round the final cash movement once. | Per-call cent rounding loses small charges. A fixed scale needs lossless tariff and client examples before adoption. |
| K3 · Funding | [Keep included use separate](../reference/money-and-entitlements.md#individual-admission) on a shortfall. Use stable posting order for otherwise identical lots. | Splitting a call could consume the last allowance but complicates permission, recovery and refund attribution. |
| K4 · Changes | [Preserve paid value](../reference/commerce.md#combined-plan-changes) once. A downgrade or annual-to-monthly choice waits for term end. | An immediate switch can leave credit above the new price. Automatic conversion or forfeiture would change the customer's rights. |
| K5 · Purchases and refunds | Submit the [initial custom range and filing rules](../reference/commerce.md#purchases-and-timely-filing) for written verification. Preserve timely claims separately from amount confirmation. | Larger purchases increase exposure per dispute. Waiting to record a claim could lose a customer's deadline. |
| K6 · Containment | Check daily account exposure before send. Require [separate evidence for the affected series](../reference/money-and-entitlements.md#daily-protection) and a reviewed route back to service. | A fixed plan cutoff can interrupt legitimate bursts. Alerts alone cannot bound a runaway job. |

## Isolated implementation scope

**2026-12-23 · Portal technical application under [ADR-0007](0007-isolated-development.md).** Preserve the original journal envelope and tag new decisions with `individual-1`. A strict older reader must stop on this addition. Use verified membership history for new personal openings and preserve existing clocks. Keep the tested posting units and refuse a rate if even a partial outcome cannot be represented. A change of posting scale would require new pricing, projection and reporting readers. Keep K6 comparisons observational, without a production trigger or automatic account action. Checkout and merchant decisions remain with P06 and P07.

## Consequences

**Compatibility.** Keep [spending permissions](0003-spend-authority.md), F14 and F17 unchanged. Preserve the original account, tariff, term, clock, lot order and decision revision on replay. If a reader cannot represent an amount exactly or cannot prove an ordering, stop the affected new operation. Never infer new terms for historical receipts. Retain status lookup, revocation and correction against original evidence.

**Cost and recovery.** Exact conversion, historical ordering and scoped incident evidence add storage and review work. Retain only necessary references, times, units and reasons. Keep model content and private rates out of customer and operational messages. On a mismatch stop affected admissions, preserve holds and open cases, and restore a compatible reviewed policy before resuming. Reconcile outstanding attempts without dispatching them again.

**Remaining decisions.** [P00-06](../roadmap/p00-entry-conditions.md#p00-06-settle-financial-edge-cases) needs seller and merchant evidence and [worked checks](../roadmap/verification.md#individual-pilot-policy-checks). [R5-00](../roadmap/p00-reconciliation.md#owner-direction-for-r5-00) owns shared amendments and operational limits. [Relavium product ADR-0014](../../../Relavium/docs/decisions/0014-managed-metering-quota-and-billing.md) remains binding and Product ADR-0251 remains proposed. No vendor, live threshold, integration, payment or release is authorized here.
