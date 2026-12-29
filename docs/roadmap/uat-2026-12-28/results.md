# UAT result index

[Decision and defects](report.md) · [Plan](README.md) · [Execution record](execution.md) · [Owner register](../tracking.md)

**2026-12-28 · Codex and three reviewers · Portal `dcb57a3`**. Select a local result and find its ID in the linked table. The observation defines what ran. Its last column names the remaining check, owner and repeat condition. The [plan adjustments](features.md#branches-added-in-independent-review) are required on rerun. Any branch without explicit observations still needs evidence.

**Release column.** Each connected check is **BLOCKED** at [P00-07](../entry-review.md#real-integration). There is no authorized joint configuration. Apply the listed dependencies as well. A release verdict records the missing evidence, never a failed attempt at a real transaction. X21 and X22 also require [separate decisions](report.md#release-sequence). Process checks S.1–6, F22 and F23 have one documentary verdict only. F19 and F21 belong to commercial qualification. F10 and F20 cover only their earlier entry requirements here.

## Individual journeys

[Procedures and expected results](journeys.md)

| ID | Check | Local | Release | Owner tasks |
| --- | --- | --- | --- | --- |
| J01 | Sign-in and device approval | [PASS](experience.md#local-results) | BLOCKED | P02-01, P02-02, P02-03, R5-04 |
| J02 | Model selection and spending consent | [FAIL](gateway.md#local-verdicts) | BLOCKED | R5-06, R5-07, P03-05, P05-07, P08-05 |
| J03 | First use and allowance clocks | [PASS](gateway.md#local-verdicts) | BLOCKED | P08-01, P04-06, R5-11 |
| J04 | Free to paid, five tiers and two terms | [PASS](commerce.md#journey-observations) | BLOCKED | P06-04, R5-07 |
| J05 | Renewal and scheduled cancellation | [PASS](commerce.md#journey-observations) | BLOCKED | P06-07, P07-02, P07-03 |
| J06 | Official Catalog publication | [PASS](gateway.md#local-verdicts) | BLOCKED | C5-06, P03-06, R5-07 |
| J07 | Technical changes and withdrawal | [PASS](gateway.md#local-verdicts) | BLOCKED | P03-02, C5-08, P03-06 |
| J08 | Staff payment and usage history | [PASS](commerce.md#journey-observations) | BLOCKED | P08-03, P07-07 |
| J09 | Read-only payment access | [PASS](experience.md#local-results) | BLOCKED | P02-05 |
| J10 | Refund authority | [PASS](commerce.md#journey-observations) | BLOCKED | P07-05 |
| J11 | Correction versus goodwill | [PASS](commerce.md#journey-observations) | BLOCKED | P07-06 |
| J12 | Independent grant expiry | [PASS](commerce.md#journey-observations) | BLOCKED | P07-06, P04-02 |
| J13 | Choice of funding source | [PASS](commerce.md#journey-observations) | BLOCKED | P04-04, P05-05 |
| J14 | Earliest expiry first | [PASS](commerce.md#journey-observations) | BLOCKED | P04-04 |
| J15 | Customer activity and funding breakdown | [PASS](commerce.md#journey-observations) | BLOCKED | P08-02 |
| J16 | Return from BYOK after recovery | [BLOCKED](gateway.md#local-verdicts) | BLOCKED | R5-12 |
| J17 | Daily spend cap | [PASS](commerce.md#journey-observations) | BLOCKED | P04-04, P06-05 |
| J18 | Device notices and revocation | [PASS](experience.md#local-results) | BLOCKED | P02-04, R5-05 |
| J19 | Shared limits across six devices | [PASS](experience.md#local-results) | BLOCKED | P05-02, P02-04 |
| J20 | Account-sharing signals | [PASS](experience.md#local-results) | BLOCKED | P02-04 |
| J21 | Support intake and links | [PASS](experience.md#local-results) | BLOCKED | P08-04 |
| J22 | Private notes, handoff and reply | [PASS](experience.md#local-results) | BLOCKED | P08-04, P02-05 |
| J23 | Language persistence | [PASS](experience.md#local-results) | BLOCKED | P08-05 |
| J24 | Failed and late renewal | [PASS](commerce.md#journey-observations) | BLOCKED | P07-03 |
| J25 | Recharge while renewal is pending | [PASS](commerce.md#journey-observations) | BLOCKED | P07-03, P06-06 |
| J26 | Refund eligibility | [PASS](commerce.md#journey-observations) | BLOCKED | P07-04 |
| J27 | Refund review, withdrawal and repricing | [FAIL](commerce.md#journey-observations) | BLOCKED | P07-04, P07-05, P08-05 |
| J28 | Concurrent support and history actions | [PASS](commerce.md#journey-observations) | BLOCKED | P07-04, P08-04 |
| J29 | Document access | [PASS](commerce.md#journey-observations) | BLOCKED | P06-07 |
| J30 | Billing recipient details | [PASS](commerce.md#journey-observations) | BLOCKED | P06-02, P06-07 |
| J31 | Currency help and input methods | [PASS](commerce.md#journey-observations) | BLOCKED | P06-02, P08-05 |
| J32 | Country, language and currency | [PASS](commerce.md#journey-observations) | BLOCKED | P06-02 |
| J33 | Saved methods and recharge consent | [PASS](commerce.md#journey-observations) | BLOCKED | P06-06 |
| J34 | Backup and failed collection | [PASS](commerce.md#journey-observations) | BLOCKED | P06-06, P07-03 |
| J35 | Renewal reminders | [PASS](commerce.md#journey-observations) | BLOCKED | P07-03 |
| J36 | First-term discount | [PASS](commerce.md#journey-observations) | BLOCKED | P09-01, P09-04 |
| J37 | Last slot and budget race | [PASS](commerce.md#journey-observations) | BLOCKED | P09-03 |
| J38 | Combining benefits | [PASS](commerce.md#journey-observations) | BLOCKED | P09-03 |
| J39 | Redemption count | [PASS](commerce.md#journey-observations) | BLOCKED | P09-02, P09-03 |
| J40 | Eligibility and segmentation | [PASS](commerce.md#journey-observations) | BLOCKED | P09-02 |
| J41 | Shared and individual offers | [PASS](commerce.md#journey-observations) | BLOCKED | P09-02 |
| J42 | Delivery and opt-out | [PASS](commerce.md#journey-observations) | BLOCKED | P09-02 |
| J43 | Combined contribution | [PASS](commerce.md#journey-observations) | BLOCKED | P09-05 |
| J44 | External campaign expense | [PASS](commerce.md#journey-observations) | BLOCKED | P09-05 |
| J45 | Loss warning | [PASS](commerce.md#journey-observations) | BLOCKED | P09-05 |
| J46 | Campaign end and grant expiry | [PASS](commerce.md#journey-observations) | BLOCKED | P09-04 |
| J47 | Gift and promotion ordering | [PASS](commerce.md#journey-observations) | BLOCKED | P09-04, P04-04 |
| J48 | Funding attribution | [PASS](commerce.md#journey-observations) | BLOCKED | P09-04, P08-02 |

## Service and operation checks

[Procedures and expected results](features.md)

| ID | Check | Local | Release | Owner tasks |
| --- | --- | --- | --- | --- |
| X01 | Build, selection and rollback | [PASS](operations.md#build-and-operations) | BLOCKED | P01 |
| X02 | Contract compatibility and replay | [PASS](operations.md#build-and-operations) | BLOCKED | P01 |
| X03 | Storage, retention and single writer | [PASS](operations.md#build-and-operations) | BLOCKED | P01 |
| X04 | Identity lifecycle | [PASS](experience.md#local-results) | BLOCKED | P02 |
| X05 | Staff and customer scope | [PASS](experience.md#local-results) | BLOCKED | P02/P08 |
| X06 | Publication and withdrawal | [PASS](gateway.md#local-verdicts) | BLOCKED | P03 |
| X07 | Metering, contention and policy changes | [PASS](commerce.md#financial-controls-and-feature-coverage) | BLOCKED | P04 |
| X08 | Six spending permissions | [PASS](commerce.md#financial-controls-and-feature-coverage) | BLOCKED | P04/P06 |
| X09 | Provider rotation and routing | [PASS](gateway.md#local-verdicts) | BLOCKED | P05 |
| X10 | Scheduling and stream recovery | [PASS](gateway.md#local-verdicts) | BLOCKED | P05 |
| X11 | Media, cancellation and caching | [PASS](gateway.md#local-verdicts) | BLOCKED | P05 |
| X12 | Merchant mapping and callbacks | [PASS](commerce.md#financial-controls-and-feature-coverage) | BLOCKED | P06 |
| X13 | Subscription lifecycle and recovery | [PASS](commerce.md#financial-controls-and-feature-coverage) | BLOCKED | P07 |
| X14 | Localization and accessibility | [PASS](experience.md#local-results) | BLOCKED | P08 |
| X15 | Usage history and export | [PASS](experience.md#local-results) | BLOCKED | P08 |
| X16 | Operations and commercial terms | [PASS](experience.md#local-results) | BLOCKED | P08 |
| X17 | Campaign lifecycle | [PASS](commerce.md#financial-controls-and-feature-coverage) | BLOCKED | P09 |
| X18 | Model qualification | [BLOCKED](gateway.md#local-verdicts) | BLOCKED | P10-01 |
| X19 | Capacity and cost | [PASS](operations.md#build-and-operations) | BLOCKED | P10-02 |
| X20 | Host and site recovery | [BLOCKED](operations.md#build-and-operations) | BLOCKED | P10-03 |
| X21 | Candidate and controlled payment | [BLOCKED](operations.md#build-and-operations) | BLOCKED | P10-04/05 |
| X22 | Public opening and first period | [BLOCKED](operations.md#build-and-operations) | BLOCKED | P10-06/07 |

## Additional controls

[Procedures and expected results](controls.md)

| ID | Control and scope | Local | Release |
| --- | --- | --- | --- |
| A | Concurrent spending · P04-05, P05-03, R5-09 | [PASS](operations.md#release-supplements) | BLOCKED |
| B | Time and money · P00-06, P07-01, P07-02 | [PASS](operations.md#release-supplements) | BLOCKED |
| C | Replay and restore · P06-03, P07-07, P10-03 | [PASS](operations.md#release-supplements) | BLOCKED |
| D | Compatibility · R5-14, C5-09, P03-06 | [PASS](operations.md#release-supplements) | BLOCKED |
| E | Consent and isolation · P02-05, P05-05, P08-05, R5-10 | [FAIL](operations.md#release-supplements) | BLOCKED |
| F | Cost and capacity · P04-07, P10-01, P10-02 | [PASS](operations.md#release-supplements) | BLOCKED |
| G | Recovery authority · P10-03, P10-04 | [BLOCKED](operations.md#release-supplements) | BLOCKED |
| H | Public status · P10-02, P10-03, P10-04 | [BLOCKED](operations.md#release-supplements) | BLOCKED |
| I | Product email · P02, P06–P10 | [BLOCKED](operations.md#release-supplements) | BLOCKED |
| F14.1 | Wait or keep the request | [PASS](commerce.md#financial-controls-and-feature-coverage) | BLOCKED |
| F14.2 | Withdraw | [PASS](commerce.md#financial-controls-and-feature-coverage) | BLOCKED |
| F14.3 | New purchase | [PASS](commerce.md#financial-controls-and-feature-coverage) | BLOCKED |
| F14.4 | Staff decision | [PASS](commerce.md#financial-controls-and-feature-coverage) | BLOCKED |
| F14.5 | Competing actions | [PASS](commerce.md#financial-controls-and-feature-coverage) | BLOCKED |
| F14.6 | Restoration across clocks | [PASS](commerce.md#financial-controls-and-feature-coverage) | BLOCKED |
| F14.7 | Repricing | [PASS](commerce.md#financial-controls-and-feature-coverage) | BLOCKED |
| F17.1 | Before eligible send | [PASS](gateway.md#local-verdicts) | BLOCKED |
| F17.2 | Funding | [PASS](gateway.md#local-verdicts) | BLOCKED |
| F17.3 | Concurrency | [PASS](gateway.md#local-verdicts) | BLOCKED |
| F17.4 | Boundary | [PASS](gateway.md#local-verdicts) | BLOCKED |
| F17.5 | Failure | [PASS](gateway.md#local-verdicts) | BLOCKED |
| F17.6 | Clients | [PASS](gateway.md#local-verdicts) | BLOCKED |
| B.1 | P06-02 and P06-07 · Recipient, FX and tax | [PASS](commerce.md#financial-controls-and-feature-coverage) | BLOCKED |
| B.2 | P06-03 through P06-05 · Time | [PASS](commerce.md#financial-controls-and-feature-coverage) | BLOCKED |
| B.3 | P06-06 · Automatic consent | [PASS](commerce.md#financial-controls-and-feature-coverage) | BLOCKED |
| B.4 | P06-06 · Monthly exposure | [PASS](commerce.md#financial-controls-and-feature-coverage) | BLOCKED |
| S.1 | Local authority | [PASS](operations.md#entry-decisions) | Process only |
| S.2 | Matching inputs | [PASS](operations.md#entry-decisions) | Process only |
| S.3 | Synthetic balances | [PASS](operations.md#entry-decisions) | Process only |
| S.4 | External effects | [PASS](operations.md#entry-decisions) | Process only |
| S.5 | Missing approvals | [PASS](operations.md#entry-decisions) | Process only |
| S.6 | Separate decisions | [PASS](operations.md#entry-decisions) | Process only |
| K1 | Activation and month end · P04-03 | [PASS](commerce.md#financial-controls-and-feature-coverage) | BLOCKED |
| K2 | Fractional units · P04-01 | [PASS](commerce.md#financial-controls-and-feature-coverage) | BLOCKED |
| K3 | Insufficient included room · P04-04 | [PASS](commerce.md#financial-controls-and-feature-coverage) | BLOCKED |
| K4 | Value transfer · P07-01 and P07-02 | [PASS](commerce.md#financial-controls-and-feature-coverage) | BLOCKED |
| K5 | Top-up limits and refund · P06-05, P07-04 and P07-05 | [PASS](commerce.md#financial-controls-and-feature-coverage) | BLOCKED |
| K6 | Daily protection · P04-08 and P05-02 | [PASS](gateway.md#local-verdicts) | BLOCKED |
| H1 | P10-02 · Measurement | [PASS](gateway.md#local-verdicts) | BLOCKED |
| H2 | P10-02 · Gateway | [PASS](gateway.md#local-verdicts) | BLOCKED |
| H3 | P10-02 · Platform | [PASS](gateway.md#local-verdicts) | BLOCKED |
| H4 | P10-02 · Operations | [PASS](gateway.md#local-verdicts) | BLOCKED |
| H5 | P10-03 · Incident lead | [BLOCKED](gateway.md#local-verdicts) | BLOCKED |
| H6 | P10-03 · Platform | [PASS](gateway.md#local-verdicts) | BLOCKED |
| H7 | P10-04 · Release reviewer | [PASS](gateway.md#local-verdicts) | BLOCKED |
| M1 | P02 · journeys 1, 18, 20, 23 | [PASS](experience.md#local-results) | BLOCKED |
| M2 | P06 and P07 · journeys 24, 26–29, 35 | [PASS](operations.md#email) | BLOCKED |
| M3 | P08 · journeys 21–23 | [PASS](experience.md#local-results) | BLOCKED |
| M4 | P09 · journey 42 | [PASS](operations.md#email) | BLOCKED |
| M5 | P10-02/03/04 | [PASS](operations.md#email) | BLOCKED |
| F01 | Product alignment · P00-05, R5-00, P00-07 | [BLOCKED](operations.md#review-actions) | BLOCKED |
| F02 | Deployment restrictions · P00-03, P03-03, P05-05 | [PASS](operations.md#review-actions) | BLOCKED |
| F03 | Uncertain dispatch · P04-05, P05-05, R5-09 | [PASS](operations.md#review-actions) | BLOCKED |
| F04 | Top-up refund race · P04-05, P07-05 | [PASS](operations.md#review-actions) | BLOCKED |
| F05 | Daily protection · P04-08, P05-02 | [PASS](operations.md#review-actions) | BLOCKED |
| F06 | Concurrent edits · C5-06, P03-02, P03-06 | [PASS](operations.md#review-actions) | BLOCKED |
| F07 | Acceptance order · P03-05, P04-06, P05-07, P08-02, R5-17 | [PASS](operations.md#review-actions) | BLOCKED |
| F08 | Staff authority · P08-06, P08-05 | [PASS](operations.md#review-actions) | BLOCKED |
| F09 | Late campaign success · P06-03, P09-03 | [PASS](operations.md#review-actions) | BLOCKED |
| F10 | Phase 6 ownership · R5-00, P13-03 | [BLOCKED](operations.md#review-actions) | BLOCKED |
| F11 | Caching · P04-01, P05-03, P05-06 | [PASS](operations.md#review-actions) | BLOCKED |
| F12 | Availability · P01-06, P10-02 | [PASS](operations.md#review-actions) | BLOCKED |
| F13 | Recovery · P10-03, P10-04 | [BLOCKED](operations.md#review-actions) | BLOCKED |
| F14 | High · Refund collision · P00-06, P07-02, P07-03, P07-04, P07-05, P07-07, P08-04 | [FAIL](operations.md#review-actions) | BLOCKED |
| F15 | High · Spending authority · P01-03, P04-06, P05-05, P06-06, P08-01 | [PASS](operations.md#review-actions) | BLOCKED |
| F16 | High · Evidence order · C5-06, P03-02, P03-06, P06-07, P07-07, P08-01, P08-02, P08-04 | [PASS](operations.md#review-actions) | BLOCKED |
| F17 | Medium · Short window · P00-06, P04-03, P04-06, P05-02, P05-03, R5-11, R5-12, P08-01 | [PASS](operations.md#review-actions) | BLOCKED |
| F18 | Medium · Replacement · P04-05, P05-05, R5-09 | [PASS](operations.md#review-actions) | BLOCKED |
| F19 | Medium · Enterprise prepayment · P12-03, P12-08, P12-07 | [NOT RUN](operations.md#review-actions) | NOT RUN |
| F20 | Medium · Enterprise coverage · P00-04, P12-01, P12-07 | [BLOCKED](operations.md#review-actions) | BLOCKED |
| F21 | Medium · Small cohorts · P12-03, P12-07 | [NOT RUN](operations.md#review-actions) | NOT RUN |
| F22 | Low · Implementation authority · P00-08, P00-07 | [PASS](operations.md#review-actions) | Process only |
| F23 | Low · Evidence vocabulary · P00-08, P00-07, P10-04 | [PASS](operations.md#review-actions) | Process only |
