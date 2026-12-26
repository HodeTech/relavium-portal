# P04 — Money, usage and entitlements

**Product Phase 2 · Build Phase 5 · Individual pilot · 2026-12-19**

[Roadmap](README.md) · [Status and evidence](tracking.md#p04) · [Verification](verification.md) · [Merged isolated delivery](p04-evidence.md#pr-4-merge-verification) · [Journal and limits](../reference/usage-ledger.md)

Build the usage and financial records before enabling real spending. Use artificial event histories for this phase. Treat a payment, a grant, a usage reservation and final consumption as different events.

**Product decisions** [7–15 and 23](../analysis/private/product-decisions.md#715-and-23-individual-plans-and-usage-windows), [18–22](../analysis/private/product-decisions.md#1822-extra-usage-and-top-ups), [25](../analysis/private/product-decisions.md#25-value-transferred-at-an-immediate-upgrade), [28–31](../analysis/private/product-decisions.md#2831-refunds), [32](../analysis/private/product-decisions.md#32-monthly-subscription-advantage), [33](../analysis/private/product-decisions.md#33-provider-budget-and-extra-usage-pricing), [34](../analysis/private/product-decisions.md#34-free-managed-allowance), [38](../analysis/private/product-decisions.md#38-spending-limit-for-paid-fallback), [80](../analysis/private/product-decisions.md#80-pilot-inference-budget), [82](../analysis/private/product-decisions.md#82-monthly-free-budget-target), [95](../analysis/private/product-decisions.md#95-prepaid-balance-adjustments), [96](../analysis/private/product-decisions.md#96-goodwill-credit-validity), [97](../analysis/private/product-decisions.md#97-using-goodwill-credits), [98](../analysis/private/product-decisions.md#98-goodwill-credit-spending-order), [102](../analysis/private/product-decisions.md#102-individual-usage-warnings), [105](../analysis/private/product-decisions.md#105-daily-spending-limit-for-extra-usage), [134](../analysis/private/product-decisions.md#134-promotional-usage-credit-validity), [135](../analysis/private/product-decisions.md#135-spending-promotional-and-goodwill-credits), [136](../analysis/private/product-decisions.md#136-usage-rates-for-promotional-and-goodwill-credits).

**For this phase** [Funding rules](../reference/money-and-entitlements.md) · [Data ownership](../reference/data-ownership.md) · [Migration checks](../standards/database-and-migrations.md)

## Work and acceptance

### P04-01 Version the price basis

**Depends on** [P01-04](p01-foundation.md#p01-04-establish-tenant-and-financial-boundaries).

**Scope.** Start with versioned synthetic rates and approved examples under [P00-08](entry-review.md#isolated-development). Preserve F14 and F17. Keep undecided cases explicit and unusable as defaults. Require [P00-06](p00-entry-conditions.md#p00-06-settle-financial-edge-cases) before binding prices or accepting financial behavior. Recalculate with the signed examples and compare each result before relying on it.

Represent internal provider cost, published reference rates, allowable plan usage and customer deductions separately. Include cache reads and writes, reasoning, context bands, tools, media and region. Use high precision and round only at approved boundaries. Snapshot price identity for every attempt.

**Acceptance.** Replay the same input under two tariff versions, a long-context threshold and a cached call. Old charges remain unchanged. Missing or ambiguous rates prevent new paid admission. A response cannot set its own price.

### P04-02 Create auditable funding records

**Depends on** [P04-01](p04-usage-ledger.md#p04-01-version-the-price-basis).

Keep separate sources for included capacity, purchased lots, promotional grants and goodwill grants. Record currency, owner, origin, issue time, expiry where applicable, refund and correction references. Model immutable changes and unique external payment IDs.

**Acceptance.** Replay a purchase, adjustment and refund. Each has one effect. Purchased funds and restored purchase corrections never expire. A free grant cannot become a cash refund or change the eligibility of a purchase.

### P04-03 Evaluate applicable windows

**Depends on** [P04-01](p04-usage-ledger.md#p04-01-version-the-price-basis), [P02-01](p02-accounts.md#p02-01-create-and-recover-an-account).

Use the approved six-plan table for included provider cost. Apply [F17](../reference/money-and-entitlements.md#five-hour-boundary) at the first included dispatch. Identify the term, funding and send instant across devices. Do not start an interval for a reservation or independently funded request. Apply the [K1 calendar](../reference/money-and-entitlements.md#individual-calendar) across verified activation, normal renewal and annual terms. Handle each tier's absent windows explicitly.

**Acceptance.** For Plus verify $10, $3.50 and $0.875. For Free verify $0.50, $0.125 and $0.01875. A single call debits monthly usage once. Use a controlled clock. Compare an unopened interval after paid or grant usage with an included start, pre-send cancellation, post-send failure and completion across expiry. Check exact boundaries, skipped days, leap months, simultaneous devices, Ultra without a short window and Max with monthly only.

### P04-04 Select eligible funding in order

**Depends on** [P04-02](p04-usage-ledger.md#p04-02-create-auditable-funding-records), [P04-03](p04-usage-ledger.md#p04-03-evaluate-applicable-windows).

Apply [K3](../reference/money-and-entitlements.md#individual-admission) on positive included shortfalls. After exhaustion order eligible promotional and goodwill grants by expiry, then issue. Use durable posting order for otherwise equal grants or purchases. Spend purchased lots oldest first only with consent. Apply 2.40 times provider cost to all three balance types. Apply the optional daily USD limit only to purchased spending.

**Acceptance.** Verify $12 covers $5 of provider cost in each balance. Insufficient eligible funds stop before dispatch. An expired grant cannot fund new work. A top-up resets no spending window. Return to included use automatically when all required windows allow it.

### P04-05 Reserve and settle once

**Depends on** [P04-04](p04-usage-ledger.md#p04-04-select-eligible-funding-in-order), [P01-06](p01-foundation.md#p01-06-establish-observability-and-safeguards).

Correlate Redis reservations and durable PostgreSQL request records by one logical identity. Enforce all applicable limits against concurrent reservations. Bound the maximum payable output before dispatch. Capture actual usage once, release the remainder and keep ambiguous outcomes reviewable.

**Acceptance.** Race two gateways, duplicate submits, expired reservations, cancellation, restart and Redis loss. Never replay an attempt, replace an uncertain submission, debit twice, allow a negative balance or permit unbounded usage. Test a distinct [authorized replacement](../reference/inference.md) after proof of non-execution with a fresh reservation. Rebuild only from verified records. Wait when a safe balance cannot be established.

### P04-06 Expose account limits and warnings

**Depends on** [P04-05](p04-usage-ledger.md#p04-05-reserve-and-settle-once).

Provide the authenticated read and write actions for Extra Usage, Free paid fallback and their spending limits. Keep the versioned examples for prior readers. Use [P06-06](p06-evidence.md#consent-and-documents) for private checkout controls. Expose the F17 window state, used percentage and known reset instant independently of onboarding status. Return server-derived spend permissions, eligible actions, percentages and next resets for applicable windows. Supply versioned 80% and 100% notification examples and API results for Portal and CLI. Explain which balance would be used next. Separate the platform safety budget from customer limits.

**Acceptance.** Exercise [consent and cap changes](../reference/service-contracts.md#spending-permissions) with outstanding holds, stale writes and two devices. Lower, disable and re-enable each applicable cap without resetting spent amounts. Contract tests show identical decisions for fresh and resumed sessions. R5-11 and P08-01 test rendering. Verification scenario 3 compares both. At exhaustion, allow eligible funded use or stop and show a recovery path. A notification never enables paid spending. No implicit daily product cap is added to Ultra or Max.

### P04-07 Track Free costs and exceptions

**Depends on** [P04-05](p04-usage-ledger.md#p04-05-reserve-and-settle-once), [P02-05](p02-accounts.md#p02-05-separate-staff-privileges).

Separate included Free cost from subscriptions, purchased Extra Usage, campaign credits and goodwill. Compare actual spending with the $500 monthly alert target. Show projections and notify administrators as costs approach and exceed it.

**Acceptance.** Simulate 2,500 accounts at $0.20 and at $0.50. Both new registration and existing Free access continue when total spend reaches $1,250. Abuse controls act on independent evidence.

### P04-08 Contain abnormal daily spending

**Depends on** [P04-05](p04-usage-ledger.md#p04-05-reserve-and-settle-once), [P02-05](p02-accounts.md#p02-05-separate-staff-privileges).

Apply [K6](../reference/money-and-entitlements.md#daily-protection) after R5-00 review. Track account exposure including outstanding work separately from each affected series. Verify warning, containment, escalation, customer explanation and authorized restoration against the [policy checks](verification.md#individual-pilot-policy-checks). Preserve receipts and distinguish this control from individual permissions and Free budget alerts.

**Acceptance.** Compare a legitimate burst on Max with a repeated runaway operation. Test the reviewed intervention, an unaffected second account, day rollover, cache loss and a false positive. No implicit tier cap, automatic paid fallback, bypass on restart or suspension of BYOK. An unreviewed threshold cannot reach production.

## Phase exit

The ledger can explain every charge against the historical plan, tariff, approved consent, funding source and reservation. The same request cannot be billed twice.
