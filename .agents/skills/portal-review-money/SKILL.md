---
name: portal-review-money
description: Trace Portal billing, metering, refunds, plan transfers, campaign limits or organization exposure through financial examples and concurrent outcomes.
---

# Portal review money

1. Select the owner, currency, term, effective rate and source records. Check the [funding contract](../../../docs/reference/money-and-entitlements.md) and [commerce transitions](../../../docs/reference/commerce.md). Separate provider costs, customer deductions, fees and estimated display FX.
2. Compute an independent expected result using exact amounts. For a plan transfer account for each full unused month and the lesser current fraction once. Include an earlier transfer or discounted payment. Record all inputs.
3. Interleave a conflicting request between preview, reservation, callback and settlement. Test duplicate deliveries with different external event IDs, delayed success, denial, cancellation and reversal. Include a second payer with the same external label. Verify that a subscription payment cannot create a prepaid lot even when the amounts match. Race identical corrections as well as conflicting ones. Every identical retry must recover the same result even under competing uniqueness constraints.
4. For [journal changes](../../../docs/reference/usage-ledger.md#held-and-uncertain-work), write receipts with the prior schema and replay their original bytes after expansion. Test loss of the cache acknowledgement before a database rollback. Compare the projected funding source with the smallest actual split across credit and purchased funds. Reconcile every source and check historical reports using [reconciliation](../../../docs/runbooks/reconciliation.md). For a $20 lot and $8 pending exposure compare confirmed release, consumption and ongoing uncertainty.
5. For [F14](../../../docs/reference/commerce.md#f14-acceptance-examples), race customer withdrawal with approval and denial. Verify one final outcome and no new eligibility period. Recalculate restored duration, counters and unused months with the original service denominator. Compare one payout and full purchase against one transfer and reduced purchase. Require separate payment consent. A failed upgrade keeps the restored term. Include revoked recharge and a delayed receipt.
6. Exercise each [spending control](../../../docs/reference/service-contracts.md#spending-permissions) separately. Test stale changes, reset boundaries and revocation with an open hold. For [F17](../../../docs/reference/money-and-entitlements.md#five-hour-boundary), compare the included send instant with the first actual deduction. Check the restored paid clock after separate Free or purchased use.
7. For Enterprise reconcile [prepayment](../../../docs/reference/money-and-entitlements.md#enterprise-prepayment) and approved credit separately. Race the last funded unit. Check the workbook with 0, 1, 2, 3 and 50 Managed members and the 300 to 301 boundary. Keep historical Team constraints out of the current offer.

Report discrepancies with concrete amounts, a minimal timeline and the missing check. Do not initiate an actual charge or refund as part of review.
