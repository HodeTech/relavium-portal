# Reconcile usage, purchases and credits

**Product Phase 2 · Build Phase 5 · 2026-12-19 · Design baseline**

Use after an interrupted operation, late event, restoration or scheduled comparison. A billing reviewer and operating owner should have read access to the authorized evidence. Preserve original records and restrict any correction to a separately granted action.

## Establish the comparison

Choose one merchant environment, owner, period, currency and rate revision. Record the comparison cut-off, late-event window, opening balances and outstanding holds. Preserve business identities alongside external event identities. Compare totals first, then attributable rows without copying customer content.

| Observation | Check | Safe disposition |
| --- | --- | --- |
| Provider accepted, stream ended early | Attempt status, attributable usage, prior settlement | Keep provisional exposure and retrieve status. No automatic replacement. |
| Aggregate invoice mismatch | Region, rate date, metadata, cache units, taxes and rounding | Record provider variance. Do not allocate an unproven difference to a customer. |
| Payment without activation | Merchant confirmation, order state, previous economic effects | Check refund and competing order state first. Apply only a verified, non-conflicting missing effect once under authority. Do not collect again. |
| Subscription payment during [refund review](../reference/commerce.md#subscription-refund-review) | Billing owner, confirmed snapshot, suspended orders, merchant state and intervening revocations | Isolate a conflicting receipt. Trace a reversal or approved resolution. Compare the winning case revision with any concurrent withdrawal or staff decision. Verify exactly one payout obligation or restoration before a separate new order. A safely isolated pending payout can settle later. |
| Enterprise balance discrepancy · commercial release | [Funding equation](../reference/money-and-entitlements.md#enterprise-prepayment), scoped statement, open holds and original payment mode | Isolate the discrepancy. Preserve disputed exposure and correct only the verified source. Never silently extend credit. |
| Restored subscription after withdrawal or denial | Original paid duration, unused months, included counters and clocks, Free activity, merchant history and permission changes | Check [F14 calculations](../reference/commerce.md#f14-acceptance-examples). Preserve the original filing deadline. Verify a separate order consent and no automatic collection of paused charges. |
| Refund with open reservation | Lot allocations, request time, original method, attempts | Hold disputed lot, retain the claim and resolve the original attempt first. |
| Campaign payment after timeout | Order, merchant finality, account and both campaign reservations | Honor valid reserved benefits once. Quarantine contradictory final events. |
| Credit imbalance | Original grant, source, expiry, use and linked corrections | Restore only the evidenced amount to its eligible source. |

## Close the period

Compare processor principal, fees, refunds, chargebacks, transfers and payouts separately from service revenue. Verify included, grant and purchased sources by owner. Reconcile outstanding reservations to identifiable attempts and provider cost to internal reports. Recheck dashboard and invoice history. Run the comparison twice. The second pass produces no new economic effect.

Attach totals, unexplained amounts, affected operations, age, reviewer and disposition. Keep unsafe writes paused until resolved. Use [incident response](incident-response.md) for material or recurring differences.
