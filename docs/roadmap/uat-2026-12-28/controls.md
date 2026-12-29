# Supplement and regression scripts

[Plan](README.md) · [Verification](../verification.md) · [Review actions](../review-actions.md)

Run the conditions below against the [journey states](journeys.md). Retain the original owner's inputs and record each result independently. The H and I rows also require every status and mail subcase. F19 and F21 belong to the commercial review. F20 checks the controls plan now and actual Enterprise coverage later. F10 covers ownership now and cloud execution only at P13. Apply F07 to the current milestone. F22 and F23 concern process evidence.

## Release supplements

| ID | Scope | Procedure and expected result |
| --- | --- | --- |
| A | Concurrent spending · P04-05, P05-03, R5-09 | Race the last eligible amount from two gateways, disconnect after dispatch, lose cache state and replay settlement. Reconcile a single logical charge. Quarantine ambiguous outcomes. |
| B | Time and money · P00-06, P07-01, P07-02 | Simulate month-end, leap day, short windows crossing renewal, annual prepayment, successive upgrades and a concurrent reservation. Recalculate both residual values. Verify the new term and the unchanged plan on failed payment. |
| C | Replay and restore · P06-03, P07-07, P10-03 | Deliver payment events late, twice and out of order across recovery. Compare restored postings to independent processor and usage records before reopening writes. |
| D | Compatibility · R5-14, C5-09, P03-06 | Mix current and old client, publication and service versions. Interrupt delivery during withdrawal. Preserve the supported BYOK paths and prevent unauthorized dispatch even after rollback. |
| E | Consent and isolation · P02-05, P05-05, P08-05, R5-10 | Check account separation, inaccessible records, unapproved fallback, unsupported media, missing usage, log redaction and keyboard paths. Never allow a denied operation to spend funds. |
| F | Cost and capacity · P04-07, P10-01, P10-02 | Exceed the Free alert target, repeat admission with one gateway unavailable, measure queueing and compare estimates with actual per-route costs. Keep public registration available. |
| G | Recovery authority · P10-03, P10-04 | Rehearse provider suspension, partial rollout, database recovery and a failed reversal. Name the operator, impacted accounts, safe resumption criteria and remaining exposure. |
| H | Public status · P10-02, P10-03, P10-04 | Verify the UptimeFinch cases with both teams. Preserve the 48 numbered journeys. |
| I | Product email · P02, P06–P10 | Record the HodeConnect checks for each required message family. |

## J26–28 · refund paths

| ID | Scope | Procedure and expected result |
| --- | --- | --- |
| F14.1 | Wait or keep the request | Open history and support simultaneously. Confirm once. Verify Free access, independent funds, manual top-up and BYOK. Browsing Pro or keeping the request leaves it pending without charging. Paused automation stays silent. |
| F14.2 | Withdraw | Show the estimate and explain restoration. Explicit withdrawal restores the paid snapshot once. Verify the original filing deadline on either side of day seven. Replaying withdrawal cannot extend the term or grant a new refund window. |
| F14.3 | New purchase | With no further paid time or usage, show $34 for the immediate upgrade. Require a fresh quote after a change and a separate payment action. On failure retain Plus. On success start Pro with fresh applicable windows. A lost reply calls for lookup. |
| F14.4 | Staff decision | Denial restores the same rights as withdrawal. Approval leaves Free and a single $16 payout obligation. Refuse withdrawal thereafter. Once isolated, the payout may still be posting when the customer confirms a separate $50 order. |
| F14.5 | Competing actions | Exercise withdrawal first and approval first, a stale support link, another account, a duplicate callback and an earlier order succeeding late. Expect one terminal decision, one economic outcome, current views and no automatic collection. Verify the same protection on denial. |
| F14.6 | Restoration across clocks | Confirm with two hours left on the paid short window and one day on the weekly window. Use Free and independent funds during two review days. On withdrawal or denial restore both remaining durations and the original counters. Preserve independent spend, disabled permissions and cancellations. Repeat with an unopened paid window. |
| F14.7 | Repricing | Run monthly time-limited and usage-limited cases, a later confirmation and the annual upgrade. Preserve the original service-month denominator and all unstarted months. Check final rounding and that transferred value is never also refunded. |

## J03 · clocks

| ID | Scope | Procedure and expected result |
| --- | --- | --- |
| F17.1 | Before eligible send | Sign in, select, query, wait, reserve and cancel or refuse before send. No countdown or deduction. Verify 0% used on applicable idle windows. Omit absent limits on Ultra and Max. |
| F17.2 | Funding | A successful 09:00 off-list prepaid call on Free may open the dashboard. BYOK at 11:30 leaves the short clock idle. The 13:55 included send sets the 18:55 reset. Verify eligible grants, promotions and paid fallback separately. |
| F17.3 | Concurrency | At available peak capacity send 15 Pro calls from concurrent agents across devices. Include a subagent and workflow. Expect one shared start, sufficient protected capacity and one settlement per funded operation. |
| F17.4 | Boundary | Test one instant before expiry, exactly at expiry and after an idle gap. Keep a late completion on the prior interval. App closure does not pause time. A short reset changes no weekly or monthly usage. |
| F17.5 | Failure | Send an included call, then interrupt or fail it. Preserve the start even without a first successful response. With confirmed zero usage show 0% used and the active reset time. Settle only supported usage. For uncertain delivery retain evidence and exposure, look up status and never replay on reconnect. |
| F17.6 | Clients | Compare the same term and server clock across CLI and Portal, including warnings, localization, exhausted versus idle, unavailable data and a restored paid term. A new plan waits for its own first qualifying send. |

## Checkout boundaries

| ID | Scope | Procedure and expected result |
| --- | --- | --- |
| B.1 | P06-02 and P06-07 · Recipient, FX and tax | Compare personal and business profiles, zero and positive tax, rounding and a changed recipient. Change country, language, display currency and exchange rate independently. Confirm the rate source, timestamp and expiry. Only the USD amount is charged. Retain the original invoice recipient and reconcile the tax, fee and payout. |
| B.2 | P06-03 through P06-05 · Time | Delay a payment notification across UTC month-end. Identify the authoritative capture timestamp for the 168-hour filing window, purchase ordering and automatic cap. Distinguish capture, journal posting, start of service and next renewal. Confirm a full paid term with the issuer even when activation was delayed. |
| B.3 | P06-06 · Automatic consent | With a $2 threshold, compare a temporary hold with a settled balance falling from $2.01 to $2.00. Verify one trigger and rearming only above the threshold. Changing the default method invalidates an open draft. Confirm how an already authorized rule follows the shared default. Require fresh consent after a tax change, including a return to the prior rate. A renewal backup cannot fund a top-up. |
| B.4 | P06-06 · Monthly exposure | With illustrative 20% tax, a $5 load adds $5 principal and uses $6 of gross headroom. Test $5.99 and $6 available. Carry pending exposure across the UTC reset, then count the confirmed amount once in the capture month. Reconcile declines and permission changes during handoff. |

## Authority decisions

| ID | Scope | Procedure and expected result |
| --- | --- | --- |
| S.1 | P00-08 is Accepted and P00-07 is Planned. P01-01, R5-01 or C5-01 uses only private local resources. | Allow the isolated baseline. Missing, withdrawn or contradictory scope evidence holds that work. |
| S.2 | A downstream task consumes a partial result. | Require a reviewed isolated `PASS` on the matching revision and input. Hold when absent or stale. Preserve the open full criterion on the producing row. |
| S.3 | Commercial evidence is absent. A ledger or merchant test uses fake balances. | Allow local replay only. Hold a binding price without P00-06, provider qualification without P00-03 and merchant binding without P00-02. |
| S.4 | A simulated path would contact external identity, payment, model or status services, read customer data or publish a candidate. | Stop before the effect. Require the relevant approvals and real integration review. A sandbox key or zero price changes nothing. |
| S.5 | All three owner deliveries arrive but Product Phase 1, data controls, a shared decision, financial evidence or authority is missing. | Hold P00-07. An expired agreement or changed route also requires reassessment. |
| S.6 | P00-07 passes and a local CLI demonstration succeeds. | Repeat with the approved integration. Hold P10-04 on missing integrated results. Keep purchase and public opening subject to P10-05 and P10-06 respectively. |

## Individual policy

| ID | Scope | Procedure and expected result |
| --- | --- | --- |
| K1 | P04-03 | Create an identity before verified activation. Anchor Free only at activation. January 31 at the same UTC second leads to February 28 in 2027 or 29 in 2028, then March 31. A second device and local daylight saving changes leave resets intact. Compare one second before and at each boundary. Repeat F14 and F17 above. |
| K2 | P04-01 | At an illustrative $0.12 per million units, one unit costs 0.12 provider micro-USD. At 2.40× the customer amount is 28.8 client micro-cents. Preserve the fraction or reject the incompatible representation. Under half-even rounding $10.005 becomes $10.00 and $10.015 becomes $10.02 at final cash posting. Reconcile tax, fees and rounding differences separately. |
| K3 | P04-04 | With $0.03 included room and a $0.05 provider maximum, refuse the original request without a debit. After confirmed exhaustion $0.02 of grants and $0.10 of authorized purchases may cover $0.12. With $0.09 purchased room, refuse atomically. Replay equal timestamps in original posting order across restore and duplicate delivery. |
| K4 | P07-01 and P07-02 | At half time and 80% monthly rights left, $16 paid transfers $8 toward a $50 term. Collect $42. An immediate unused upgrade to $100 costs $50. In the annual F14 case, schedule a switch to monthly Pro at term end. Preserve the annual term. For a $50 quote, a transferable $50 leaves $0 due and a hypothetical immediate $196.66… transfer leaves −$146.66… due. Refuse both unsupported orders. |
| K5 | P06-05, P07-04 and P07-05 | Check $4.99, $5, $200 and $200.01 against written bounds. File one second before 168 hours with $8 held on a $20 purchase. Preserve the claim across the deadline. Verify full release, partial use and unresolved outcomes separately. A new filing at 168 hours falls outside the voluntary interval. On confirmed $2 use, retain $18 and decline the voluntary top-up refund. Check subscription reconfirmation, withdrawal and approval races independently. |
| K6 | P04-08 and P05-02 | Compare legitimate Max work, non-progress, a single expensive call, a lost response, multiple devices and midnight rollover. Add $0.0297 unrelated cost to three $0.0001 calls. The account exposure rises to $0.03 while the series cost stays at $0.0003. R5-00 and P05-02 must still demonstrate independent series evidence, isolation of affected work, rejection of stale operator actions and recovery without replay. P04 exercises an account-wide pause in a synthetic profile. |

For K6 run the two [observational experiments](../verification.md#individual-pilot-policy-checks) separately. Keep the series and account totals distinct. Evaluate non-progress, false holds, misses, delay, cost and operator time without enabling a threshold.

## Status

| ID | Scope | Procedure and expected result |
| --- | --- | --- |
| H1 | P10-02 · Measurement | In 43,200 minutes, simulate 10 gateway minutes and 40 provider minutes, first disjoint, then overlapping by five. Gateway loses 10 in both cases. Affected route loses 50 then 45. Other healthy routes affected by that gateway lose only 10. The 99.9% internal target allows 43 min 12 s in this example and creates no customer promise. Distinguish unknown minutes from downtime and report coverage. |
| H2 | P10-02 · Gateway | Replay the family example below. Interrupt a separate stream after first output, reconnect, then look up its status. Exercise an account limit and upstream throttling separately. The interrupted attempt has one failure and zero completions. Compare the mixed bucket to the reader's denominator. No extra dispatch or settlement follows from telemetry. Personal limits do not count as downtime. Upstream capacity problems affect only the relevant routes. |
| H3 | P10-02 · Platform | Compare an explicit empty interval, silence, delayed data, identical replay, conflicting duplicates, revoked credentials, an old reader and a withdrawn mapping. Preserve bucket identity and distinct attempt counts. Missing coverage stays visible. Neither silence nor insufficient samples establish success. Explicit zero traffic with no other evidence gives unknown route health. A measured outage of a required gateway still counts on its dependent route. Reject incompatible input, prevent stale overrides and verify rollback. |
| H4 | P10-02 · Operations | Compare 50, 150 and 300 streams with normal and reduced gateway capacity. Saturate the export buffer. Compare current probe count, region count, retention, alerts and costs against the study. Record export overhead, sample loss, approval of thresholds and per-environment costs. Regular checks incur no customer charges. Exhaust a simulated paid test cap and stop only synthetic calls. |
| H5 | P10-03 · Incident lead | Disable both primary hosting and Portal login. Use an independent responder identity. Repeat with a failed public domain, then with delayed email. Record separate timestamps for detection, authorized update, independent read, fallback and receipt by test subscribers. Verify recovery without inventing healthy history or issuing duplicate notices. |
| H6 | P10-03 · Platform | Unplug UptimeFinch while Portal operates. Restore it with delayed observations. Confirm sign-in, BYOK, Managed streaming, checkout and reconciliation retain their normal behavior. Internal monitoring persists. No payment, request or publication is replayed to repair a gap. |
| H7 | P10-04 · Release reviewer | Compare agreed labels to the final active offers. Check inaccessible entry points, stale catalog data, delayed billing, pending media, maintenance, a correction, subscription and opt-out during retry. Compare EN/TR copy and accessible public views with the public API. Check freshness, real history coverage and scoped delivery. No private route data, account records, support notes or other HodeTech product data appear. A support user cannot publish. Verify an expired page shows uncertainty, a missing projection supplies a safe fallback and an unknown hostname exposes no other product. |

Use the [H2 family timeline](../verification.md#uptimefinch-acceptance) and [mixed bucket](../../reference/uptimefinch.md#example-for-joint-review). Capture mapping and policy revision for each reader.

## Email

| ID | Scope | Procedure and expected result |
| --- | --- | --- |
| M1 | P02 · journeys 1, 18, 20, 23 | English and Turkish sign-in, replacement, expiry, independent recovery, connected and disconnected device notices. No approval by email state. Reject wrong application, account or language. Simulate delayed and reordered delivery and repeat after restore. |
| M2 | P06 and P07 · journeys 24, 26–29, 35 | Replay each checkout notice after a lost acknowledgement. Verify one authorized recipient and one sender, the exact destination and a fresh document check. Match expected USD renewal amounts and reminder dates. Exercise cancellation, refund hold, failed renewal, revoked document access and overlap with mandatory merchant mail. Record the chosen dispatch control. After HodeConnect accepts a renewal notice, revoke the recipient's billing authority while release is pending. Verify that the notice never reaches the delivery provider. |
| M3 | P08 · journeys 21–23 | Match both reply directions to the same authorized ticket. Reject a forged sender, an unrelated owner, an unsafe attachment and a duplicate inbound event. No internal notes in customer messages. |
| M4 | P09 · journey 42 | Exercise every visibility mode. Withdraw consent during a wave. Verify suppression before handoff, independent subscriber preferences and no impact on code delivery. |
| M5 | P10-02/03/04 | Measure peak queue delay against code lifetime, quotas, per-application cost and non-email paging. Exercise a lost 202, duplicate key, changed body, stale event, expired cursor, bounce, complaint, cancellation race, unknown outcome and a send-disabled restore. No direct supplier fallback. |

Also apply the [purpose matrix](../hodeconnect-delivery.md#m4f-delivery-matrix) including recipient withdrawal after acceptance, ordering, retained uncertainty and per-scope mailbox counts.

## Review regressions

| ID | Scope | Procedure and expected result |
| --- | --- | --- |
| F01 | Product alignment · P00-05, R5-00, P00-07 | Before real integration, record a reviewed disposition for the prior rates, selection, daily control, cache and billing clauses. Confirm the ADR index and reference owners. An unresolved clause holds the affected rule and P00-07. |
| F02 | Deployment restrictions · P00-03, P03-03, P05-05 | At entry inspect no-training and DPA evidence for each approved tier. Before M6 use two deployments of one model. Deny a restricted data class, unknown classification on a restricted route and DeepSeek for EU or regulated data, including fallback. Preserve unaffected eligible offers. |
| F03 | Uncertain dispatch · P04-05, P05-05, R5-09 | Lose the reply after provider acceptance with funded fallback enabled. Observe one attempt, retained exposure, status lookup and one final debit. Repeat with proven pre-dispatch failure and a separately eligible replacement. |
| F04 | Top-up refund race · P04-05, P07-05 | Hold $8 of a $20 lot and request a refund in time. Verify release, consumption and unresolved outcomes separately. A second refund, correction or expiry of the request window cannot duplicate value or invalidate timely filing. |
| F05 | Daily protection · P04-08, P05-02 | Contrast legitimate Max load and a runaway loop. Check operating policy, scoped hold and recovery. No hidden limit. Independently cross the $500 Free target and verify sign-up and access. |
| F06 | Concurrent edits · C5-06, P03-02, P03-06 | Start approval of 12, deliver 13 and attempt approval from the old screen. No stale promotion. Repeat with a display edit plus changed behavior and a withdrawal during review. Compare all views. |
| F07 | Acceptance order · P03-05, P04-06, P05-07, P08-02, R5-17 | Before M6 apply F16 and check notification fixtures before rendering, validated promotion before readback and ledger evidence before historical UI comparison. At Team require a populated isolated test pool. Check live Enterprise policy only at P12-07. |
| F08 | Staff authority · P08-06, P08-05 | Approve an effective-dated change while a subscriber is paid through a later date. Compare before/after, role revocation, quote refresh and corrective release. No retroactive charge or change of paid rights. |
| F09 | Late campaign success · P06-03, P09-03 | Delay confirmation of the last discount, retry from another buyer and deliver duplicate success. Keep one benefit. Distinguish abandoned UI from confirmed cancellation and quarantine conflicting evidence. |
| F10 | Phase 6 ownership · R5-00, P13-03 | Before entry identify one account and billing owner. Defer the cloud exercise until separately commissioned. Then verify reuse of the original identities, with no second invoice or membership system. |
| F11 | Caching · P04-01, P05-03, P05-06 | Test opt-out, cold write, repeated hit, expiry, unsupported route and unknown write rate. Reconcile metered input, cache and output without counting tokens twice. Measure observed cost, including a workload with no benefit. |
| F12 | Availability · P01-06, P10-02 | Over 30 days, inject separate 10-minute gateway and 40-minute upstream incidents. Expect 10 and 50 minutes of downtime respectively for gateway and affected route. With five overlapping minutes expect 10 and 45. |
| F13 | Recovery · P10-03, P10-04 | Rehearse single-host loss and site restoration. Capture actual loss and elapsed time against the proposed targets, review exceptions and reconcile external transactions before resuming charges. |
| F14 | High · Refund collision · P00-06, P07-02, P07-03, P07-04, P07-05, P07-07, P08-04 | Apply F14 · B to cases 27–28. Compare approval, denial and customer withdrawal, approval races, the failed replacement order, revoked recharge and a late payment. Confirm one case and separate payment consent. |
| F15 | High · Spending authority · P01-03, P04-06, P05-05, P06-06, P08-01 | Trace all six controls through read, mutation, notification and use. Revoke during a hold, replay a stale update and compare manual spending, fallback, recharge and renewal backup independently. |
| F16 | High · Evidence order · C5-06, P03-02, P03-06, P06-07, P07-07, P08-01, P08-02, P08-04 | Check the dependency register during planning. Use intake and document fixtures first. Verify actual promotion, history and support in the downstream tasks. Require P06-06 and R5-11 before dashboard comparison and P05-07 before usage detail. |
| F17 | Medium · Short window · P00-06, P04-03, P04-06, P05-02, P05-03, R5-11, R5-12, P08-01 | Apply F17 · B to case 3. Verify that only included sends open a window. Compare independent funding, parallel agents, cancellation, failure, idle time and exact resets across Portal and CLI. |
| F18 | Medium · Replacement · P04-05, P05-05, R5-09 | Compare one logical request across reconnect, uncertainty and proven failure. Permit only a separately admitted safe attempt. Reconcile measured costs and remaining exposure. |
| F19 | Medium · Enterprise prepayment · P12-03, P12-08, P12-07 | At commercial qualification trace the organization statement from verified funding through concurrent holds, interrupted work, correction and cutover to approved credit. |
| F20 | Medium · Enterprise coverage · P00-04, P12-01, P12-07 | At entry verify the controls plan. At Enterprise qualification and release verify SOC 2 Type II coverage per deployment. Exercise a hold on missing evidence. |
| F21 | Medium · Small cohorts · P12-03, P12-07 | Reopen the workbook after changes and at commercial pricing review. Check 0, 1, 2, 3 and 50 Managed members, mixed tiers, invalid input, the 300/301 threshold and Team-only comparisons. |
| F22 | Low · Implementation authority · P00-08, P00-07 | Apply the implementation procedure to the scope checks. Allow isolated work only with its own inputs. Hold actual integrations when P00-07 is missing or stale. |
| F23 | Low · Evidence vocabulary · P00-08, P00-07, P10-04 | Check the four verdicts during planning and at each evidence review. A blank is incomplete. A successful simulation cannot close a live case. |
