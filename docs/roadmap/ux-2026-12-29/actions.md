# Portal UX action plan

**29 December 2026 · Proposed order · all actions open**

[Overview](README.md) · [Customer issues](customer.md) · [Commerce issues](commerce.md) · [Admin issues](admin.md) · [Design direction](design.md) · [Reproduction evidence](evidence.md) · [Task register](../tracking.md)

This is a recommended implementation sequence for Portal. Each issue has one primary work package below. Use the detailed reproduction and acceptance case in the corresponding review. The owner column suggests teams for planning. No work has been assigned. Existing prerequisites and roadmap statuses remain unchanged. Work on designs, isolated reproductions and implementation can proceed within the matching P00-08 inputs. The first real customer, staff or delivery effect still requires separate authority.

## 1. Protect decisions and recovery

Start these six packages in parallel by domain. Reproduce each issue before editing. Keep the first iteration focused on decision correctness so a navigation redesign cannot hide regressions. The amounts, rights and clock rules stay unchanged.

| Open work | Owner and task | Finding IDs | Acceptance before handoff |
| --- | --- | --- | --- |
| [ ] A1 · Funding and period | Customer UI + billing · P04-06, P06-02, P08-01 | CX-01, CX-09 | Apply one freshness rule across Usage and Models. Hold and fail an opt-out read, then restore. No stale permission claim or silent new charge. Switch currency on annual terms, keep the interval and request fresh price review if needed. |
| [ ] A2 · Renewal and withdrawal | Billing + customer UI · P06-04, P07-02–05 | CX-02, CX-04, CX-05 | Distinguish service end, next authorized debit, retry deadline, filing deadline and closure. Compare all entry points. Consecutive Enter presses cannot accidentally withdraw. Recheck approval races and a failed later payment with paid rights restored. |
| [ ] A3 · Account recovery | Identity + customer UI · P02-01/03/04 | CU-09 | Explain device disconnection and pending approval cancellation before verification. A cancelled or failed verification changes nothing. After success, compare old sessions, pending approvals and fresh device list. Provide a reconnect path. |
| [ ] A4 · Messages and pending commands | Support + operations · P08-04/06 | CU-01, AD-02 | Distinguish a read from a can-still-apply retry. Show target, action and known outcome after leaving, returning and reauthentication. Preserve identity, account and visibility. Test lost request and lost reply separately. Expect one effect after resolution. |
| [ ] A5 · Financial decision continuity | Staff UI + ledger · P07-05/06, P08-03 | AD-01, AD-07 | Keep one decision next to its review. Simulate 503, close, reopen, refresh and permission loss. Never encourage a fresh command while unresolved. Verify the original journal identity, amount, decision and audit with the real isolated writer. |
| [ ] A6 · Target and authority | Staff UI + identity · P02-05, P08-03/06 | AD-03, AD-04 | Select two accounts, switch before approval, revoke a grant from another session and return. The wrong target cannot be acted on. Review assignment diffs. A permission exercise never presents itself as a refund, publication or suspension. |

**First implementation checkpoint.** Start with A1 and A5 reproductions on the current views. A4 and A5 should agree how the UI describes an unresolved operation. A safe read-only lookup may require a service contract addition. If no lookup exists, retain the pending identity and explain the authorized recovery path. Do not add a new dispatch, a fresh operation ID or storage of private content to fix wording. If a decision changes commercial behavior, route it to its owner before implementation.

## 2. Make the primary tasks easy to find

Prototype B1 and B2 against [the proposed navigation](design.md) while A is in progress. Migrate one vertical journey at a time, with access, focus, cancellation and pending-state tests. Confirm A4–A6 before moving live decision components between views.

| Open work | Owner and task | Finding IDs | Acceptance before handoff |
| --- | --- | --- | --- |
| [ ] B1 · Customer navigation | Customer UI · P02-02, P08-01/05 | CU-08, CX-03 | All nine available destinations, both landing states, device entry, spending jump, payment and refund links work. Test Back, Forward, refresh, language change and account switch. No sensitive history. |
| [ ] B2 · Staff navigation | Staff UI · P02-05, P08-03/04/06 | AD-05, AD-06, AD-14 | Default to permitted work. Owner, support-only, reviewer and no-grant states have useful first screens. Locate each primary work area directly without traversing another form. Keep purpose and result near their action. |
| [ ] B3 · Identity and setup | Customer UI + Relavium liaison · P02-01–04, P03-05 | CU-07, CU-10, CU-12, CU-13, CU-14 | Verify the resend wait, rehearsal boundary before copying, first success versus included clock, filters, six same-name devices, direct remediation and revoked approval. Preserve BYOK and explicit choice. |
| [ ] B4 · History and reporting | Customer UI + usage · P08-01/02 | CU-04, CU-05, CU-06, CU-11, CU-15 | Keep history and spending reachable with an open 30-day report. Test paging, same-label attempts, failure and return, current totals, accessible chart alternative and empty filters. The empty model-filter check is confined to the offline sample. |
| [ ] B5 · Conversations | Support UI · P08-04/05 | CU-02, CU-03, AD-10 | Retain or explicitly discard a draft on same-owner navigation. Verify wrong reference, late result, language switch, new assignee, note and public reply. No private note reaches a customer. |
| [ ] B6 · Billing setup and plan choice | Commerce UI · P06-02–07, P09-03 | CX-10, CX-11, CX-12, CX-13, CX-14, CX-15 | Lead with outstanding prerequisites and a visible comparison path. Preserve offer, credit and expiry details. Recover a failed document in its own context. A pending payment takes precedence over top-up availability. |
| [ ] B7 · Responsive forms | Shared UI + QA · P08-05, P09-01 | CX-06, CX-07, CX-08, AD-08, AD-09 | Check all amounts, native date/time, long options and multiple errors at narrow and enlarged sizes. No hidden digits or overlapping notices. Focus and announce the first problem. Keep other invalid fields marked. |
| [ ] B8 · Operations and catalog | Staff UI + Catalog liaison · P03-04/06, P08-03 | AD-11, AD-12 | Compare scope, whole-period and page amounts, pending provider expense, active restrictions, staged diff, expired readback, change impact and rollback. Denied data remains absent. |
| [ ] B9 · Campaign lifecycle | Campaign UI + operations · P09-01/02/04/05 | AD-13 | Keep list position and selected count across pages. Confirm exact audience, limits, cost, provisional results and effect of editing a live offer. Recheck grants and paused work across a late reply. |

## 3. Finish the visual system and verify

- [ ] **C1 · Shared UI and content design · P08-05** · CU-16, CU-17, CX-16, CX-17, AD-15. Apply [type, color, spacing and state patterns](design.md#shared-patterns-and-visual-direction) to both frames. Compare navigation, model freshness, support spacing, document actions, estimate currency, role checks and compact labels side by side. Use real long Turkish and English examples. Retest the values, target and focus carried by each control.
- [ ] **C2 · Independent design and QA review.** Compare equivalent before/after states on the same build. Check 320 × 568 and 320 × 850, 390, 600, 768, 900, 1024, 1180 and 1440 widths. Include portrait and landscape, 200% and 400% browser zoom, doubled text, reduced motion and forced colors. Check Chromium, WebKit and Firefox, actual touch keyboards and at least one desktop and one mobile screen reader. Include modal and drawer Escape, Back, tab order, tooltips, scroll and live errors. Confirm dark and light customer screens, and the existing staff theme. Record exceptions by browser.
- [ ] **C3 · Engineering review.** Use [the private suite](../../runbooks/development-environment.md#reproduce-locally) and [test standards](../../standards/testing.md). Repeat affected account and ledger cases including restart and readback, then run normal CI on the exact reviewed input. Extend browser assertions for each fixed issue. No finding closes on screenshots alone. Log outcome, build, reviewer, role, locale, width, data state, expected versus observed, original decision identity check and repeat condition. Preserve the [UAT baseline](../uat-2026-12-28/report.md).
- [ ] **C4 · Release owners · P10-04.** After [P00-07 and the required inputs](../tracking.md#additional-prerequisites), rerun connected identities, installed CLI, merchant, communications and public status on one candidate. Reconcile terms with billing and all 48 journeys. Actual controlled checkout and opening are separate decisions. A local review cannot grant either.

## Proposed usability study

This is a recruitment and scoring proposal. No participant sessions occurred. Start with at least five first-time customers, five returning users and a staff cohort covering support, finance and catalog, with Turkish and English represented. Include keyboard-only and assistive-technology users. Use approved synthetic cases and independent moderation. Rotate order and compare the same tasks before and after changes without leading participants to a menu.

| Participant task | Observe | Require before considering the flow ready |
| --- | --- | --- |
| Connect a new device, find an included model, then refuse spending | First click, misread installation status, choice of provider, funding expectation | Explain where selection happens, whether another prompt appears, and what happens to remaining included usage. No unintended purchase or automatic switch. |
| Explain a deduction and locate a failed attempt | Time to history, backtracking, wrong row, use of filters | Correct period, attempt, charge, funding and reset. Return without losing the selected context. |
| Compare yearly plans, change currency, find an invoice and withdraw a pending refund | Period drift, interpretation of USD, renewal authority and deadline | Correct decision before confirmation. No unintended withdrawal or second payment. |
| Recover a failed support message and reassign the conversation | Expectation of “check”, duplicate submission, recipient and note visibility | Single message in the intended case. Correctly distinguish staff-only content from a reply. |
| Review two similar accounts and reconcile one uncertain adjustment | Target recognition, effect of Training, restart, time to recovery | Correct account and original decision. No new grant, decision or dispatch while the outcome is unknown. |
| Compare a withdrawn model and a loss-making campaign | Active versus pending version, impact acknowledgement, role boundary | Correctly identify what changes now and what remains staged. No unintended release or activation. |

**Proposed targets.** Zero wrong-account, accidental charge, disclosure or unintentional release events. Every tested participant should correctly explain the financial or access effect before acting. Aim for at least 90% unaided completion on each routine task, with median completion time and backtracking no worse than baseline. Report raw counts and per-role exceptions alongside percentages. Small samples flag usability problems and do not establish population rates. Review any critical mistake individually before proceeding.
