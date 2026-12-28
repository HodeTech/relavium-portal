# Reconcile usage, purchases and credits

**Product Phase 2 · Build Phase 5 · 2026-12-23 · Design baseline and isolated comparison**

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

## Private gateway comparison

1. Run the [comparison](../../apps/api/src/ledger/reconcile.ts) in the isolated [ledger rehearsal](development-environment.md#reproduce-locally) for one authorized scope. Use one closed UTC dispatch day starting at midnight. Record the export ID, operation and attempt per usage line, receipts, deployment, region, rate revision, quantities, provider micro-USD and invoice precision. Duplicate evidence identities or a mismatched owner stop the comparison.
2. Set `asOf` at or after the next midnight and no later than writer time. Read journal entries strictly before that cutoff. Attribute costs by the original send in the selected day, excluding the next midnight. Include unresolved exposure from earlier days. Sum distinct invoice references for each deployment, region and revision. Require one precision per group. A zero total needs no invoice. Compare exact amounts or round the group total once to the nearest cent, with ties up, for the synthetic cent invoice. Report rounding separately.
3. Retain the returned sequence, references, discrepancies, per-attempt pending maximums in provider micro-USD, correction command references and restored customer tenths of a micro-USD. For pending attempts check status on the original identity. Investigate missing, unexpected or conflicting lines and invoice differences with the billing reviewer. Keep aggregate-only costs unattributed. The comparison cannot issue a posting. Preserve the initial result and repeat with a later cutoff and fresh export after verified evidence or a separately authorized correction.
4. Recheck the [late receipt and rounding examples](../roadmap/p05-evidence.md#delivery-and-accounting). A connected schedule, authenticated supplier exports, escalation delivery and production retention require separate qualification.

## Close the period

Compare processor principal, fees, refunds, chargebacks, transfers and payouts separately from service revenue. Verify included, grant and purchased sources by owner. Reconcile outstanding reservations to identifiable attempts and provider cost to internal reports. Recheck dashboard and invoice history. Run the comparison twice. The second pass produces no new economic effect.

Attach totals, unexplained amounts, affected operations, age, reviewer and disposition. Keep unsafe writes paused until resolved. Use [incident response](incident-response.md) for material or recurring differences.

## Private lifecycle comparison

Use [the comparison](../../apps/api/src/checkout/period.ts) and its [controlled period](../../tests/returns.ts) for a single personal payer. Read through `comparePeriod` with the same scope, USD, inclusive `start` and exclusive `asOf` in epoch milliseconds. Supply independently observed bank cents, one processor line per payment, original documents for sales, lot balances in tenths of a micro-USD and settled attempts with provider micro-USD and customer tenths. Retain the reporting interval, settings revision and journal sequence. Use the separate [gateway comparison](#private-gateway-comparison) for rate, route, invoice and rounding evidence.

- Assign a collection to the first observed order closure, a return to the first settings revision recording verified posting, and usage to its first settlement entry. Retain the actual capture, dispatch and posting dates for documents and bank timing differences. An earlier unresolved period keeps its exception. Include late evidence exactly once in the period where it became known. A return may be the only cash movement in a later interval. Compare original principal, gross, transferred credit, fees, return and chargeback separately. Deduct fees, returns and chargebacks from gross to match the bank. Do not deduct the credit twice.
- Replay the settings and journal at cutoff. A later payment cannot erase an open order at that cutoff. Reconstruct external disputes and evidenced dismissals strictly before the cutoff. A later signal opens a current exception without rewriting the old snapshot. Contradictory settlement evidence remains a separate quarantine. A refund-authorized reviewer needs independent matching proof of no financial effect to dismiss a single uncontested external signal. Never clear a competing remedy or an unmatched legacy refund based on elapsed time. Materialize the returned exception list in the private review record. An invalid or duplicate input, missing evidence or `canClose=false` blocks closing the period. Repeating a comparison changes no entitlement or payment.
- Billing owns collection, grant, lot, return, document and bank differences. Gateway owns unsettled attempts and supplier cost evidence. Resolve the original reference first. Retain competing issuer claims and require separate authority for a correction, an independent credit or a return. Document reviewer, supporting evidence and original and compensating references. Recheck the original snapshot and record later resolutions in their own interval. Escalate unmatched remedies or missing legacy evidence to the operating owner. Do not rewrite earlier history to close a period.

## Private campaign comparison

1. Freeze edits and new reservations. Retain revisions, the original quote and payment reference, both holds, journal lots, consent, captures and expense references under the [recovery procedure](recovery.md#operations-and-mail-recovery). Reconcile at one cutoff. Compare post-lock authorization and settings time to the reservation.
2. Group by payer and order. Confirm that held plus paid units and cents fit both global caps and each account's allowance. Include independently issued credits by operation. Expect one grant lot at most per redemption. After a lost response, look up the original decision before issuing any replacement.
3. Reconcile a claimed payment by its original reference. Preserve both holds through timeouts and unposted captures after a claim. An expired unclaimed order can release its holds only after `cancelUnsent` confirms non-dispatch under the payer lock. Release only on confirmed failure, cancellation or proven non-dispatch. Escalate a contradictory late success. Never borrow a replacement slot, silently remove a code or retry the charge.
4. Recompute the [joint report](../reference/commerce.md#private-contribution-report) from actual principal, posted refunds, pinned fees and attributable settled cost. Keep budget consumption outside that cost calculation. Trace expenses by distinct reference. Keep future and unresolved renewals out of the resolved denominator. Compare with the [private examples](../roadmap/p09-evidence.md#contribution-and-renewals).
