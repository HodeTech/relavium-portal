# P06 — Checkout, payment events and purchases

**Product Phase 2 · Build Phase 5 · Individual pilot · 2026-12-19**

[Roadmap](README.md) · [Status and evidence](tracking.md#p06) · [Verification](verification.md)

Integrate the one approved payment rail. Use the provider selected by the project owner under P00. Validate all capabilities in a test environment before attempting an authorized live purchase.

**Product decisions** [1–6](../analysis/private/product-decisions.md#16-product-customers-and-revenue), [18–22](../analysis/private/product-decisions.md#1822-extra-usage-and-top-ups), [7–15 and 23](../analysis/private/product-decisions.md#715-and-23-individual-plans-and-usage-windows), [78](../analysis/private/product-decisions.md#78-first-pilot-scope), [81](../analysis/private/product-decisions.md#81-paid-plans-in-the-public-pilot), [117](../analysis/private/product-decisions.md#117-access-to-invoices-and-receipts), [118](../analysis/private/product-decisions.md#118-billing-profiles-for-individual-accounts), [119](../analysis/private/product-decisions.md#119-checkout-currency), [120](../analysis/private/product-decisions.md#120-choosing-the-display-currency), [121](../analysis/private/product-decisions.md#121-saved-payment-methods), [122](../analysis/private/product-decisions.md#122-backup-payment-methods).

**For this phase** [Payment flow](../architecture/commerce.md) · [Order lifecycle](../reference/commerce.md) · [Event outcomes](../reference/events-and-errors.md)

## Work and acceptance

**2026-12-27 · [PR 6 merge verification](p06-evidence.md#pr-6-merge-verification).** Master `e37b0bf` contains P06-01 through P06-07 in isolation under [ADR-0018](../decisions/0018-isolated-checkout.md) and [ADR-0019](../decisions/0019-merchant-boundary.md). Use the [capability and retry matrix](../reference/commerce.md#isolated-checkout) to repeat the private checks. The [P07 handoff](p07-subscription-lifecycle.md#work-and-acceptance) covers synthetic inputs only.

For the first local checkout, recheck [P01-06 safeguards](p01-evidence.md#safeguards-and-local-receiver) and [P04-02 funding records](p04-evidence.md#pricing-and-funding) on the [merged baseline](p05-evidence.md#pr-5-merge-verification). Use a synthetic provider to identify which event can grant access and which service retries after an interruption. Verify a duplicate delivery creates only one posting. The installed inference client in P05-07 is independent of this rehearsal.

### P06-01 Bind the payment provider

**Depends on** [P01-06](p01-foundation.md#p01-06-establish-observability-and-safeguards), [P04-02](p04-usage-ledger.md#p04-02-create-auditable-funding-records).

**Scope.** Use local event fixtures for P06-01 through P06-07, including retries, declines, documents and refunds. Before provider binding or external sandbox access verify [P00-02](p00-entry-conditions.md#p00-02-secure-one-payment-agreement) and [P00-07](entry-review.md#real-integration). Repeat against the approved sandbox and reconcile outcomes. Keep live charges off until P10-05.

Start with [Dodo Payments](../reference/dodo-payments.md) under [ADR-0019](../decisions/0019-merchant-boundary.md). Repeat the [isolated evidence](p06-evidence.md#dodo-protocol-rehearsal) and use the [qualification and cutover checklist](../runbooks/merchant-qualification.md). Keep historical orders bound to their original issuer.

Map checkout, saved methods, mandates, subscription, invoices, credit notes, adjustments, refunds and disputes to the selected provider. Keep raw card details out of Relavium. Establish the source of truth for transaction outcomes and the retry owner.

**Acceptance.** Capture a capability matrix and sandbox results. Escalate missing capabilities to the owner before changing any promise. Optional wallets or Link appear only when supported.

### P06-02 Define the billing profile and prices

**Depends on** [P06-01](p06-checkout.md#p06-01-bind-the-payment-provider), [P02-02](p02-accounts.md#p02-02-build-localized-onboarding).

Support one active personal or business profile. Suggest a display currency from billing country, retain manual choice separately from language and display an accessible estimate and bank-rate notice. Present final USD amounts, cadence, taxes and renewal terms.

**Acceptance.** Change language, country, display currency and exchange rate independently. USD prices and purchased amounts stay constant. A business invoice grants no organization access.

### P06-03 Process payment outcomes once

**Depends on** [P06-01](p06-checkout.md#p06-01-bind-the-payment-provider).

Verify provider notifications and match order, account, currency, amount and provider reference. Make returns, webhook delivery, polling and retries converge on the same result. Quarantine out-of-order or ambiguous outcomes and reconcile payouts.

**Acceptance.** A return page alone grants no entitlement. Duplicate and delayed events, partial failure after payment and a corrected status converge on one posting. The customer can see a pending state without paying again.

**UptimeFinch check.** Use synthetic checkout events to distinguish payment failure from delayed delivery. Show only reviewed service impact in a [billing notice fixture](../reference/uptimefinch.md#pilot-experience). Never create a live purchase to test uptime.

### P06-04 Activate individual subscriptions

**Depends on** [P06-02](p06-checkout.md#p06-02-define-the-billing-profile-and-prices), [P06-03](p06-checkout.md#p06-03-process-payment-outcomes-once), [P04-03](p04-usage-ledger.md#p04-03-evaluate-applicable-windows).

Offer all five plans with monthly and annual checkout. Activate after authoritative success. Refresh account, model eligibility, renewal and concurrency everywhere. Preserve previous Free consumption in the historical report.

**Acceptance.** Verify all ten price and cadence combinations, including a yearly checkout with only one month of allowance. Failed or abandoned checkout preserves current rights. Activation occurs once for the paying account.

### P06-05 Accept manual top-ups

**Depends on** [P06-02](p06-checkout.md#p06-02-define-the-billing-profile-and-prices), [P06-03](p06-checkout.md#p06-03-process-payment-outcomes-once), [P04-04](p04-usage-ledger.md#p04-04-select-eligible-funding-in-order).

Keep all six shortcuts on every individual plan including Free. Verify the [K5 custom range and featured amount](../reference/commerce.md#purchases-and-timely-filing) against written terms. Record one funded purchase lot per successful charge. Preserve remaining purchased funds when a subscription ends.

**Acceptance.** Test minimum, maximum, out-of-range, duplicate and interrupted payments. A purchase enables neither Extra Usage nor automatic charging. Funded use on Free keeps Free technical limits.

### P06-06 Separate saved methods and automatic purchases

**Depends on** [P06-04](p06-checkout.md#p06-04-activate-individual-subscriptions), [P06-05](p06-checkout.md#p06-05-accept-manual-top-ups).

Implement the independent read, change and revocation actions for automatic recharge and renewal backup. Support multiple saved methods, one default for renewals and automatic purchases and separately authorized renewal-only backup. Require distinct automatic recharge consent, threshold, amount and mandatory monthly cap. Serialize overlapping triggers and send outcome notices.

**Acceptance.** Use the [independent authorization controls](../reference/service-contracts.md#spending-permissions). Switch or remove a method, revoke consent in flight and cross the threshold from two devices. Attempt at most one funded purchase per trigger. Never use the backup for top-ups. Manual funding remains available at the automatic cap.

### P06-07 Deliver documents and payment history

**Depends on** [P06-04](p06-checkout.md#p06-04-activate-individual-subscriptions), [P06-05](p06-checkout.md#p06-05-accept-manual-top-ups).

Show the original plan or purchase, payment state and amount with the appropriate invoice or receipt. Provide authorized view and download plus a [HodeConnect](../reference/hodeconnect.md#coverage-and-producer-requests) link to the same protected document. Resolve duplicate ownership with the merchant before sending. Preserve the document issued for each historical profile.

**Acceptance.** A changed profile cannot rewrite a past invoice. Cross-account document access is denied. Use synthetic retry, refund and expiry histories for projection checks. For connected acceptance, match the original order, issued document, protected download and delivered link to the same payment and recipient.

**Handoff.** Retain the original orders and documents for [P07-07](p07-subscription-lifecycle.md#p07-07-reconcile-the-customer-lifecycle). That later comparison belongs to P07 acceptance.

## Phase exit

For connected acceptance, repeat the [qualification checklist](../runbooks/merchant-qualification.md) on the approved merchant and client revisions. Record [mail delivery evidence](verification.md#hodeconnect-acceptance) for the checkout documents. Live verification still requires P10-05.

A paid entitlement and a funded lot can each be traced to a distinct confirmed payment. Saving a method, spending a balance and authorizing automatic funding are independent actions.
