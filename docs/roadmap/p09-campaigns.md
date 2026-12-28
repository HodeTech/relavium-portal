# P09 — Promotions and contribution reporting

**Product Phase 2 · Build Phase 5 · Individual pilot · 2026-12-19**

[Roadmap](README.md) · [Status and evidence](tracking.md#p09) · [Scenarios 36–48](verification.md#campaigns-and-credit) · [Isolated input review](p08-evidence.md#p09-input-review)

Both monthly acquisition discounts and promotional usage credits are pilot features. Their cost, grant lifetime and eligibility must stay independent from ordinary purchases.

**Product decisions** [93](../analysis/private/product-decisions.md#93-internal-admin-roles), [124](../analysis/private/product-decisions.md#124-pilot-promotions), [125](../analysis/private/product-decisions.md#125-campaign-limits), [126](../analysis/private/product-decisions.md#126-combining-promotions), [127](../analysis/private/product-decisions.md#127-redemptions-per-account), [128](../analysis/private/product-decisions.md#128-campaign-audience), [129](../analysis/private/product-decisions.md#129-shared-and-personal-promotion-codes), [130](../analysis/private/product-decisions.md#130-campaign-visibility-and-distribution), [131](../analysis/private/product-decisions.md#131-campaign-performance-reports), [132](../analysis/private/product-decisions.md#132-external-campaign-expenses), [133](../analysis/private/product-decisions.md#133-reviewing-campaign-costs-before-launch), [134](../analysis/private/product-decisions.md#134-promotional-usage-credit-validity), [135](../analysis/private/product-decisions.md#135-spending-promotional-and-goodwill-credits), [136](../analysis/private/product-decisions.md#136-usage-rates-for-promotional-and-goodwill-credits).

**For this phase** [Campaign transactions](../reference/commerce.md#campaign-transactions) · [Concurrent effects](../standards/database-and-migrations.md) · [Payment reconciliation](../runbooks/reconciliation.md)

**[Isolated development](entry-review.md#isolated-development).** Use synthetic cohorts and disposable grants. Verify limits and expiry without publishing a public promotion, contacting a recipient or issuing any real spendable credit.

**Isolated delivery complete · 2026-12-28.** [PR 10](p09-evidence.md#pr-10-merge-verification) merged all five paths under [ADR-0022](../decisions/0022-isolated-campaigns.md) into Master at `b11b561`. See [scenario evidence](p09-evidence.md) and the [remaining checks](tracking.md#p09). The desk's publication action affects synthetic cohorts only. Customer codes and credits remain outside the public preview. No connected marketing distribution, issuer qualification or commercial reporting policy is approved.

## Work and acceptance

### P09-01 Define campaign terms

**Depends on** [P02-05](p02-accounts.md#p02-05-separate-staff-privileges), [P06-04](p06-checkout.md#p06-04-activate-individual-subscriptions), [P04-02](p04-usage-ledger.md#p04-02-create-auditable-funding-records).

Create and review a first-payment discount for new monthly subscriptions or a distinct usage grant. Set redemption count, USD budget, one, custom or unlimited uses per account, target dates and combination policy. Keep grant validity configurable per campaign with a 30-day default.

**Acceptance.** Annual pricing, normal renewal, Free windows and existing grants survive an edit. A discount affects only the eligible first payment. Finishing a campaign cannot prematurely expire an issued grant.

### P09-02 Target and distribute codes

**Depends on** [P09-01](p09-campaigns.md#p09-01-define-campaign-terms).

Support registration or subscription history, current plan, named accounts and all eligible accounts. Allow shared and assigned codes. Require [HodeConnect campaign support](../reference/hodeconnect.md#coverage-and-producer-requests) and recheck consent at handoff for promotional email. Expose portal-only, portal plus opted-in email, and unlisted distribution. Enforce audience and personal ownership again at redemption.

**Acceptance.** Distinguish a returning subscriber from a never-paid user. A leaked or unlisted code never overrides eligibility. Test one, a configured maximum and unrestricted per-account use.

### P09-03 Redeem atomically

**Depends on** [P09-02](p09-campaigns.md#p09-02-target-and-distribute-codes), [P06-03](p06-checkout.md#p06-03-process-payment-outcomes-once).

Reserve budget and count together. Charge actual discount or grant face value. Permit one discount and one grant only if both campaigns allow combination. Reject same-type stacking. Keep both reservations while payment can still succeed. Release once on authoritative cancellation or failure. Local timeout alone cannot free the last slot. Reconcile unexpected late payment before benefit, replacement charge or reversal.

**Acceptance.** Race the final slots and the last dollar across two checkouts. Delay success for the first buyer while a second requests the last benefit. Repeat after final cancellation and contradictory late success. No partial benefit, excess spend, silent full-price substitution or duplicate grant. Full-price purchase and registration stay open when a campaign ends.

### P09-04 Apply credits at the correct rate

**Depends on** [P09-03](p09-campaigns.md#p09-03-redeem-atomically), [P07-06](p07-subscription-lifecycle.md#p07-06-correct-usage-and-issue-goodwill), [P04-05](p04-usage-ledger.md#p04-05-reserve-and-settle-once).

Issue one expiry clock per redemption. Spend eligible promotional and goodwill grants together in expiry order, then issue order. Keep grant types separately reportable even when they fund one call. Retain purchased FIFO order and consent.

**Acceptance.** Test a seven-day and default grant, a tie and a campaign closed after redemption. Each $12 of grant or purchased value funds the same eligible $5 workload. No expired balance is silently restored.

### P09-05 Warn and report contribution

**Depends on** [P09-04](p09-campaigns.md#p09-04-apply-credits-at-the-correct-rate), [P08-03](p08-operations.md#p08-03-build-operational-views).

Preview first-month contribution at full usage before publishing discounts. Require acknowledgement for negative contribution. Report redemptions, unique accounts, budget, first renewals, collections, refunds, fees and realized model costs. Allow manual external expense entries and show contribution before and after them.

**Acceptance.** Check a loss-making offer, an unresolved renewal, a combined redemption and a refund. Never deduct the discount, face value or shared transaction twice. External costs do not spend campaign budget. Record the agreed renewal denominator before publishing that metric.

## Phase exit

Each benefit is funded and traceable. A closed campaign stops further redemptions while previously issued valid credits remain usable. External advertising integrations remain deferred.
