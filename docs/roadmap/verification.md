# Pilot verification

**Product Phase 2 · Build Phase 5 · Test plan · 2026-12-19**

[Roadmap](README.md) · [Task register](tracking.md) · [Product coverage](decisions.md) · [Handoffs](handoffs.md)

Use the [numbered pilot walkthrough](../analysis/private/product-decisions.md#pilot-walkthrough-and-acceptance-checks) for all steps, variants and input data. The matching numbers below identify the primary tasks and the evidence to inspect. Examples are test fixtures. None of the scenarios has been run as part of planning.

## Development scope checks

These are review cases for [Option A](../decisions/0007-isolated-development.md). Run them when selecting a task and when changing environments. Keep the 48 pilot journeys and the additional release checks intact.

| Condition | Expected decision |
| --- | --- |
| P00-08 is Accepted and P00-07 is Planned. P01-01, R5-01 or C5-01 uses only private local resources. | Allow the isolated baseline. Missing, withdrawn or contradictory scope evidence holds that work. |
| A downstream task consumes a partial result. | Require a reviewed isolated `PASS` on the matching revision and input. Hold when absent or stale. Preserve the open full criterion on the producing row. |
| Commercial evidence is absent. A ledger or merchant test uses fake balances. | Allow local replay only. Hold a binding price without P00-06, provider qualification without P00-03 and merchant binding without P00-02. |
| A simulated path would contact external identity, payment, model or status services, read customer data or publish a candidate. | Stop before the effect. Require the relevant approvals and real integration review. A sandbox key or zero price changes nothing. |
| All three owner deliveries arrive but Product Phase 1, data controls, a shared decision, financial evidence or authority is missing. | Hold P00-07. An expired agreement or changed route also requires reassessment. |
| P00-07 passes and a local CLI demonstration succeeds. | Repeat with the approved integration. Hold P10-04 on missing integrated results. Keep purchase and public opening subject to P10-05 and P10-06 respectively. |

## Production design review

For [P01-05](p01-foundation.md#p01-05-prepare-operating-environments) trace every resource in [the approved Option B layout](../architecture/production.md) to a cost line. Remove each location in turn, including DNS, outgoing access and monitoring. Verify the path to a single writer and state exactly when spending stops. Use the [documented scenarios](../runbooks/production-readiness.md) to qualify the design. Environment evidence and [P10](p10-pilot-release.md) qualification remain outstanding.

## Recording a candidate

For [P10-04](p10-pilot-release.md#p10-04-verify-the-full-candidate), attach a dated results record to the [release tasks](tracking.md#p10). Record the three Managed repository revisions, the UptimeFinch candidate and signal contract revisions, deployed service versions, supported clients, public and account release identifiers, rate revision, locale, test clock, environment and reviewer. Use isolated test accounts and controlled events. Preserve the sequence where later scenarios depend on earlier payments or calls.

For **each** scenario record its number, expected and actual behavior, redacted evidence reference, reviewer, date and [verdict](../templates/evidence.md#verdicts) (`PASS`, `FAIL`, `BLOCKED` or `NOT RUN`). Separate simulations from live checks. Record any blocker against the owning task. Rerun affected cases after changes, preserving previous results. Keep production evidence for [P10-05](p10-pilot-release.md#p10-05-authorize-and-verify-live-checkout) separate and require explicit authority before live transactions.

## Connection, usage, payment and publication

| Scenario | Primary tasks | Evidence to inspect |
| ---: | --- | --- |
| 1 | [P02-01](p02-accounts.md#p02-01-create-and-recover-an-account), [P02-02](p02-accounts.md#p02-02-build-localized-onboarding), [P02-03](p02-accounts.md#p02-03-provide-device-approval), [R5-04](../../../Relavium/docs/roadmap/phases/phase-5-managed-inference.md#r5-04-connect-from-home-and-the-cli) | All three sign-in methods return to the same account. A local browser and a second device over SSH both require approval. Show Free and the connected device. |
| 2 | [R5-06](../../../Relavium/docs/roadmap/phases/phase-5-managed-inference.md#r5-06-offer-relavium-in-the-provider-picker), [R5-07](../../../Relavium/docs/roadmap/phases/phase-5-managed-inference.md#r5-07-read-the-account-catalog), [P03-05](p03-model-publication.md#p03-05-apply-eligibility-and-recommendations), [P05-07](p05-inference-gateway.md#p05-07-prove-the-first-managed-run) | Skip without changing BYOK or consuming usage. Compare the two recommendation sets across all plans and capture a Free stream with local tools. |
| 3 | [P08-01](p08-operations.md#p08-01-complete-the-customer-dashboard), [P04-06](p04-usage-ledger.md#p04-06-expose-account-limits-and-warnings), [R5-11](../../../Relavium/docs/roadmap/phases/phase-5-managed-inference.md#r5-11-show-limits-and-actions) | Run [F17](#f17-included-dispatch). Count the first call once and distinguish dashboard activation from window start. Compare applicable percentages, reset times, 80% and 100% notices, funding and available CLI actions across every tier. |
| 4 | [P06-04](p06-checkout.md#p06-04-activate-individual-subscriptions), [R5-07](../../../Relavium/docs/roadmap/phases/phase-5-managed-inference.md#r5-07-read-the-account-catalog) | Only confirmed checkout activates one paid term. Match the next admission to the chosen tier and preserve Free on failure or cancellation. |
| 5 | [P06-07](p06-checkout.md#p06-07-deliver-documents-and-payment-history), [P07-02](p07-subscription-lifecycle.md#p07-02-commit-or-schedule-a-plan-change), [P07-03](p07-subscription-lifecycle.md#p07-03-renew-and-recover-a-paid-term) | Match payment history, renewal and effective cancellation to the same term. |
| 6 | [C5-06](../../../relavium-catalog/docs/roadmap/phase-5-managed-inference.md#c5-06-deliver-candidates-to-portal), [P03-06](p03-model-publication.md#p03-06-compare-public-and-account-results), [R5-07](../../../Relavium/docs/roadmap/phases/phase-5-managed-inference.md#r5-07-read-the-account-catalog) | One private candidate becomes one approved offer across four readers. Verify unrelated providers and reject stale spend after withdrawal. |
| 7 | [P03-02](p03-model-publication.md#p03-02-separate-editing-from-approval), [C5-08](../../../relavium-catalog/docs/roadmap/phase-5-managed-inference.md#c5-08-handle-stale-views-and-corrections), [P03-06](p03-model-publication.md#p03-06-compare-public-and-account-results) | Publish a typo correction automatically. Keep 128K valid during review and compare 256K across readers only after approval. |
| 8 | [P08-03](p08-operations.md#p08-03-build-operational-views), [P07-07](p07-subscription-lifecycle.md#p07-07-reconcile-the-customer-lifecycle) | Match admin payment and revenue to checkout and preserve the original Free classification and single cost of the earlier call. |

## Access, corrections and spending

| Scenario | Primary tasks | Evidence to inspect |
| ---: | --- | --- |
| 9 | [P02-05](p02-accounts.md#p02-05-separate-staff-privileges) | Grant and revoke payment read access. Deny refund and subscription edits throughout. |
| 10 | [P07-05](p07-subscription-lifecycle.md#p07-05-settle-approved-and-external-refunds) | One authorized approver issues the calculated refund with a reason and cannot override policy. |
| 11 | [P07-06](p07-subscription-lifecycle.md#p07-06-correct-usage-and-issue-goodwill) | Repeated correction restores at most $2. Keep the $5 goodwill grant separate. Reject both operations under refund-only authority. |
| 12 | [P07-06](p07-subscription-lifecycle.md#p07-06-correct-usage-and-issue-goodwill), [P04-02](p04-usage-ledger.md#p04-02-create-auditable-funding-records) | Expire the unused portion of a later seven-day gift before a 30-day gift. Preserve purchased funds and corrections. |
| 13 | [P04-04](p04-usage-ledger.md#p04-04-select-eligible-funding-in-order), [P05-05](p05-inference-gateway.md#p05-05-constrain-fallback-and-abuse-response) | With Extra Usage off, use eligible goodwill, then stop before spending purchases or triggering recharge. Resume eligible included use. |
| 14 | [P04-04](p04-usage-ledger.md#p04-04-select-eligible-funding-in-order) | Verify goodwill balances of $10 and $3 by earliest expiry, then $8 and $5 on an expiry tie. Keep purchases untouched. |
| 15 | [P08-02](p08-operations.md#p08-02-explain-historical-usage) | Reconcile four funding sources to daily, model and period totals. Check optional token detail and absence of content, cost and margin. |
| 16 | [R5-12](../../../Relavium/docs/roadmap/phases/phase-5-managed-inference.md#r5-12-respect-paid-selection-and-explicit-return) | Exhaust Plus short and weekly windows. Return only after both recover, respecting the difference between default consent and opt-in. |
| 17 | [P04-04](p04-usage-ledger.md#p04-04-select-eligible-funding-in-order), [P06-05](p06-checkout.md#p06-05-accept-manual-top-ups) | A $10 daily cap stops purchased spending from $100 at $90. A top-up preserves the cap. Check other eligible sources and the uncapped case. |

## Devices, support and languages

| Scenario | Primary tasks | Evidence to inspect |
| ---: | --- | --- |
| 18 | [P02-04](p02-accounts.md#p02-04-manage-sessions-and-sharing-signals), [R5-05](../../../Relavium/docs/roadmap/phases/phase-5-managed-inference.md#r5-05-keep-sessions-in-host-custody) | Match email to device and activity. Disconnect one and then all. Preserve local work and BYOK. |
| 19 | [P05-02](p05-inference-gateway.md#p05-02-schedule-work-fairly), [P02-04](p02-accounts.md#p02-04-manage-sessions-and-sharing-signals) | Six Pro devices share one remaining allowance. With 20 running, queue the next request regardless of device. |
| 20 | [P02-04](p02-accounts.md#p02-04-manage-sessions-and-sharing-signals) | Device or IP changes alone cause no warning. Strong evidence leads to a warning before any further verification. |
| 21 | [P08-04](p08-operations.md#p08-04-unify-customer-support) | Compare Free and paid email and portal threads with and without linked records. Deny access across accounts. |
| 22 | [P08-04](p08-operations.md#p08-04-unify-customer-support), [P02-05](p02-accounts.md#p02-05-separate-staff-privileges) | Reassign a ticket and verify status and delivery. Keep notes private and restricted actions unavailable to the assignee. |
| 23 | [P08-05](p08-operations.md#p08-05-validate-language-accessibility-and-privacy) | Check English default and Turkish portal and email flows. Preserve prices, balances and limits on language changes. |

## Subscription recovery, refunds and checkout

| Scenario | Primary tasks | Evidence to inspect |
| ---: | --- | --- |
| 24 | [P07-03](p07-subscription-lifecycle.md#p07-03-renew-and-recover-a-paid-term) | Expire on April 10 with Free rights. Success on April 12 renews until May 12. Stop unsuccessful retries after three days. |
| 25 | [P07-03](p07-subscription-lifecycle.md#p07-03-renew-and-recover-a-paid-term), [P06-06](p06-checkout.md#p06-06-separate-saved-methods-and-automatic-purchases) | Pause recharge during retry. Preserve withdrawal of consent on success. Turn off recharge on final expiry without erasing funds. |
| 26 | [P07-04](p07-subscription-lifecycle.md#p07-04-open-a-voluntary-refund-request) | Day three and day eight differ. Count from successful payment and exclude upgrades. Verify the smaller value of $12 on the $20 calculation fixture. [Withdrawal](#f14-refund-withdrawal) cannot restart eligibility. |
| 27 | [P07-04](p07-subscription-lifecycle.md#p07-04-open-a-voluntary-refund-request), [P07-05](p07-subscription-lifecycle.md#p07-05-settle-approved-and-external-refunds) | Preview leaves the plan intact. Freeze $16 at confirmation. Withdrawal or denial restores 24 days and 90% even after review delay. Run all [F14 outcomes](#f14-refund-withdrawal). |
| 28 | [P07-04](p07-subscription-lifecycle.md#p07-04-open-a-voluntary-refund-request), [P08-04](p08-operations.md#p08-04-unify-customer-support) | History and support links show the same calculation. Only confirmation changes access. Require approval for payout. Race [withdrawal and approval](#f14-refund-withdrawal) across both routes. Compare case identity and a late merchant receipt. |
| 29 | [P06-07](p06-checkout.md#p06-07-deliver-documents-and-payment-history) | Match subscription and top-up documents across history, download and email by amount and transaction. |
| 30 | [P06-02](p06-checkout.md#p06-02-define-the-billing-profile-and-prices), [P06-07](p06-checkout.md#p06-07-deliver-documents-and-payment-history) | One active billing recipient per account. A business profile changes future invoice identity while individual permissions stay intact. |
| 31 | [P06-02](p06-checkout.md#p06-02-define-the-billing-profile-and-prices), [P08-05](p08-operations.md#p08-05-validate-language-accessibility-and-privacy) | Show approximate value and bank rate explanation by pointer, keyboard and touch. Change the quote and preserve USD charge and credited amount. |
| 32 | [P06-02](p06-checkout.md#p06-02-define-the-billing-profile-and-prices) | Suggest EUR for Germany in Turkish. Keep the TRY override after switching to English and continue charging USD. |
| 33 | [P06-06](p06-checkout.md#p06-06-separate-saved-methods-and-automatic-purchases) | One shared default method for renewal and authorized recharge. Changing it cannot enable automatic purchases. |
| 34 | [P06-06](p06-checkout.md#p06-06-separate-saved-methods-and-automatic-purchases), [P07-03](p07-subscription-lifecycle.md#p07-03-renew-and-recover-a-paid-term) | Use a backup only for an authorized renewal. Stop retries after success, keep the original deadline on failure and never try it for top-ups. |
| 35 | [P07-03](p07-subscription-lifecycle.md#p07-03-renew-and-recover-a-paid-term) | For June 30 check June 27 monthly and May 31 and June 23 annual messages in both languages. Verify the expected USD amount, plan, local renewal date and authenticated management destination. Suppress future reminders on cancellation. |

## Campaigns and credit

| Scenario | Primary tasks | Evidence to inspect |
| ---: | --- | --- |
| 36 | [P09-01](p09-campaigns.md#p09-01-define-campaign-terms), [P09-04](p09-campaigns.md#p09-04-apply-credits-at-the-correct-rate) | Compare $16 first-month Plus, $20 renewal and unaffected annual checkout with a separate $5 grant. |
| 37 | [P09-03](p09-campaigns.md#p09-03-redeem-atomically) | Race the last redemption, leaving $6 of $10. Reject a $10 discount against $4 without consuming a slot. Keep regular checkout available. |
| 38 | [P09-03](p09-campaigns.md#p09-03-redeem-atomically) | Require mutual opt-in for one discount and one grant. Reject same-type pairs. Verify $4 and $5 independently deducted from campaign budgets. |
| 39 | [P09-02](p09-campaigns.md#p09-02-target-and-distribute-codes), [P09-03](p09-campaigns.md#p09-03-redeem-atomically) | Compare per-account limits of one, three and unlimited. Enforce aggregate limits in every case. |
| 40 | [P09-02](p09-campaigns.md#p09-02-target-and-distribute-codes) | Verify former subscriber and named-account restrictions. Rejections leave all counts and funds unchanged. |
| 41 | [P09-02](p09-campaigns.md#p09-02-target-and-distribute-codes) | Compare shared and personal codes, audience and per-account reuse. Reject another account’s personal code. |
| 42 | [P09-02](p09-campaigns.md#p09-02-target-and-distribute-codes) | Compare listed, emailed and unlisted codes. Require both eligibility and email opt-in for promotion delivery. |
| 43 | [P09-05](p09-campaigns.md#p09-05-warn-and-report-contribution) | Two redemptions yield one subscription and one $16 payment. Reconcile $9 contribution, then $7 after a $2 refund. |
| 44 | [P09-05](p09-campaigns.md#p09-05-warn-and-report-contribution) | Record $500 outside the promotion budget. Reconcile $1,400 before expenses and $900 after. |
| 45 | [P09-05](p09-campaigns.md#p09-05-warn-and-report-contribution) | Show the negative $0.50 estimate. Dismissal leaves the campaign unpublished. Acknowledgment preserves both caps. |
| 46 | [P09-04](p09-campaigns.md#p09-04-apply-credits-at-the-correct-rate) | December 25 grants expire January 24 and January 1 independently of the December 31 campaign close. |
| 47 | [P09-04](p09-campaigns.md#p09-04-apply-credits-at-the-correct-rate), [P04-04](p04-usage-ledger.md#p04-04-select-eligible-funding-in-order) | Reverse promotional and goodwill expiry order and test equal dates. Verify source attribution and no purchased debit. |
| 48 | [P09-04](p09-campaigns.md#p09-04-apply-credits-at-the-correct-rate), [P08-02](p08-operations.md#p08-02-explain-historical-usage) | For each source, $5 of provider cost deducts $12 from that balance alone. The customer sees only the applicable deduction. |

## Approved product amendments

The product owner approved Option B for F14 and F17 on 2026-12-19. These are variants of the existing 48 journeys. P00-06 checks calculation examples. Each owning task verifies its own scope, then P10-04 compares the integrated results. Record each variant separately with its clock, case or request reference, funding source and observed outcome.

### F14 refund withdrawal

For scenarios 26–28 use the [approved rule](../analysis/private/product-decisions.md#refund-withdrawal-and-plan-changes) and [financial fixtures](../reference/commerce.md#f14-acceptance-examples).

| Variant | Expected observation |
| --- | --- |
| Wait or keep the request | Open history and support simultaneously. Confirm once. Verify Free access, independent funds, manual top-up and BYOK. Browsing Pro or keeping the request leaves it pending without charging. Paused automation stays silent. |
| Withdraw | Show the estimate and explain restoration. Explicit withdrawal restores the paid snapshot once. Verify the original filing deadline on either side of day seven. Replaying withdrawal cannot extend the term or grant a new refund window. |
| New purchase | With no further paid time or usage, show $34 for the immediate upgrade. Require a fresh quote after a change and a separate payment action. On failure retain Plus. On success start Pro with fresh applicable windows. A lost reply calls for lookup. |
| Staff decision | Denial restores the same rights as withdrawal. Approval leaves Free and a single $16 payout obligation. Refuse withdrawal thereafter. Once isolated, the payout may still be posting when the customer confirms a separate $50 order. |
| Competing actions | Exercise withdrawal first and approval first, a stale support link, another account, a duplicate callback and an earlier order succeeding late. Expect one terminal decision, one economic outcome, current views and no automatic collection. Verify the same protection on denial. |
| Restoration across clocks | Confirm with two hours left on the paid short window and one day on the weekly window. Use Free and independent funds during two review days. On withdrawal or denial restore both remaining durations and the original counters. Preserve independent spend, disabled permissions and cancellations. Repeat with an unopened paid window. |
| Repricing | Run monthly time-limited and usage-limited cases, a later confirmation and the annual upgrade. Preserve the original service-month denominator and all unstarted months. Check final rounding and that transferred value is never also refunded. |

### F17 included dispatch

For scenario 3 use the [approved rule](../analysis/private/product-decisions.md#five-hour-window-start) and [controlled clock](../reference/money-and-entitlements.md#five-hour-boundary).

| Variant | Expected observation |
| --- | --- |
| Before eligible send | Sign in, select, query, wait, reserve and cancel or refuse before send. No countdown or deduction. Verify 0% used on applicable idle windows. Omit absent limits on Ultra and Max. |
| Funding | A successful 09:00 off-list prepaid call on Free may open the dashboard. BYOK at 11:30 leaves the short clock idle. The 13:55 included send sets the 18:55 reset. Verify eligible grants, promotions and paid fallback separately. |
| Concurrency | At available peak capacity send 15 Pro calls from concurrent agents across devices. Include a subagent and workflow. Expect one shared start, sufficient protected capacity and one settlement per funded operation. |
| Boundary | Test one instant before expiry, exactly at expiry and after an idle gap. Keep a late completion on the prior interval. App closure does not pause time. A short reset changes no weekly or monthly usage. |
| Failure | Send an included call, then interrupt or fail it. Preserve the start even without a first successful response. With confirmed zero usage show 0% used and the active reset time. Settle only supported usage. For uncertain delivery retain evidence and exposure, look up status and never replay on reconnect. |
| Clients | Compare the same term and server clock across CLI and Portal, including warnings, localization, exhausted versus idle, unavailable data and a [restored paid term](#f14-refund-withdrawal). A new plan waits for its own first qualifying send. |

### Individual pilot policy checks

**2026-12-23 · Expected results for [K1–K6](../decisions/0016-individual-pilot-policy.md).** Preserve the 48 journey numbers. Record actual results separately. P00-06 requires written financial examples. Repeat relevant checks with the approved merchant at P06-01 after P00-07. The [P04 comparison](p04-evidence.md#owner-policy-comparison) records the earlier behavior. The [follow-up](p04-evidence.md#policy-application) distinguishes verified local results from remaining commercial and operational checks.

| Scope | Input and required outcome |
| --- | --- |
| K1 · P04-03 | Create an identity before verified activation. Anchor Free only at activation. January 31 at the same UTC second leads to February 28 in 2027 or 29 in 2028, then March 31. A second device and local daylight saving changes leave resets intact. Compare one second before and at each boundary. Repeat F14 and F17 above. |
| K2 · P04-01 | At an illustrative $0.12 per million units, one unit costs 0.12 provider micro-USD. At 2.40× the customer amount is 28.8 client micro-cents. Preserve the fraction or reject the incompatible representation. Under half-even rounding $10.005 becomes $10.00 and $10.015 becomes $10.02 at final cash posting. Reconcile tax, fees and rounding differences separately. |
| K3 · P04-04 | With $0.03 included room and a $0.05 provider maximum, refuse the original request without a debit. After confirmed exhaustion $0.02 of grants and $0.10 of authorized purchases may cover $0.12. With $0.09 purchased room, refuse atomically. Replay equal timestamps in original posting order across restore and duplicate delivery. |
| K4 · P07-01 and P07-02 | At half time and 80% monthly rights left, $16 paid transfers $8 toward a $50 term. Collect $42. An immediate unused upgrade to $100 costs $50. In the annual F14 case, schedule a switch to monthly Pro at term end. Preserve the annual term. For a $50 quote, a transferable $50 leaves $0 due and a hypothetical immediate $196.66… transfer leaves −$146.66… due. Refuse both unsupported orders. |
| K5 · P06-05, P07-04 and P07-05 | Check $4.99, $5, $200 and $200.01 against written bounds. File one second before 168 hours with $8 held on a $20 purchase. Preserve the claim across the deadline. Verify full release, partial use and unresolved outcomes separately. A new filing at 168 hours falls outside the voluntary interval. On confirmed $2 use, retain $18 and decline the voluntary top-up refund. Check subscription reconfirmation, withdrawal and approval races independently. |
| K6 · P04-08 and P05-02 | Compare legitimate Max work, non-progress, a single expensive call, a lost response, multiple devices and midnight rollover. Add $0.0297 unrelated cost to three $0.0001 calls. The account exposure rises to $0.03 while the series cost stays at $0.0003. R5-00 and P05-02 must still demonstrate independent series evidence, isolation of affected work, rejection of stale operator actions and recovery without replay. P04 exercises an account-wide pause in a synthetic profile. |

**K6 experiments only.** Replay the same labeled synthetic series with at least five distinct attempts and $0.25 series exposure in 60 seconds, then at least ten and $1 in 120 seconds. Require independent evidence of non-progress in both. Compare decisions without enforcing them. Vary one factor at a time. Measure false holds per legitimate series, misses per confirmed loop, delay, additional cost and operator time. Return results to [R5-00](p00-reconciliation.md#owner-direction-for-r5-00). Neither experiment nor the account-wide test fixture sets a live threshold.

### Checkout financial checks

For [P00-06](p00-entry-conditions.md#p00-06-settle-financial-edge-cases), obtain written examples per supported market. Compare the [private checkout assumptions](../reference/commerce.md#isolated-checkout) with seller and merchant terms before relying on them. Repeat on the approved sandbox after P00-07.

| Scope | Input and required comparison |
| --- | --- |
| P06-02 and P06-07 · Recipient, FX and tax | Compare personal and business profiles, zero and positive tax, rounding and a changed recipient. Change country, language, display currency and exchange rate independently. Confirm the rate source, timestamp and expiry. Only the USD amount is charged. Retain the original invoice recipient and reconcile the tax, fee and payout. |
| P06-03 through P06-05 · Time | Delay a payment notification across UTC month-end. Identify the authoritative capture timestamp for the 168-hour filing window, purchase ordering and automatic cap. Distinguish capture, journal posting, start of service and next renewal. Confirm a full paid term with the issuer even when activation was delayed. |
| P06-06 · Automatic consent | With a $2 threshold, compare a temporary hold with a settled balance falling from $2.01 to $2.00. Verify one trigger and rearming only above the threshold. Changing the default method invalidates an open draft. Confirm how an already authorized rule follows the shared default. Require fresh consent after a tax change, including a return to the prior rate. A renewal backup cannot fund a top-up. |
| P06-06 · Monthly exposure | With illustrative 20% tax, a $5 load adds $5 principal and uses $6 of gross headroom. Test $5.99 and $6 available. Carry pending exposure across the UTC reset, then count the confirmed amount once in the capture month. Reconcile declines and permission changes during handoff. |

## Additional release checks

These checks cover failure paths that a successful walkthrough cannot establish. Use the same candidate and evidence format.

| Check | Tasks | Required result |
| --- | --- | --- |
| A · Concurrent spending | [P04-05](p04-usage-ledger.md#p04-05-reserve-and-settle-once), [P05-03](p05-inference-gateway.md#p05-03-stream-and-finish-requests), [R5-09](../../../Relavium/docs/roadmap/phases/phase-5-managed-inference.md#r5-09-handle-interruption-and-replay) | Race the last eligible amount from two gateways, disconnect after dispatch, lose cache state and replay settlement. Reconcile a single logical charge. Quarantine ambiguous outcomes. |
| B · Time and money | [P00-06](p00-entry-conditions.md#p00-06-settle-financial-edge-cases), [P07-01](p07-subscription-lifecycle.md#p07-01-preview-a-transfer-of-paid-value), [P07-02](p07-subscription-lifecycle.md#p07-02-commit-or-schedule-a-plan-change) | Simulate month-end, leap day, short windows crossing renewal, annual prepayment, successive upgrades and a concurrent reservation. Recalculate both residual values. Verify the new term and the unchanged plan on failed payment. |
| C · Replay and restore | [P06-03](p06-checkout.md#p06-03-process-payment-outcomes-once), [P07-07](p07-subscription-lifecycle.md#p07-07-reconcile-the-customer-lifecycle), [P10-03](p10-pilot-release.md#p10-03-prove-recovery-and-operating-readiness) | Deliver payment events late, twice and out of order across recovery. Compare restored postings to independent processor and usage records before reopening writes. |
| D · Compatibility | [R5-14](../../../Relavium/docs/roadmap/phases/phase-5-managed-inference.md#r5-14-prepare-release-and-rollback), [C5-09](../../../relavium-catalog/docs/roadmap/phase-5-managed-inference.md#c5-09-rehearse-publication-and-recovery), [P03-06](p03-model-publication.md#p03-06-compare-public-and-account-results) | Mix current and old client, publication and service versions. Interrupt delivery during withdrawal. Preserve the supported BYOK paths and prevent unauthorized dispatch even after rollback. |
| E · Consent and isolation | [P02-05](p02-accounts.md#p02-05-separate-staff-privileges), [P05-05](p05-inference-gateway.md#p05-05-constrain-fallback-and-abuse-response), [P08-05](p08-operations.md#p08-05-validate-language-accessibility-and-privacy), [R5-10](../../../Relavium/docs/roadmap/phases/phase-5-managed-inference.md#r5-10-preserve-local-execution-and-media) | Check account separation, inaccessible records, unapproved fallback, unsupported media, missing usage, log redaction and keyboard paths. Never allow a denied operation to spend funds. |
| F · Cost and capacity | [P04-07](p04-usage-ledger.md#p04-07-track-free-costs-and-exceptions), [P10-01](p10-pilot-release.md#p10-01-qualify-model-recommendations), [P10-02](p10-pilot-release.md#p10-02-measure-capacity-and-cost) | Exceed the Free alert target, repeat admission with one gateway unavailable, measure queueing and compare estimates with actual per-route costs. Keep public registration available. |
| G · Recovery authority | [P10-03](p10-pilot-release.md#p10-03-prove-recovery-and-operating-readiness), [P10-04](p10-pilot-release.md#p10-04-verify-the-full-candidate) | Rehearse provider suspension, partial rollout, database recovery and a failed reversal. Name the operator, impacted accounts, safe resumption criteria and remaining exposure. |
| H · Public status | [P10-02](p10-pilot-release.md#p10-02-measure-capacity-and-cost), [P10-03](p10-pilot-release.md#p10-03-prove-recovery-and-operating-readiness), [P10-04](p10-pilot-release.md#p10-04-verify-the-full-candidate) | Verify the [UptimeFinch cases](#uptimefinch-acceptance) with both teams. Preserve the 48 numbered journeys. |
| I · Product email | P02, P06–P10 | Record the [HodeConnect checks](#hodeconnect-acceptance) for each required message family. |

### HodeConnect acceptance

Use the [M4f delivery matrix](hodeconnect-delivery.md#m4f-delivery-matrix). For each isolated application prove exact sender selection, policy, classification, separate credentials and cancellation. Exercise the shared client against lost acknowledgements and mailbox counts on identity, day-eight gaps and post-retention uncertainty on device, and quota changes and late evidence without a new revision on billing. Qualify each deployed binding separately. Count messages in the synthetic mailbox. Retest after a producer merge changes the pinned SHA. The P08 support simulation remains independent of these results.

Apply the [mail profile](../reference/hodeconnect.md) by purpose. Compare the [paired evidence](hodeconnect-delivery.md) with the approved sender, content revision, scope and release controls. Use synthetic, local evidence first. Require separate integrated verdicts on approved matching revisions for every required path before P10-04. No email integration is qualified by a fixture or a provider test alone.

| Check | Required evidence |
| --- | --- |
| Mail 1 · P02 · journeys 1, 18, 20, 23 | English and Turkish sign-in, replacement, expiry, independent recovery, connected and disconnected device notices. No approval by email state. Reject wrong application, account or language. Simulate delayed and reordered delivery and repeat after restore. |
| Mail 2 · P06 and P07 · journeys 24, 26–29, 35 | Replay each [checkout notice](../reference/hodeconnect.md#checkout-notices) after a lost acknowledgement. Verify one authorized recipient and one sender, the exact destination and a fresh document check. Match expected USD renewal amounts and reminder dates. Exercise cancellation, refund hold, failed renewal, revoked document access and overlap with mandatory merchant mail. Record the chosen [dispatch control](../reference/hodeconnect.md). After HodeConnect accepts a renewal notice, revoke the recipient's billing authority while release is pending. Verify that the notice never reaches the delivery provider. |
| Mail 3 · P08 · journeys 21–23 | Match both reply directions to the same authorized ticket. Reject a forged sender, an unrelated owner, an unsafe attachment and a duplicate inbound event. No internal notes in customer messages. |
| Mail 4 · P09 · journey 42 | Exercise every visibility mode. Withdraw consent during a wave. Verify suppression before handoff, independent subscriber preferences and no impact on code delivery. |
| Mail 5 · P10-02/03/04 | Measure peak queue delay against code lifetime, quotas, per-application cost and non-email paging. Exercise a lost 202, duplicate key, changed body, stale event, expired cursor, bounce, complaint, cancellation race, unknown outcome and a send-disabled restore. No direct supplier fallback. |

### UptimeFinch acceptance

Use the [Portal profile](../reference/uptimefinch.md) and [parallel handoff](handoffs.md#uptimefinch-in-parallel). Compare the [UptimeFinch reproducibility cases](../../../UptimeFinch/docs/reference/examples.md) with the local expectations below. Record a separate verdict per case and environment, using the candidate fixture, measurement policy, mapping, exporter and consumer revisions. Until P10 use an isolated receiver. At P10 compare both real implementations in a controlled environment. If a required joint result is unavailable, follow the [handoff escalation](handoffs.md#uptimefinch-in-parallel). Keep live readback separate.

| Case and owner | Exercise | Required evidence |
| --- | --- | --- |
| H1 · P10-02 · Measurement | In 43,200 minutes, simulate 10 gateway minutes and 40 provider minutes, first disjoint, then overlapping by five. | Gateway loses 10 in both cases. Affected route loses 50 then 45. Other healthy routes affected by that gateway lose only 10. The 99.9% internal target allows 43 min 12 s in this example and creates no customer promise. Distinguish unknown minutes from downtime and report coverage. |
| H2 · P10-02 · Gateway | Replay the family example below. Interrupt a separate stream after first output, reconnect, then look up its status. Exercise an account limit and upstream throttling separately. | The interrupted attempt has one failure and zero completions. Compare the [mixed bucket](../reference/uptimefinch.md#example-for-joint-review) to the reader's denominator. No extra dispatch or settlement follows from telemetry. Personal limits do not count as downtime. Upstream capacity problems affect only the relevant routes. |
| H3 · P10-02 · Platform | Compare an explicit empty interval, silence, delayed data, identical replay, conflicting duplicates, revoked credentials, an old reader and a withdrawn mapping. | Preserve bucket identity and distinct attempt counts. Missing coverage stays visible. Neither silence nor insufficient samples establish success. Explicit zero traffic with no other evidence gives unknown route health. A measured outage of a required gateway still counts on its dependent route. Reject incompatible input, prevent stale overrides and verify rollback. |
| H4 · P10-02 · Operations | Compare 50, 150 and 300 streams with normal and reduced gateway capacity. Saturate the export buffer. Compare current probe count, region count, retention, alerts and costs against the [study](../pilot-launch-review.md#uptimefinch). | Record export overhead, sample loss, approval of thresholds and per-environment costs. Regular checks incur no customer charges. Exhaust a simulated paid test cap and stop only synthetic calls. |
| H5 · P10-03 · Incident lead | Disable both primary hosting and Portal login. Use an independent responder identity. Repeat with a failed public domain, then with delayed email. | Record separate timestamps for detection, authorized update, independent read, fallback and receipt by test subscribers. Verify recovery without inventing healthy history or issuing duplicate notices. |
| H6 · P10-03 · Platform | Unplug UptimeFinch while Portal operates. Restore it with delayed observations. | Confirm sign-in, BYOK, Managed streaming, checkout and reconciliation retain their normal behavior. Internal monitoring persists. No payment, request or publication is replayed to repair a gap. |
| H7 · P10-04 · Release reviewer | Compare agreed labels to the final active offers. Check inaccessible entry points, stale catalog data, delayed billing, pending media, maintenance, a correction, subscription and opt-out during retry. | Compare EN/TR copy and accessible public views with the public API. Check freshness, real history coverage and scoped delivery. No private route data, account records, support notes or other HodeTech product data appear. A support user cannot publish. Verify an expired page shows uncertainty, a missing projection supplies a safe fallback and an unknown hostname exposes no other product. |

**Synthetic family example for H2.** Under the v0.1 handoff's illustrative policy, observe a reachable gateway from two independent locations each minute. In both 10:00 and 10:01 UTC buckets family A fails 20 of 20 attempts upstream while B completes 20 of 20. After the second finalized bucket show A unavailable, B and gateway operational. Notify only the approved A audience after editorial approval. Three clean finalized buckets with 20 successes out of 20 per family each minute from 10:02 through 10:04 allow recovery. Record a separate resolution. These thresholds exercise the example and remain subject to measurement approval.

**After candidate approval.** At P10-06 read the authorized production page and the fallback independently without creating an incident. At P10-07 compare observed delays, scope and costs with the qualified baseline. Record a new verdict if the deployed profile differs.

## Review regressions

Include each [F01–F23 check](review-actions.md) due at this milestone. For F14 and F17 attach the [approved variants](#approved-product-amendments) with their observed results. For F15 revoke each consent with a queued request and check daily and monthly exposure. For F16 verify evidence order. For F18 compare an unknown result with a proven safe failure and separately authorized replacement. Record a separate verdict or link an existing result for exactly the same case and revision. Keep later commercial and cloud exercises in their own scope.

F19–F21 belong to Enterprise qualification and its pricing workbook. F22 and F23 concern the development and evidence procedures. Their planning results confer no runtime approval.

## Release decision

Hold the affected release on a missing result, unresolved permission, unexplained financial difference, data exposure, unsafe rollback or material disagreement between readers. Link the decision to [P10-04](p10-pilot-release.md#p10-04-verify-the-full-candidate), with separate records for the live check and [P10-06](p10-pilot-release.md#p10-06-open-the-public-pilot). Repeat the public account path against the released versions. Use [P10-07](p10-pilot-release.md#p10-07-review-the-first-operating-period) to review the first settlement period. Team, Enterprise and additional hosts each require their own later evidence.
