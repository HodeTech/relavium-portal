# Money, limits and funding

**Product Phase 2 · Build Phase 5 · 2026-12-19 · Design baseline**

For the isolated exercise see [charging and time](usage-ledger.md#charging-and-time) and the [P04 results](../roadmap/p04-evidence.md).

## Dimensions

| Quantity | Unit | Invariant |
| --- | --- | --- |
| Provider exposure | Internal cost at an effective deployment rate | Track confirmed usage, outstanding reservations and uncertain outcomes without overlap. |
| Customer deduction | USD at the applicable customer basis | Freeze the rule at admission. Distinguish individual or Team provider cost from the Enterprise published list basis. |
| Included capacity | Window-specific provider cost ceiling | Display percentages. One request affects every applicable window once. No transferable cash balance. |
| Cash movement | Original processor currency and settlement references | Keep USD customer principal separate from taxes, fees, settlement FX and display estimates. |
| Campaign budget | USD value promised on redemption | Distinct from provider costs and accounting contribution. |
| Postpaid exposure | Customer usage charges outstanding | Billing an accrued amount changes its classification once. It cannot double exposure. |

Keep exact quantities, currency, amount type, scale and tariff revision. Use scaled integers or exact decimals with exact fractions for divisions. Do not round a monthly share of a prepaid term before applying the [transfer formula](../analysis/private/product-decisions.md#25-value-transferred-at-an-immediate-upgrade). Under [K2](../decisions/0016-individual-pilot-policy.md) round only the final USD charge or refund to cents, ties to even unless reviewed merchant terms require a different rule. Preserve the exact basis and rounding difference. Display estimates never govern posting or admission. Reject any lossy conversion for a strict budget. Keep provider tax outside the automatic markup calculation pending written treatment of non-recoverable tax. Verify scale, tax basis and processor conversion at P00-06.

## Individual calendar

[K1](../decisions/0016-individual-pilot-policy.md) uses server time in UTC to the second. Include the start and exclude the end. Show local reset times with the zone. Start Free weeks and months at the first verified personal membership activation. A sign-in, new device, purchase or return to Free cannot recreate that anchor. Preserve Free history separately from the [paid clock during refund review](commerce.md#subscription-refund-review).

Derive monthly anniversaries from the original day and time of activation or subscription, including within an annual term. Clamp a missing day to month end, then restore it when available. Keep consecutive seven-day periods through ordinary renewal. The daily purchased limit resets at 00:00 UTC. The monthly automatic paid fallback limit resets at 00:00 UTC on the first day of the calendar month. Neither reset releases an uncertain hold.

## Individual admission

- Resolve plan and active term under [questions 7–15 and 23](../analysis/private/product-decisions.md#715-and-23-individual-plans-and-usage-windows). A missing window has no cap. Zero remaining means exhausted. Zero used can mean a full allowance. Keep weekly anchors through ordinary monthly resets. Use the [F17 boundary](#five-hour-boundary). Preserve annual monthly boundaries.
- Apply the [cost basis](../analysis/private/product-decisions.md#33-provider-budget-and-extra-usage-pricing) once. The subscription advantage is already in the approved amounts. Test the Plus five-hour ceiling without rounding to cents and the annual subscription with one month available.
- Select eligible included capacity first. For an exhausted applicable limit apply eligible promotional and goodwill grants together by expiry, then by issue time. Purchased lots follow oldest purchase first only with explicit spending permission. Under K3 break equal grant expiry and issue times, or equal purchase times, by the original durable posting order within that account. Preserve that order on replay. Refuse unresolved ties if the evidence is missing. Preserve per-source attribution through partial release, correction and report. Apply [Free off-list eligibility](../analysis/private/product-decisions.md#36-confirmation-for-models-outside-the-free-list) before choosing funds.
- Reserve against all applicable windows and sources atomically within the authoritative accounting boundary. Protect the entire authorized amount before sending. Hold unresolved exposure across day changes, grant expiry, account changes and restarts. A release returns only the unused rights still valid under the original source terms. Preserve original timing for correction review.
- When positive eligible included capacity cannot cover the authorized maximum, stop before dispatch. Offer a smaller request chosen by the customer or a wait. Do not combine included and balance funding or charge the whole call to a balance. A pending hold alone cannot establish exhaustion. Eligible grants and authorized purchases may still combine after confirmed exhaustion.

## Five-hour boundary

Use [F17 · Option B](../analysis/private/product-decisions.md#five-hour-window-start). Resolve the effective funding source at dispatch. For each eligible account and term, the first authorized dispatch against included usage opens a fixed interval from the server's send instant up to, but excluding, the instant five hours later. At expiry discard unused short capacity. Preserve the independent weekly and monthly counters until their own boundaries.

| Event on a fresh Free account (UTC) | Expected observation |
| --- | --- |
| Sign in, select a model, check usage, queue, reserve, refuse or cancel before send | No start. Release only holds proven unused. |
| 09:00 · send an off-list call from purchased funds | A successful call may complete onboarding. Included use remains 0% with no reset timestamp. |
| 11:30 · use BYOK | No change. Repeat separately with an eligible grant, promotion and paid fallback. None opens or renews the clock. |
| 13:55 · first included dispatch | Start once. All devices show the same 18:55 reset. No reset at 14:00. |
| 18:54:59 · dispatch against remaining included capacity, finish at 18:56 | Settle against the original window once. Completion does not open a new one. |
| 18:55 · no qualifying dispatch | Show 0% used and no countdown. If the next included send is 21:10, reset at 02:10 the next day. |
| Alternative boundary test · send exactly at 18:55 | Open a new interval ending 23:55. A queued call sent at the boundary uses the new interval. |

- **Concurrency.** Serialize the start and reservations across devices, agents, subagents and workflows. For 15 simultaneous Pro requests with peak capacity available, verify a single start and no overcommit. Revalidate holds crossing a boundary before sending. Never silently change the payer.
- **Failure.** Once sent, a failure, stream cancellation or lost response preserves the start. Clock state alone proves no usage. Keep uncertain exposure held and reconcile via [status lookup](inference.md). If sending itself is uncertain, retain the candidate time until evidence resolves it. A proven pre-send abort leaves no start. Reconnect cannot reopen a window or duplicate a posting.
- **Presentation.** Portal and CLI use the same authoritative state. Distinguish an absent window (Ultra and Max for the original short-window schedule, or the applicable [purchased release](commerce.md#approved-private-prices)), unstarted, active, exhausted and uncertain. Only a known active or exhausted interval has a reset countdown. Independent funding, a grant or a call funded outside the plan cannot start it. A known active interval can still show 0% used after a failed send. Closing the client does not pause it.
- **Plan transitions.** A successful upgrade starts a fresh term with an unopened applicable short window. [Refund restoration](commerce.md#subscription-refund-review) resumes the original paid state and remaining duration independently of any Free window opened during review.

## Independent controls

Use the [permission contract](service-contracts.md#spending-permissions) for updates, revocation and concurrent admission.

| Control | Counts | Reset or response |
| --- | --- | --- |
| Individual optional daily cap | Purchased consumption including automatic fallback | Approved daily boundary. Buying funds changes no spend counter. |
| Free paid fallback cap | Automatic paid alternatives only | Mandatory for fallback. Manual choice follows its own consent. |
| Auto-recharge cap | Automatic purchases | Manual top-ups stay available. Recharge permission is separate from spend. |
| [Platform safety policy](#daily-protection) | Account exposure and reviewed anomaly evidence | Target affected work and explain restoration. No hidden daily plan quota. |
| Free portfolio target | Included Free provider spending | Alert operations at the [monthly target](../analysis/private/product-decisions.md#82-monthly-free-budget-target). Keep enrollment and per-account rights unchanged. |

### Daily protection

**K6 · Individual pilot.** Before each send, evaluate daily provider exposure for the account across funding sources. Count confirmed cost by dispatch day plus all unresolved maximums once, including the proposed reservation. Keep pending exposure and active cases through rollover and recovery. Separately measure the implicated series using server-verified attempt identities, outcomes, timing and cost. Unrelated spending, a client label, high volume or a missing response alone cannot prove a loop.

1. Warn once per incident. Require repeated attempts, the series' own cost evidence and independent evidence of stalled progress before holding new sends for that series. Preserve unrelated work. Escalate to account-wide Access review only on corroborated spread or recurrence after intervention.
2. Show affected work, customer-visible exposure, reason, cancellation and support options without revealing procurement costs or content. Customer-visible exposure means settled customer spend and pending customer holds against the applicable cap. Show included consumption separately from charges. Keep status, reconciliation, revocation, unrelated accounts and BYOK available even when notifications fail.
3. Require an authorized platform operator to verify scope, current case and reason before reopening a suspended account. Distinguish a false alarm from a stopped loop. Clear matching unsent work for a stopped loop, reconcile prior sends and record the decision once. Reopening never resubmits work. Require explicit customer action and fresh admission to start again.

The [shared review](../roadmap/p00-reconciliation.md#owner-direction-for-r5-00) must resolve limits, evidence and enforcement before operational use. Preserve the existing daily protection requirement.

## Organization cases

[Team](../analysis/private/product-decisions.md#44-team-managed-pool-contributions) shares one pool. Member caps reserve no funds. Check remaining monthly, weekly and applicable optional limits together. Test a member with $17 remaining when the whole team has $10 left. Paid continuation requires shared weekly or monthly exhaustion and authorized funds. Member and short caps still apply.

[Enterprise](../analysis/private/product-decisions.md#59-enterprise-postpaid-usage-limits) defaults to prepaid. For approved credit, use the lesser remaining monthly budget and available credit after outstanding billed, accrued and reserved charges. Bound at zero. Partial payment changes outstanding credit only. Never release unpaid exposure on monthly reset. Verify suspension and reinstatement against every overdue balance.

## Enterprise prepayment

Under [decision 58](../analysis/private/product-decisions.md#58-enterprise-managed-usage-payment-terms) new organizations use prepaid Managed funds. Authorize the purchaser for one organization and verify the currency, order, amount and external settlement before crediting it once. Keep platform invoices, Team funds and personal assets separate. A top-up adds available funds. Recognize usage against settled work, independently of purchase timing.

Reserve the maximum charge against the organization's unheld balance across members. Keep uncertain attempts protected, settle once at the recorded list rate and release only unused amounts. Refuse a shortfall before dispatch. Reconcile opening balance plus confirmed funding and signed corrections less settled usage and verified reversals to closing available plus outstanding holds. Corrections reference the original organization, payment or posting and cannot exceed the verified difference. Isolate a disputed shortfall pending review.

Switch to credit only under separate approval. Bind prior holds, balances, unpaid invoices and corrections to their original mode. Reconcile before cutover and document any unspent balance disposition under approved terms. No automatic conversion, silent write-off, cross-owner recovery or retroactive change of payer.

Use the [commercial lifecycle](commerce.md) and [reconciliation procedure](../runbooks/reconciliation.md) for movement between states.
