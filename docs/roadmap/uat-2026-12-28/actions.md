# Engineering actions after the individual pilot UAT

**29 December 2026** · [UAT report](report.md) · [Results](results.md) · [Project owner actions](owner-actions.md) · [Task register](../tracking.md)

[29 December retest evidence](follow-up.md) covers the local fixes, Linux environment and remaining gaps. The [financial worksheet](financial-review.md), [processing review](processing-review.md) and [qualification scripts](qualification.md) are ready for the next reviewers.

J02 and J27 also caused E and F14 to fail. Both fixes passed their [local retests](follow-up.md#customer-retests). All four rows remain open for connected acceptance. Checkboxes track follow-up work only. Existing task prerequisites and acceptance criteria still apply.

## 1. Fix the two misleading messages first

Both reproductions failed on the previous views and passed after correction under [P00-08](../entry-review.md#isolated-development). Neither required a new commercial decision. Authorization, charging, refund calculations and stored history are unchanged.

- [x] **Portal · P03-05 and P08-05 · show the actual spending state.** Pass the current account's effective Extra Usage state from [Portal](../../../apps/portal/src/portal.tsx) to [Models](../../../apps/portal/src/models.tsx). Explain prepaid use before a paid selection. Ask for opt-in when disabled. When enabled and funded, avoid promising another prompt. Show the actual blocker for insufficient funds or a daily limit. Invalidate stale information after account or permission changes. [Decision 36](../../analysis/private/product-decisions.md#36-confirmation-for-models-outside-the-free-list) governs the choice.
  - **Verify J02 and E.** Repeat [G6](gateway.md#spending-state-cross-check) in all 20 configurations, then change permission while the picker is open. Check skip, reopen, revocation and stale reads. Browsing, cancellation and refusal must produce no send or debit. Compare manual selection with independently authorized fallback. Preserve the included allowance and the separate recharge choice.
- [x] **Portal · P08-05 with P07-04/05 · separate refund help from purchase help.** Give [Refund](../../../apps/portal/src/refund.tsx) its own localized explanation in the [price component](../../../apps/portal/src/checkout-ui.tsx). Keep USD authoritative and local conversion approximate. Match the actual state. A pending, denied or withdrawn request must promise neither a charge nor a completed refund. Keep the [purchase explanation](../../analysis/private/product-decisions.md#119-checkout-currency) on purchases.
  - **Verify J27, F14 and E.** Repeat [U6](experience.md#refund-scope-cross-check) for all 56 converted views, 56 USD-only controls and both sets of eight withdrawal checks. Include subscriptions and manual top-ups, focus, hover, tap and Escape. Repeat J26–28 from support and history, a normal purchase and the F14 restoration and repricing branches. Confirm the original deadline and previously consumed allowances survive withdrawal.

The [combined run](follow-up.md#combined-verification) exercised both languages at 320 and 1180 px. The [model assertions](../../../tools/model-journey.mjs) and [refund checks](../../../tools/accounts.mjs) capture the expected wording. Repeat on the reviewed candidate.

## 2. Prepare the remaining work in parallel

Use only disposable stores, simulated services and reviewed inputs. The [owner workstreams](owner-actions.md#start-in-parallel) can start immediately.

- [x] **Payments and campaigns · P06-01, P09-03/05.** Turn [T06](execution.md#merchant-boundary) into a repeatable check. Keep ordinary Plus as the control. Cover discount alone, attached credit and both together. Until explicitly supported, reject an unsupported combination before dispatch with a clear reason and no substitution, charge or grant. Prepare exact net amount, tax, order, grant, refund and reporting expectations for the merchant review. The observed refusal is intentional. Removing the guard cannot qualify a sale.
- [x] **Portal · J16 preparation.** Added the gateway eligibility and refusal regression. [Handoff and results](qualification.md#j16--return-from-byok) separate the tested service decisions from the installed client.
- [ ] **Relavium with Portal · R5-00, R5-11/12 · J16, F01, F10.** Return the [shared amendments and K6 operating limits](../p00-reconciliation.md#owner-direction-for-r5-00) for review. Prepare the [CLI return cases](../../../../Relavium/docs/roadmap/phases/phase-5-managed-inference.md#r5-12-respect-paid-selection-and-explicit-return) against matching private inputs. Keep BYOK active when only the short allowance resets. Once fully eligible, notify and wait by default. Only a prior opt-in permits return on the next eligible request. Cover revocation, changed terms and the previous model becoming unavailable.
- [x] **Infrastructure · R06c.** [Native Linux validation](follow-up.md#linux-verification) passed with Caddy 2.10.2. Verify the selected binary before any delivery.
- [x] **Ledger · R19.** [Redis 7.2.17 and PostgreSQL](follow-up.md#combined-verification) passed the isolated restore and 2,500-account portfolio check.
- [x] **Portal · R15, R16, R20 local review.** Compared all six static files before and after the fixes. Verified that the 30 migrations are unchanged since the [previous review](follow-up.md#combined-verification). Retain the historical comparison.
- [ ] **Release engineering · R20.** Rebuild and verify previews from the actual reviewed revision. Review the current hosted analysis against the previous 69 repeated-literal findings. Before Helsinki delivery, check the [owner prerequisites](owner-actions.md#start-in-parallel).
- [ ] **QA · P08-05.** [Real zoom, keyboard, emulated touch and accessibility tree checks](follow-up.md#browser-and-accessibility) passed on the two changed surfaces. Complete physical touch and spoken screen-reader tests, including account switching, staff and pending/error flows.
- [x] **Portal · review preparation.** Prepared the [P00-04 inventory](processing-review.md) and [P00-06 and P09-05 comparisons](financial-review.md) for the responsible reviewers.
- [ ] **Billing, operations and data reviewers · P00-04/06, P09-05 · F20.** Review actual processors, retention periods, incident owners and the controls plan. Sign the worked financial examples against approved terms. Agree which first renewals enter the campaign metric before publishing it. Route any conflict to the [owner review](owner-actions.md#review-when-the-evidence-is-ready).
- [x] **Portal · P10-01/02/03 preparation.** Prepared [bilingual trial, load and recovery scripts](qualification.md#x18--bilingual-trial) for review by Catalog and operations. Each recovery run must identify the last verified posting, the operator who can stop new effects and the evidence required to resume. Keep real model rankings, capacity and recovery targets open.

## 3. Verify on approved integrations

Start each connected activity only after [P00-07](../entry-review.md#real-integration) is Accepted for that environment and its [technical inputs](../tracking.md#additional-prerequisites) are ready. This includes external sandboxes. Live funds remain disabled.

| Check | Responsible team | Evidence required |
| --- | --- | --- |
| [ ] P02–05, R5-13/14, C5-10 · J02, J16 | Portal, Relavium and Catalog | Verify installed CLI, genuine identity and device pairing, published choices, a permitted Free call and interruption, previous BYOK use, explicit return, paid consent and rollback. Match the same owner, plan, allowance, dispatch and history across clients. Return P05-07 evidence. |
| [ ] P06–09 · J26–28, J36–48, F09, F14 | Portal and billing | Qualify the approved [merchant cases](../../runbooks/merchant-qualification.md#required-merchant-examples) for all three benefit combinations. Reconcile capture, refunds, fees, grants and renewals. Race the last slot and budget. Preserve reservations during uncertainty and query the original order before any retry. Verify a single posting after duplicate, late and interrupted delivery. |
| [ ] P02, P06–10 · I, M1–5 | Portal and [HodeConnect](../handoffs.md#hodeconnect-in-parallel) | Verify delivery and suppression by purpose, inbound support and reply continuity, separate promotional permission, cancellation after revocation, quota changes and recovery. Match EN/TR outcomes without exposing staff notes. |
| [ ] P10-01 and P10-02 · X18, X19 | Relavium, Catalog and operations | After P05-07, qualify models with C5-10 and measure capacity with P08-03. Compare bilingual task success, tools, latency and full cost. Run 50, 150 and 300 streams at normal and peak demand with both gateways and each survivor. Measure queues, saturation, quotas, failure attribution and stop conditions. |
| [ ] P10-03 · X20, G, H, H5, F13 | Operations, billing and [UptimeFinch](../handoffs.md#uptimefinch-in-parallel) | After P10-02 and P07-07, demonstrate independent encrypted restore, point-in-time recovery, single writer and settlement comparison. Measure host recovery, site data loss and site recovery against 15 minutes, five minutes and two hours respectively. Demonstrate outside status, paging, fallback and recovery during simultaneous site and identity loss. |

## 4. Repeat acceptance and record separate decisions

- [ ] **Release owners · P10-04 · X21.** Freeze compatible inputs. Rerun all 48 journeys, applicable controls and feature checks on the same candidate, including the missing branches in every local PASS. Compare P07-06 correction with P08-02 history. Verify privacy, consent, access, money, usage, accessibility, mail, status and rollback. Keep HOLD on any unresolved mandatory result.
- [ ] **Billing and release owners · P10-05/06 · X21, X22.** Follow the [separate owner decisions](owner-actions.md#release-decisions-in-order). Reconcile the controlled purchase once before opening. After opening, verify public registration, Free use, paid rights, BYOK, staff, support and independent status. Stop new effects on divergence and follow the [recovery procedure](../../runbooks/release.md#if-a-release-fails).
- [ ] **Operations and billing · P10-07.** Compare the first actual statements, costs, incidents and support outcomes. Carry F19 and F21 to P12 commercial qualification. Keep the later Enterprise portion of F20 and cloud portion of F10 with their respective phases.

For each completed item link dated [evidence](../../templates/evidence.md) with revision, environment, reviewer, observed outcome and remaining gap. Preserve the [28 December outcomes](results.md). A successful local fix closes only its local retest.
