# P07 — Plan changes, renewals and refunds

**Product Phase 2 · Build Phase 5 · Individual pilot · 2026-12-19**

[Roadmap](README.md) · [Status and evidence](tracking.md#p07) · [Verification](verification.md)

Use [remaining value](../analysis/private/product-decisions.md#25-value-transferred-at-an-immediate-upgrade) for transfers and eligible voluntary subscription refunds. Preserve paid value across successive changes. Keep consumer remedies, duplicate charges, processor decisions and technical corrections distinguishable.

**Product decisions** [18–22](../analysis/private/product-decisions.md#1822-extra-usage-and-top-ups), [7–15 and 23](../analysis/private/product-decisions.md#715-and-23-individual-plans-and-usage-windows), [24–27](../analysis/private/product-decisions.md#2427-subscription-changes-and-cancellation), [25](../analysis/private/product-decisions.md#25-value-transferred-at-an-immediate-upgrade), [28–31](../analysis/private/product-decisions.md#2831-refunds), [94](../analysis/private/product-decisions.md#94-refund-authorization), [95](../analysis/private/product-decisions.md#95-prepaid-balance-adjustments), [96](../analysis/private/product-decisions.md#96-goodwill-credit-validity), [112](../analysis/private/product-decisions.md#112-failed-individual-renewals), [113](../analysis/private/product-decisions.md#113-auto-recharge-when-a-paid-term-ends), [114](../analysis/private/product-decisions.md#114-seven-day-subscription-refund-eligibility), [115](../analysis/private/product-decisions.md#115-subscription-refund-timing), [116](../analysis/private/product-decisions.md#116-starting-a-subscription-refund-request), [122](../analysis/private/product-decisions.md#122-backup-payment-methods), [123](../analysis/private/product-decisions.md#123-individual-renewal-reminders).

**For this phase** [Money and entitlements](../reference/money-and-entitlements.md) · [Commercial transitions](../reference/commerce.md) · [Reconciliation](../runbooks/reconciliation.md)

**[Isolated development](entry-review.md#isolated-development).** Exercise changes, refunds, retries and renewals on test balances and a controlled clock. Hold undecided rules for P00-06 and repeat the lifecycle against approved P06 events after P00-07. No real subscriptions or funds move here.

[PR 8 merge verification](p07-evidence.md#pr-8-merge-verification) · [Private lifecycle](../reference/commerce.md#private-lifecycle) · [Recovery](../reference/data-ownership.md#subscription-recovery)

## Work and acceptance

**Isolated starting point · 2026-12-27.** [PR 7 verification](p06-evidence.md#pr-7-quality-verification) at Master `f313196` rechecked [paid terms](p06-evidence.md#terms-and-funds) and [usage reservations](p04-evidence.md#pricing-and-funding). Replay `pnpm test:ledger` with the [private environment](../runbooks/development-environment.md#reproduce-locally) before using those inputs. For P07-01, compare the preview to the [approved examples](../analysis/private/product-decisions.md#25-value-transferred-at-an-immediate-upgrade). Assert that previewing leaves the term, reserved usage and purchased funds unchanged. The existing [Dodo rehearsal](p06-evidence.md#dodo-protocol-rehearsal) covers the initial purchase. Supply controlled events for later renewals and refunds.

### P07-01 Preview a transfer of paid value

**Depends on** [P06-04](p06-checkout.md#p06-04-activate-individual-subscriptions), [P04-05](p04-usage-ledger.md#p04-05-reserve-and-settle-once).

Calculate the lesser of remaining service time value and remaining monthly allowance value. Preserve unstarted prepaid months at full discounted economic value. Use actual paid value plus earlier transfers, exclude free grants and top-ups, and count short-window usage only once.

**Acceptance.** Show the old and new terms, both fractions, credit, charge, renewal and reset. Reproduce Plus to Pro at $40 and $46 and annual month six at $396.67. Test a discount and a second upgrade without losing or manufacturing credit.

### P07-02 Commit or schedule a plan change

**Depends on** [P07-01](p07-subscription-lifecycle.md#p07-01-preview-a-transfer-of-paid-value), [P06-03](p06-checkout.md#p06-03-process-payment-outcomes-once).

Serialize plan changes with active reservations and payment confirmation. Reconfirm changed quotes. Reset the new term and applicable windows only on successful immediate upgrade or monthly to annual change. Support a scheduled upgrade, downgrade, annual to monthly switch, cancellation and withdrawal of cancellation.

**Acceptance.** A failed upgrade leaves the previous plan intact. A repeated event creates a single new term. Preserve balances and full paid time under [K4 for combined changes and excess value](../reference/commerce.md#combined-plan-changes). Prevent double proration. Use a restored-term fixture for [F14](../reference/commerce.md#f14-acceptance-examples). Reject stale quotes and never treat withdrawal as purchase consent.

### P07-03 Renew and recover a paid term

**Depends on** [P07-02](p07-subscription-lifecycle.md#p07-02-commit-or-schedule-a-plan-change), [P06-06](p06-checkout.md#p06-06-separate-saved-methods-and-automatic-purchases).

Send reminders three days before monthly renewal and 30 and seven days before annual renewal. Apply [decision 123](../analysis/private/product-decisions.md#123-individual-renewal-reminders) with the expected USD charge, plan, date and management link. Keep the calendar in Portal and recheck eligibility before [HodeConnect](../reference/hodeconnect.md#coverage-and-producer-requests) handoff. Use [direct copy](hodeconnect-delivery.md#workflow-decisions) including the approved USD amount. Stop remaining reminders when renewal is disabled. Retry for up to three days after expiry with Free access. Use an authorized backup only after default failure. A delayed success starts a full term on the success date.

**Acceptance.** Pause auto-recharge during retries. Resume only on success if still authorized. Turn it off at effective cancellation or exhausted recovery. A late or duplicated event cannot renew twice or backdate the term. With a pending-refund fixture, pause reminders, retries and recharge. Check withdrawal and denial against current revocations and shifted dates.

### P07-04 Open a voluntary refund request

**Depends on** [P07-02](p07-subscription-lifecycle.md#p07-02-commit-or-schedule-a-plan-change), [P06-07](p06-checkout.md#p06-07-deliver-documents-and-payment-history), [P02-05](p02-accounts.md#p02-05-separate-staff-privileges).

Provide a payment-history action and a scoped support link to the same preview. Exercise the link with a synthetic support caller here and the actual inbox at P08-04. Apply the [K5 filing window](../reference/commerce.md#purchases-and-timely-filing) to initial and successful renewal payments. Exclude upgrades. If usage remains uncertain, preserve a timely filing and reconfirm a changed quote. Confirmation freezes amount, time and remaining rights and immediately applies Free limits. Protect against concurrent use and refund. Implement [F14](../reference/commerce.md#subscription-refund-review). Offer keep or withdraw while pending. Preserve the original filing deadline, paid clocks and independent balances. Pause scheduled changes, renewals, retries, reminders and recharge.

**Acceptance.** A preview has no effect. A timely submission remains valid through review. Withdrawal or denial restores the captured allowance and all time lost exactly once. Withdrawal leaves a new purchase unconfirmed and cannot reopen seven-day eligibility. A consumed or transferred amount cannot be refunded twice. Race withdrawal, a new plan choice and permission revocation against approval and denial. Use controlled payment and renewal events here. Verify the integrated result at P07-07.

### P07-05 Settle approved and external refunds

**Depends on** [P07-04](p07-subscription-lifecycle.md#p07-04-open-a-voluntary-refund-request), [P07-03](p07-subscription-lifecycle.md#p07-03-renew-and-recover-a-paid-term).

Let the platform owner or a staff member with the explicit refund grant approve the calculated amount independently. A personal billing owner may withdraw a pending request but cannot approve a payout. Check each purchased lot for complete non-use and [K5 eligibility](../reference/commerce.md#purchases-and-timely-filing) at request time. Preserve a timely claim and block conflicting reservations and refunds on that lot. Resolve outstanding usage and corrections against the original lot before payout. An unknown dispatch cannot qualify as unused. Return funds to the original method. Track provider-initiated changes, mandatory remedies and disputes separately.

**Acceptance.** Record approver, reason, reference and final amount. Refuse approval of a withdrawn case and withdrawal after approval, even before payout posts. Keep a safely isolated payout separate from a new order. Race an $8 hold on a $20 purchase against a refund. Proven non-use after release permits the full eligible refund. Any confirmed consumption disqualifies the lot. Ambiguity keeps the claim pending without paying or forfeiting the request date. An automatic purchase refund disables recharge. Handle retries and conflicts without a second payout or unauthorized balance adjustment.

### P07-06 Correct usage and issue goodwill

**Depends on** [P04-04](p04-usage-ledger.md#p04-04-select-eligible-funding-in-order), [P02-05](p02-accounts.md#p02-05-separate-staff-privileges).

Separate permissions for overcharge correction and goodwill from refund authority. Restore only the verified error to its original source and keep history. Record goodwill independently with a default 30-day expiry adjustable at issue.

**Acceptance.** A repeated correction of a $2 error restores at most $2. A $5 grant leaves purchase order and refund eligibility intact. Expire a later seven-day grant before a prior 30-day grant. Restored purchases retain their lifetime.

### P07-07 Reconcile the customer lifecycle

**Depends on** [P07-05](p07-subscription-lifecycle.md#p07-05-settle-approved-and-external-refunds), [P07-06](p07-subscription-lifecycle.md#p07-06-correct-usage-and-issue-goodwill), [P05-06](p05-inference-gateway.md#p05-06-reconcile-actual-costs).

Compare provider settlements, bank payouts, documents, transfers, refunds, chargebacks, open grants, reserved amounts and settled use. Define an exception queue with owners and controlled compensating entries.

**Acceptance.** Replay a period containing a failed renewal, delayed success, upgrade, denial, refund and duplicate webhook. Repeat all [F14 outcomes](verification.md#f14-refund-withdrawal) through each refund entry point with a simulated support link, an attempted new purchase and a pending external payment. Check the final term, windows, consent, schedules and net charge. After withdrawal or denial verify the original service-time denominator, remaining window durations, separate consent and failed upgrade recovery. Compare the resulting purchase history and issued documents against P06-07, including expiry. Prove each movement balances or has a recorded exception that blocks unsafe settlement.

**UptimeFinch check.** Rehearse delayed renewals and restored access with a manual billing notice. Keep customer records private and preserve settlement and entitlement history when the notice changes.

## Phase exit

Every change has an explainable amount, effective time, original funding reference and recoverable history. Payment failure leaves the correct rights in force.
