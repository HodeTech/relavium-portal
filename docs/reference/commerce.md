# Commercial state changes

**Product Phase 2 · Build Phase 5 · 2026-12-19 · Design baseline**

## Orders and plan terms

Capture owner, plan and billing cadence, economic value, campaign holds, taxes, currency, consent, quote deadline, original term and policy revision. Preview allows normal use. At confirmation serialize against open reservations and competing changes. Recompute and request confirmation again if terms differ. Keep one pending operation across callbacks. An abandoned browser does not prove cancellation.

| Event | Effect | Evidence and failure behavior |
| --- | --- | --- |
| Initial purchase | Start the selected paid term only after verified success | A duplicate grants no second allowance. Retain prior Free history. |
| Immediate upgrade | Apply [decision 25](../analysis/private/product-decisions.md#25-value-transferred-at-an-immediate-upgrade) once. Preserve unstarted months and transferred paid value. | Protect old rights until success. Show both remaining fractions, credit, net payment, new windows and renewal. No extra processor proration. |
| Scheduled change | Keep the term until the [effective date](../analysis/private/product-decisions.md#2427-subscription-changes-and-cancellation) | Apply the [combined change rule](#combined-plan-changes). Preserve excess credit. |
| Renewal | Notify under [decision 123](../analysis/private/product-decisions.md#123-individual-renewal-reminders). Use backup only after default failure with separate authorization. | Preserve a paid term through expiry. During retry apply Free and pause recharge. A late success within the window starts on successful payment. Isolate conflicting outcomes after closure. |
| Cancellation | Stop renewal and remaining reminders. Allow withdrawal before expiry. | Turn off recharge at effective cancellation. Preserve purchases and history. |
| Voluntary subscription refund | Use one preview for support and history. Confirmation freezes value and applies Free immediately. | Preserve a timely filing. [Customer withdrawal or denial](#subscription-refund-review) restores rights and lost time. Approval pays the confirmed amount once. Check [eligibility](../analysis/private/product-decisions.md#114-seven-day-subscription-refund-eligibility). |
| Top-up refund | Protect the exact purchase lot during review. Check [complete non-use](../analysis/private/product-decisions.md#2831-refunds) against finalized usage, open holds and corrections. | A pending charge preserves the claim. Never issue cash while exposure remains unresolved. Disable recharge on refund of an automatic purchase. |
| Correction or goodwill | Correct only verified error at its source or issue a separately authorized expiring grant. | Record the reason and original reference. A correction cannot exceed the error. Goodwill changes no purchase history. |

## Combined plan changes

Under [K4](../decisions/0016-individual-pilot-policy.md), any downgrade or annual-to-monthly change takes effect at term end, even with a simultaneous upgrade in the other dimension. Offer an immediate annual upgrade separately if requested. An upgrade from monthly to annual may start on verified payment. Show how the new quote affects pending changes. Require one current quote and one payment intent. Look up an unknown outcome before considering another order.

Apply decision 25 to the discounted amount paid plus prior transferred paid value exactly once. Exclude grants and unrelated purchased balances. Never prorate twice. If credit exceeds the price, stop the immediate order and preserve rights. Never discard the difference, create funds or initiate a refund automatically. Hold zero-due orders until explicitly supported.

## Purchases and timely filing

[K5](../decisions/0016-individual-pilot-policy.md) keeps the [six shortcuts](../analysis/private/product-decisions.md#1822-extra-usage-and-top-ups) with $10 featured. Qualify custom manual purchases of $5–$200 inclusive with the merchant before offering them. Keep recharge consent and its monthly cap independent.

For eligible voluntary claims measure 168 hours from verified successful payment, including the start and excluding the end, subject to written market and merchant confirmation. Preserve the billing owner's first explicit timely filing against the specific payment while usage is unresolved. A preview or support inquiry alone cannot file a claim. Protect the disputed purchase lot. Never pay out an uncertain amount or treat a reservation as consumption. A verified partial use makes that top-up ineligible for voluntary refund. Handle mandatory remedies separately.

For subscriptions, preserve timeliness separately from the final confirmation below. Reconcile affected usage and refresh the amount for confirmation. Once confirmed, review delay cannot reduce the amount. Keep paid rights intact until confirmation. Verify how the merchant accounts for intervening usage and elapsed time at P00-06. Upgrades and withdrawal cannot open another seven-day window.

## Subscription refund review

Apply [decision 115 and the F14 amendment](../analysis/private/product-decisions.md#refund-withdrawal-and-plan-changes) to voluntary individual subscription refunds. Bind the case to the payer, paid term and source payment. Separate the case decision from the merchant's payout state and from any subsequent order.

| Event | Required transition and checks |
| --- | --- |
| Preview or support link | Recheck authority. Use the same case and calculation as payment history. Preserve current rights. |
| Confirmation | Preserve timely filing while unresolved usage is reconciled. Reconfirm a changed amount. Atomically fix the amount, time, original service duration, paid and transferred value, unused months, balances, window counters and remaining durations. Apply Free once. |
| Pending | Show the amount, suspended actions and choices to keep or withdraw the case. Save a plan selection only as uncharged intent. Pause renewals, retries, reminders, scheduled changes and recharge. Respect revocation and future cancellation. Allow Free, BYOK, authorized independent spending and manual funding. |
| Customer withdrawal | Require explicit confirmation from the billing owner on a pending case. Record withdrawal and restore the original paid rights once. Neither the refund filing deadline nor the original payment date changes. Do not reopen the case if a subsequent purchase fails. |
| Staff denial | Require refund authority and record the reason. Use the same restoration calculation as withdrawal. No payout. |
| Staff approval | Require refund authority. Keep Free, retire suspended changes and turn off recharge. Issue the frozen amount once against its original payment. A pending or failed payout remains visible for reconciliation. Approval prevents withdrawal even before bank posting. |
| Prior order succeeds late | Match the original payment. Isolate a conflicting receipt, reconcile or reverse it under authority and resolve the conflict before further collection. Do not activate overlapping terms. |
| New order | After restoration, reprice using the current rights. After approval, quote a new purchase once the refund is independently accounted for. Bank posting may still be outstanding. Require separate confirmation. A failed payment preserves the resulting plan. An uncertain payment permits status lookup only. |

Only one pending-to-final transition can win. Serialize withdrawal, approval and denial against the same case revision. Return the recorded outcome for an authorized repeat. Reject a stale or competing action, refresh both views and never repeat a financial effect. Track repeated withdrawal patterns for review. A customer cannot approve a payout, and a staff decision cannot stand in for customer withdrawal or payment consent.

In the [private service examples](service-contracts.md#isolated-pilot-1), preserve the paid `originalPlan`, term, payment, owner, case and frozen amount through the decision. Report the current `plan` as Free while pending and after approval. On withdrawal or denial it must match the original paid plan. Only Ultra and Max may return an absent short window. The decision time bounds the earliest valid quote for a separately confirmed purchase.

**Restoration.** Stop the paid service clock at confirmation. Restore exactly the unused service time, unstarted months and included counters. Shift paid deadlines by the pause. A [short window](money-and-entitlements.md#five-hour-boundary) with two hours left resumes with two hours left. An unstarted one waits for an included dispatch. Keep Free activity, purchased spending, grant expiries and spending limits on their own histories. Recompute reminders and schedules with current authority. Do not backfill missed collections. Exclude the pause from elapsed service and preserve the original service-month duration when repricing.

### F14 acceptance examples

Use [scenario 27](../analysis/private/product-decisions.md#pilot-walkthrough-and-acceptance-checks) and the [transfer formula](../analysis/private/product-decisions.md#25-value-transferred-at-an-immediate-upgrade). Assume no tax or discount beyond the stated term, two days in review and immediate confirmation of any new quote unless specified. Round only the final amount.

| Case | Expected result |
| --- | --- |
| Plus, 24 of 30 days and 90% monthly left | Freeze the lesser of $16 and $18. Approval refunds $16 once. A fresh Pro purchase costs $50. |
| Denial or withdrawal | Restore Plus with 24 days and 90%. A separate immediate Pro upgrade charges $34 and pays no refund. The fraction stays 24/30. Using 24/32 would lose $1. |
| Usage binds first | With 70% monthly left, restore $14 of transferable value. The immediate upgrade costs $36. |
| Later confirmation | After another paid service day with 90% left, refresh the quote using 23/30. The Pro payment becomes $34.67 at cent precision. Show the change and require confirmation again. |
| Annual Plus to annual Pro | At the same point in the first 30-day service month, preserve 11 unstarted months. Use ($200 ÷ 12) × (11 + 24/30) before rounding. Display $196.67 transferable and charge $303.33 on the $500 upgrade. |
| Race, interruption or failure | Exercise both race orders, duplicate confirmations, an interrupted withdrawal, a delayed merchant receipt and a failed upgrade. Reconcile the restored term or the payout once. Verify revoked permissions stay revoked and no second seven-day period opens on withdrawal. |

## Campaign transactions

Reserve the last redemption, account eligibility and budget for each selected benefit together. Require both campaigns to permit a mixed pair. Keep a pending hold when the payment outcome is unknown. On authoritative success consume once and issue any grant with its own expiry. On definitive failure release once. Quarantine contradictory late success against the order. Do not silently charge the regular price or take another buyer's slot.

Show the [contribution warning](../analysis/private/product-decisions.md#133-reviewing-campaign-costs-before-launch) before publishing a loss-making discount. Deduct realized provider cost only once in [reports](../analysis/private/product-decisions.md#131-campaign-performance-reports). Retain both redemption records for a combined sale while deduplicating its payment, customer, costs, refunds and subscription. Record external expenses separately.

### Private campaign protocol

[ADR-0022](../decisions/0022-isolated-campaigns.md) applies only to the private personal checkout. The [staff desk](../../apps/api/src/access/campaign-desk.ts) and [checkout service](../../apps/api/src/checkout/campaigns.ts) share [validated terms](../../packages/contracts/src/campaigns.ts). Existing orders without benefits retain their original price. The Dodo path refuses benefits. Customers can still buy at the normal price by explicitly removing the codes and reviewing a new quote.

| Stage | Rule |
| --- | --- |
| Draft and review | Use USD cents and a UTC interval including its start and excluding its end. Select a positive discount below each selected plan's monthly price or a credit with a lifetime of 1–3,650 days, default 30. Keep code, code format and benefit type stable. Editing a live offer moves it back to draft and requires publication rights. Limits must cover existing paid and held uses. |
| Publish or close | Review each selected price less the discount, full provider ceiling and simulated $0.50 fee. Publication requires the same review, operator, reason, policy version, terms and worst contribution. A negative figure requires explicit acknowledgement. Closure is terminal. Held benefits and existing lots retain their original terms. |
| Target | Select all eligible accounts, named accounts, current plans, registration since a UTC instant, never subscribed or former subscribers. A paid plan temporarily on Free during review or retry does not count as former. Withhold history-based offers during disputed or deferred settlement. Only a new monthly start on Free can use a discount. |
| Distribute | Shared codes may be unlisted. Personal codes are derived for one campaign and account and require the same authenticated payer. A code never establishes eligibility. Portal and opt-in email offers can be listed. The latter supports [local capture only](hodeconnect.md#coverage-and-producer-requests). |
| Review and confirm | A preview grants no capacity. Revalidate the session, term, offer revision, time and limits under the payer lock and ordered campaign locks. Count unresolved and paid uses against the global count, budget and per-account cap. An unlimited per-account cap still respects global limits. Use each selected plan's actual cut and the credit's face value. |
| Settle | A verified payment posts the plan and any credit with both redemptions in one transaction. Start a grant's clock at issue. A standalone credit uses its own reviewed operation without a payment method. Replay the same operation after a lost response. Check an uncertain payment by its original reference. Keep the same identity until resolved. |
| Spend | Promotional and goodwill credits share earliest-expiry then issuance order. Retain separate source debits. Purchased FIFO and permission checks remain in force. $5 of eligible provider cost consumes $12 of any one of these sources. Free windows are independent. |
| Continue service | Tax, unused-value transfers and refunds use actual discounted principal. Show the ordinary renewal price separately. A grant can accompany an annual start without altering that price. A discount cannot apply to an annual term, plan change or renewal. |

### Private contribution report

Select up to 20 distinct campaigns. The [report query](../../packages/database/migrations/027-campaign-report.sql) attributes a combined purchase to each campaign and counts each payer and shared order once in a joint view. **Run the joint report instead of summing campaign totals.** Held amounts reduce remaining capacity. Standalone grants bring no collections, subscription or processor fee. External expense references are unique and never change capacity.

[Contribution](../../apps/api/src/checkout/campaign-report.ts) equals collected principal less posted principal refunds, simulated fees and realized provider cost. Subtract manual advertising, sponsorship and partner costs once for the after-expense figure. Tax, grant face value and a second discount deduction are excluded. Count included usage from the acquired term before its first interval ends and usage actually funded by its grant, even later. Keep subsequent renewal revenue and included costs separate. An open dispatch or unsettled payment makes the figures provisional. Use 24,000,000 parts per USD. If a signed total exceeds the safe integer range, the desk withholds the result. Reconcile the source records before drawing conclusions.

Follow paid upgrades to the first renewal. Divide successful renewals by mature subscriptions with a resolved outcome, including cancellations at maturity. Show future terms and pending decisions separately. An empty denominator displays pending. This [private convention](../decisions/0022-isolated-campaigns.md) needs commercial approval before external reporting.

## Documents and saved methods

Bind the invoice recipient to the billing profile at payment. Changing from personal to business confers no organization role. Use protected receipt links. Keep one default method and a separately authorized renewal backup. No backup top-up. A displayed local estimate has no role in balance posting. See [customer presentation](../standards/frontend-and-localization.md).

## Isolated checkout

[ADR-0018](../decisions/0018-isolated-checkout.md) and the [checkout-1 schemas](../../packages/contracts/src/checkout.ts) cover personal examples only. Use the [scoped service](../../apps/api/src/checkout/service.ts) with [test inputs](../../tests/fixtures/rail.ts). All monetary fields are exact USD cents unless identified as rates (ten-thousandths), basis points or signed rounding (ten-thousandths of one cent). Times are UTC milliseconds. Never interpret the rate as a converted charge. A five-minute quote pins the profile, primary method, item, original term, tax, revision and total. Confirmation requires a fresh owner session and unchanged authority.

| Capability | Private authority and retry owner | Remaining qualification |
| --- | --- | --- |
| Hosted checkout, redirect, polling and notifications | Portal commits a single intent. Only the original caller can hand it to the local rail. Portal looks up the independent result by scope and order. Missing results stay pending. | The owner chose [Dodo](dodo-payments.md) first. P00-02 requires written acceptance. P00-07 gates any real binding. Prove origin, finality, delivery order, expiry and recovery. |
| Saved methods, mandate and renewal | Server-generated opaque references only. Default and backup permissions are distinct. The simulation selects a backup on a supplied decline during the three-day retry window. P07 must verify the original renewal attempt and final decline before collection. | Confirm vault, step-up, merchant-initiated payment and retry ownership before P07 renewal collection. No wallets or Link in this profile. |
| Initial subscription and manual or automatic funding | Merchant capture authorizes one term or one lot. Portal posts and retries that effect by lookup. Automatic cap includes tax, counts charges in the capture month and carries pending exposure through reset. | P00-06 qualifies amounts, calendar, eligibility and rounding. A disputed final blocks further collection. |
| Invoices, receipts and email | Portal renders the original quote and capture as an invoice for a subscription or a receipt for funding. Routed orders also support a protected synthetic issuer PDF. Local capture deduplicates by payer and order, combining automatic success and receipt in one message. | Establish legal issuer, retention, [HodeConnect direct copy](hodeconnect.md#checkout-notices) and merchant suppression before delivery. |
| Credit notes, adjustments, refunds and disputes | Project ledger refunds and isolate contradictory payment outcomes. No independent cash adjustment or retry in P06. | P07 owns the lifecycle. Confirm merchant evidence, reversal limits and chargeback handling. |
| Taxes, fees, transfers and payouts | Compare the payment with a scoped synthetic settlement statement twice without writing. Reject unaccounted transfers or chargebacks. | Reconcile merchant statements against independent fee schedules and bank payouts. Never treat processor net as service revenue. |

A read shows the current policy and the most recent eight orders, with a cursor for older pages. Changing a setting records the authenticated owner, operation, intent digest and resulting revision. Replay returns that receipt revision with a current view. A conflicting operation or stale edit requires refresh. Extra Usage and fallback stay on usage-1. Recharge and renewal backup have separate change and revoke commands. Test rates and the four country suggestions are illustrative. For the fixture only, allow up to eight opaque methods, a $0–$10,000 threshold and a monthly cap up to $10,000 that covers one tax-inclusive automatic payment. A tax change requires fresh consent. Retain the user’s ability to disable recharge while pending. No real customer or card data is accepted for this rehearsal.

For the [private merchant profile](dodo-payments.md#order-protocol), posting needs both a signed outcome and an independent matching payment record. A discovered payment ID alone permits further lookup. Preserve the first accepted capture across later uncertainty. A conflicting final, changed delivery body or unmatched financial detail blocks posting and document release. A manual order may proceed during F14 review when the temporary Free term is valid and usage has drained. Automatic purchases remain paused. Rebuild paid timing from the journal after restoration or renewal. See the [consent rules](../decisions/0018-isolated-checkout.md) for pre-dispatch failures and recovery.

## Private lifecycle

[ADR-0020](../decisions/0020-isolated-lifecycle.md) extends the private personal rehearsal. Stop pre-P07 writers, apply [017](../../packages/database/migrations/017-subscriptions.sql) then [018](../../packages/database/migrations/018-finance.sql) and [019](../../packages/database/migrations/019-hodeconnect.sql) after 016 and use matching API, journal, worker and browser readers. Keep the first purchase on the existing checkout path. New synthetic subscriptions carry a `lifecycle-1` cycle inside the order. Readers reject unfamiliar fields. Legacy receipts keep their list-price validation and have no inferred mandate. A Dodo enrollment stays pinned to its original issuer. Connected lifecycle work requires [merchant qualification](../runbooks/merchant-qualification.md).

### Paid intervals

1. A change preview uses the current paid payment reference, duration and unused share of the service month plus complete future months. The [calculation](../../packages/contracts/src/transfer.ts) uses rational cents. A share of 100,000,000 means the full allowance remains. Only the monthly counter enters the formula. The signed cash rounding adjustment divided by its divisor is in cents. The new paid basis combines the exact net price with the transferred amount. No promotional value, separate funding or tax enters the next principal.
2. Confirmation requires the same settings and membership, unexpired quote, matching effective price, unchanged use and no open usage. The member lock orders confirmation against reservation. An unclaimed change protects included use only before quote expiry. Claimed or uncertain changes retain protection through lookup. A timely filing blocks conflicting handoff and subsequent posting. A verified late change stays under review against its original order. After withdrawal or denial recheck that same result under the member lock. A decline preserves paid access. An uncertain outcome permits lookup on that order. The new plan starts at verified capture. The journal append can occur later. The next renewal uses full price.
3. The [private timer](../../apps/worker/src/subscriptions.ts) takes an explicit registry of isolated payers. Each pass claims a 60-second lease, checks the outstanding payment before renewal and independently runs reminder and local delivery. Healthy passes wait 15 seconds. A failed pass backs off from 30 seconds up to 16 minutes. The host drains active work on abort. No production registry is configured. Reminder identity binds the payer, payment, deadline, offset and the settings revision that authorized issuance. Cancellation retires an old key. Resuming within a due interval can reserve a new key without reviving the cancelled message. No network dispatch. A revised billing profile, observed tax drift or recovered membership voids future collection authority. Schedule changes require explicit approval for the displayed amount.
4. Expiry moves the journal to the original Free history. A verified decline or processor cancellation keeps the 24-hour default retry interval. Only an eligible default decline permits the authorized backup without that wait. Expiry before a handoff never resets the last actual attempt. No attempt starts at or beyond the three-day deadline. Billing status resolves unknown attempts. One payment per prior interval can succeed. For an on-time same-plan renewal keep the original calendar and paid counters. Later success starts a fresh calendar using capture time. Compare current and historical windows after restoring a backup.

### Claims and decisions

Suspension blocks new customer activity. An authorized staff reviewer may still decide a pending claim. Hold the member lock, then read the latest settings in a separate statement. Match the scoped pending claim, order, amount and current decision in the same transaction before restoring rights or retiring funds. A refund decision cannot reactivate the member or create a second payout.

The [history action](../../apps/portal/src/refund.tsx) and a private `#refund=<order UUID>` link request the same authenticated `return` view. A link supplies a locator only. It cannot file, reveal another payer's details, consent to an order or change the funding source. The browser removes the locator from the address. On a competing decision read the case again under the current session.

| State | Source of truth | Next permitted action |
| --- | --- | --- |
| Available | Paid order and verified capture instant | File strictly before 168 hours. A preview reserves nothing. |
| Filed | First explicit timely request retained in settings | Resolve usage and conflicting orders. Present the current amount and require a new confirmation before applying Free. No value remains after natural expiry. Review or withdraw the filing. |
| Pending | Confirmed amount, payment, basis, journal sequence and paid pause or protected lot | Keep the request, withdraw or obtain a decision under the current refund grant. Neither approval nor denial can dispose of an uncertain lot. |
| Withdrawn or denied | One journal restoration or release | No payout. Recompute the next quote from the restored plan and current date, applying independent revocations. |
| Approved | One closed case and retired term or returned lot | Keep the original return obligation separate from subsequent purchases. Dispatch at most once. |
| Submitted or failed | Durable dispatch claim and any returned reference | Query the same payment and original method. Keep the obligation open on missing or conflicting evidence. |
| Posted | Matching payment, method, amount, currency, reference and verified posting time | Compare against the processor statement and bank. Keep the original invoice. |

Staff select an assigned resource. [Finance](../../apps/api/src/checkout/finance.ts) checks the scoped decision with the staff policy and session locked. The platform owner or a holder of the relevant grant may act independently. A billing owner can withdraw but cannot approve. Corrections require trusted evidence of a specific charge and lot. Goodwill requires a separate reference and expires after 30 days unless changed at issue. Both use a scoped writer and preserve the original purchase history. A mandatory remedy, processor action, duplicate or chargeback creates a separate dispute for review. There is no automatic deduction or compensating charge.

A staff inspection requires an explicit reason and returns the saved snapshot on a matching retry while the assignment remains valid. A changed intent needs a new decision. Compare the inspected revision with the stored revision under lock, before maintenance in the same transaction. Revalidate amount, holds and eligibility against the updated state. A recorded refusal retires that decision. Keep the original decision ID for an unknown outcome. A reviewer with refund authority may dismiss a single external signal only against independent evidence that it had no financial effect. Preserve the original signal and decision at their observation times. Do not dismiss competing evidence, contradictory settlement or a legacy return without a matching case. For an inactive payer, keep outstanding return and reconciliation work separate from new spending.
