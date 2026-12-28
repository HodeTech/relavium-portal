# P08 — Customer experience, operations and support

**Product Phase 2 · Build Phase 5 · Individual pilot · 2026-12-19**

[Roadmap](README.md) · [Status and evidence](tracking.md#p08) · [Verification](verification.md) · [PR 9 merge verification](p08-evidence.md#pr-9-merge-verification)

Connect the data already produced by the services to the two web applications. Reuse permissions at the service boundary and expose only the fields appropriate to each audience.

**Product decisions** [83](../analysis/private/product-decisions.md#83-pilot-sign-in-methods), [92](../analysis/private/product-decisions.md#92-pilot-admin-portal-scope), [93](../analysis/private/product-decisions.md#93-internal-admin-roles), [94](../analysis/private/product-decisions.md#94-refund-authorization), [95](../analysis/private/product-decisions.md#95-prepaid-balance-adjustments), [99](../analysis/private/product-decisions.md#99-customer-portal-home), [100](../analysis/private/product-decisions.md#100-customer-usage-reports), [101](../analysis/private/product-decisions.md#101-token-counts-in-usage-reports), [102](../analysis/private/product-decisions.md#102-individual-usage-warnings), [103](../analysis/private/product-decisions.md#103-cli-options-at-an-included-limit), [104](../analysis/private/product-decisions.md#104-returning-to-managed-after-a-byok-switch), [105](../analysis/private/product-decisions.md#105-daily-spending-limit-for-extra-usage), [106](../analysis/private/product-decisions.md#106-connected-cli-devices), [107](../analysis/private/product-decisions.md#107-cli-device-limit-for-individual-accounts), [108](../analysis/private/product-decisions.md#108-sharing-an-individual-account), [109](../analysis/private/product-decisions.md#109-customer-support-in-the-individual-pilot), [110](../analysis/private/product-decisions.md#110-handling-support-requests), [111](../analysis/private/product-decisions.md#111-customer-portal-and-email-languages), [116](../analysis/private/product-decisions.md#116-starting-a-subscription-refund-request), [117](../analysis/private/product-decisions.md#117-access-to-invoices-and-receipts).

**For this phase** [Staff authority](../reference/access-control.md) · [UI and localization](../standards/frontend-and-localization.md) · [Audit and privacy](../standards/security-and-privacy.md)

**[Isolated development](entry-review.md#isolated-development).** Build the customer and staff interfaces from synthetic histories and local signals. Capture messages locally. Keep real customer records, production controls and external UptimeFinch delivery inaccessible.

[ADR-0021](../decisions/0021-isolated-operations.md) sets the local authority, visibility, plan and recovery rules. Reproduce the [P08 inputs](p07-evidence.md#p08-input-review) and verify actual CLI, inbound email and public status separately. Use only the [HodeConnect support substitute](../reference/hodeconnect.md#inbound-support) until the conversation contract is qualified.

## Work and acceptance

### P08-01 Complete the customer dashboard

**Depends on** [P02-02](p02-accounts.md#p02-02-build-localized-onboarding), [P04-06](p04-usage-ledger.md#p04-06-expose-account-limits-and-warnings), [P06-04](p06-checkout.md#p06-04-activate-individual-subscriptions), [P06-06](p06-checkout.md#p06-06-separate-saved-methods-and-automatic-purchases), [R5-11](../../../Relavium/docs/roadmap/phases/phase-5-managed-inference.md#r5-11-show-limits-and-actions).

Make the first-success transition durable. Show current plan and dates, applicable windows, separate balances, connected devices and drill-down actions. Show separate controls for Extra Usage, daily purchased spending, automatic recharge and Free paid fallback. For each applicable spending cap show the limit, spent amount and remainder. Keep the installation guide, billing and account controls accessible.

**Acceptance.** Sign in from another device after a successful call and compare percentages, warnings and reset times with CLI. Compare [each permission and cap](../reference/service-contracts.md#spending-permissions) with server readback. Check a concurrent revocation, changed backup and stale browser response. A failed first call leaves the setup guide in place, even after an included dispatch starts the clock. Using the account fixtures, verify that a successful off-list call funded from a purchased balance opens the dashboard without starting the [F17 window](verification.md#f17-included-dispatch).

**UptimeFinch check.** Provide a direct `status.relavium.ai` link from sign-in and the dashboard. Exercise an unreachable status destination without blocking onboarding or loading personal data into the link.

### P08-02 Explain historical usage

**Depends on** [P08-01](p08-operations.md#p08-01-complete-the-customer-dashboard), [P05-06](p05-inference-gateway.md#p05-06-reconcile-actual-costs), [P05-07](p05-inference-gateway.md#p05-07-prove-the-first-managed-run).

Provide period totals, daily trends, model and funding breakdowns, request history and individual details. Show available token counts only on the request detail. Compare the full customer history with the P05-07 ledger evidence. Display included usage as percentages and actual deductions by balance. Explain supported media usage without content.

**Acceptance.** Reconcile to settled records including P05-06 adjustments and interrupted calls. Use fixtures for staff corrections until the integrated P10-04 check. Prior Free activity stays Free after an upgrade. No input, output, media bytes, provider cost or internal margin appears.

### P08-03 Build operational views

**Depends on** [P02-05](p02-accounts.md#p02-05-separate-staff-privileges), [P03-06](p03-model-publication.md#p03-06-compare-public-and-account-results), [P07-07](p07-subscription-lifecycle.md#p07-07-reconcile-the-customer-lifecycle).

Connect account search, customer history, plan and payment status, model review, Free alarms, cost, revenue and margin by plan and model. Distinguish provider costs, billed usage, prepaid obligations and net contributions. Require action-specific grants.

**Acceptance.** An authorized reviewer traces one account from a Free call through a paid upgrade and refund. A read-only operator cannot publish, issue funds or change subscriptions. Historical amounts retain their original plan.

**UptimeFinch check.** Compare the [public projection](../reference/uptimefinch.md#ownership-and-versions) with private diagnostics. Demonstrate separate authority to investigate and to publish with a simulated incident. No staff role grants implicit publishing rights.

### P08-04 Unify customer support

**Depends on** [P02-05](p02-accounts.md#p02-05-separate-staff-privileges), [P06-07](p06-checkout.md#p06-07-deliver-documents-and-payment-history), [P07-04](p07-subscription-lifecycle.md#p07-04-open-a-voluntary-refund-request), [P08-02](p08-operations.md#p08-02-explain-historical-usage).

Receive portal forms and email into one inbox. Require [HodeConnect inbound support](../reference/hodeconnect.md#inbound-support) and scoped outbound replies. A delivery receipt cannot create a customer reply. Verify customer ownership of linked payments or usage. Support topics, assignment, internal notes, status, portal replies, email threading and the customer refund link.

**Acceptance.** Free and paid users can start, follow and reply from either channel. Internal notes never appear in outgoing replies or customer views. Assigning a ticket grants no refund permission. Open the real support link and payment history for the same subscription. Verify one P07-04 preview and case across both paths. Test the customer's keep and withdraw choices and stale status refresh in both languages. Use staff decision fixtures here and verify the live interaction between test accounts at P10-04. Support cannot withdraw or authorize a purchase for the customer.

**UptimeFinch check.** Link to service health separately from the customer's private case. A public update cannot resolve a payment or request on their behalf.

### P08-05 Validate language, accessibility and privacy

**Depends on** [P08-03](p08-operations.md#p08-03-build-operational-views), [P08-04](p08-operations.md#p08-04-unify-customer-support), [P08-06](p08-operations.md#p08-06-manage-plans-and-customer-changes).

Walk the portal and automated customer emails in English and Turkish including device notices, renewals, refunds, support and errors. Check keyboard navigation, screen-reader labels, local times, formats, estimate notices and account switching.

**Acceptance.** Review each journey in both languages with real layout lengths and redacted fixtures. A sign-out or account switch clears private cached views. Track third-party checkout localization limitations separately.

**UptimeFinch check.** Exercise the [public status journey](../reference/uptimefinch.md#pilot-experience) with bilingual fixtures, including unknown data, scheduled maintenance and scoped opt-out. Verify accessibility and absent account identifiers. Compare with the integrated page at P10-04.

### P08-06 Manage plans and customer changes

**Depends on** [P08-03](p08-operations.md#p08-03-build-operational-views), [P07-02](p07-subscription-lifecycle.md#p07-02-commit-or-schedule-a-plan-change).

Support permission-specific account interventions, suspension and restoration, policy-compliant subscription scheduling and cancellation. Draft, compare, approve and schedule plan prices, windows and concurrency separately from model metadata. Identify affected subscribers, notify them under the approved terms and retain paid rights. A price change requires a reviewed effective-date and renewal policy.

**Acceptance.** Test a new buyer, a paid annual subscriber, a pending upgrade and a webhook in flight at activation. Reconfirm changed quotes. Restore by issuing a corrective revision without rewriting historical charges. Verify denials for read-only staff and an audit record for every mutation. No staff override of refund, consent or model approval policy.

## Phase exit

Customers can explain a charge and get help. Authorized operators can investigate the same record without revealing upstream costs or private notes to customers.
