# Admin Portal experience review

**29 December 2026 · Portal c46f205 · Codex, independent staff UI review**

Scope includes [the preview](../../../apps/admin/src/main.tsx), the [private staff entry](../../../apps/admin/src/private.tsx), all staff desks and the shared workspace. This is a review of the individual pilot under [P00-08](../entry-review.md#isolated-development). No live administration, publication or customer contact occurred.

**First priority.** Make uncertain decisions unmistakable, keep the intended account in view and distinguish permission checks from effective changes. The current console presents independent work areas on one long page. A support agent, a finance reviewer and a publisher need different paths through it.

[Decisions 92–96](../../analysis/private/product-decisions.md#92-pilot-admin-portal-scope) define scope and roles. [P08](../p08-operations.md#p08-03-build-operational-views), [ADR-0021](../../decisions/0021-isolated-operations.md), the [access rules](../../reference/access-control.md#private-staff-calls) and the [interface standard](../../standards/frontend-and-localization.md) govern this review. [Decision 111](../../analysis/private/product-decisions.md#111-customer-portal-and-email-languages) covers customer pages and automated customer email. Check English and Turkish here because Admin already offers both. No new launch language requirement is implied.

[Findings and acceptance tests](#prioritized-changes-and-acceptance-tests) · [Inventory](#screen-and-control-inventory) · [Grants](#role-and-scope-map) · [Navigation proposal](#proposed-navigation-and-visual-treatment) · [Retest](#cross-role-retest-and-strengths-to-retain)

## Evidence and limits

Source observations below identify a file and inclusive line range. Rendered observations use temporary, synthetic captures from the coordinated browser run. The review does not establish screen-reader output, physical touch behavior, real passkey recovery, external mail or integrated financial correctness. Tests proposed below remain open.

**Rendered evidence.** [Measurements](measurements.csv) 201–242 cover 42 staff checkpoints with 850 px viewport height, at widths from 320 to 1440 px. None had a navigation landmark or horizontal document overflow. Native controls can still hide values. Counts include visible disabled controls. They do not measure keyboard stops. The review compared representative screenshots with source, including sign-in, grants, provider alert, catalog, campaign, finance, plan and support states. [Rehearsal entry](../../../tools/accounts.mjs) 1215–1496 and the linked journey scripts identify the steps.

| Checkpoint | Document height | Visible controls | What the operator encounters |
| --- | ---: | ---: | --- |
| 209 · Owner, EN 1180 | 6,023 px | 125 | Support heading at y = 511, campaigns 914, activity 1,202, provider costs 1,610, permission exercise 4,672. The exercise alone has 80 buttons for seven resources. |
| 203 · Same initial owner, EN 390 | 9,503 px | 125 | The last heading begins at 5,331 px. Wider EN runs at 600, 768, 900, 1024 and 1440 px still require 6,023–6,801 px. |
| 210 · Owner after an incident refusal, TR 320 | 10,601 px | 125 | The top alert is far from the affected decision. The exercise begins at 5,685 px. |
| 202 · Restricted staff, TR 320 | 2,005 px | 19 | Three secondary headings. The restricted view has a different grant set from the owner. |
| 227 · Refund confirmation, EN 320 | 12,915 px | 154 | The position and focus point to AD-07. |
| 241 · Active support case, TR 320 | 13,067 px | 166 | The embedded history narrows to a 186 px heading inside nested cards. |

**Review order.** Address AD-01 through AD-04 and AD-07 before accepting consequential changes. Then use AD-05 and AD-06 to organize navigation and purpose. AD-08 through AD-15 cover individual desks, feedback and presentation.

## Screen and control inventory

The private entry mounts at `/staff` on the isolated Admin origin. Its sections are conditional children of [Console](../../../apps/admin/src/staff.tsx) 377–642. There is no desk menu, selected navigation item or route per task. These are states within one screen. The sequence below follows the interface.

### Entry, identity and shared state

| Surface and evidence | Controls, branches and visible outcome |
| --- | --- |
| Build preview · [HTML](../../../apps/admin/index.html) 1–19, [preview](../../../packages/ui/src/index.tsx) 10–38, 75–236 | Bilingual load, reload and JavaScript fallback. Offline staff sample, language toggle, sample selector, plan, five-hour label where applicable, percent and meter, reset message, timestamp, revision, render failure. Ten examples cover progressing, first, next, exhausted, checking, absent, active zero, near limit, 80% warning and Max without this window. No staff operation. |
| Private frame · [shared UI](../../../packages/ui/src/private.tsx) 14–109, 244–309, 411–600 and [Admin](../../../apps/admin/src/staff.tsx) 645–719 | Brand, Admin and local rehearsal marker, language toggle with URL and document language, simulated passkey sign-in, checking, sign-out and error alert. Check status on unavailable view uses a fresh read for pending campaign recovery, otherwise reload. Visibility, expiry, restored page and peer-tab events refresh or clear the session. |
| Staff access · [session and console](../../../apps/admin/src/staff.tsx) 279–443, 645–669 | Actor, policy revision, Refresh and reason selector with blank, access review, case review and training. Dismiss the revision-change notice. A new identity or revision resets desk state. Selected delegated support and campaign views revalidate at 30-second intervals while visible and idle. Campaign details hide on failed verification. Reason gates many reads as well as changes. |

### Customer operations

| Surface and evidence | Controls, branches and visible outcome |
| --- | --- |
| Support queue · [inbox](../../../apps/admin/src/inbox.tsx) 562–643 | Newest unresolved accounts, refresh, no pending state, open and waiting counts, assigned-to-me count, update instant, selected account, eight more at a time, account selector and missing-purpose hint. Selection exposes Load inbox and, with independent grants, account activity. |
| Requests · [ticket list](../../../apps/admin/src/inbox.tsx) 35–61, 249–364, 497–558 | No requests, ten per page, newer and older requests, topic, state, short reference and updated time. Topics cover account, payments, subscription, usage, technical and feedback. Focused thread, linked order or usage reference when present, message time and author, internal notes, refund link marker and local mail state. Older and latest messages. Historical messages omit handling and composition. |
| Handle and reply · [thread controls](../../../apps/admin/src/inbox.tsx) 72–248, 365–495, 516–558 | Select unassigned or an agent, show an unavailable former assignee, save assignment. Choose open, waiting for customer or resolved and save status. Public reply and internal note have separate 1,200-character composers, buttons, guidance and draft fields. Eligible payment references support a link checkbox or optional order picker with plan, time and amount. Saved, email pending, locally captured or blocked, invalid text, reload, unconfirmed action and original-reason retry. |
| Account activity · [operations](../../../apps/admin/src/operations.tsx) 207–359 | Standalone label search, eight more accounts, or a second copy restricted to the inbox account. Select account, read status and page, previous, next and close. Ten per [page](../../../packages/contracts/src/operations.ts) 9. Read validates scope, revision, offset and snapshot. Changing the query drops the result. Failed load asks for refresh and retry. |
| Payments and reports · [results](../../../apps/admin/src/operations.tsx) 22–205 | Plan or top-up, USD total, UTC time, order, payment and refund states, refund amount, dispute, unmatched payout and empty page. Last recorded plan, unspent prepaid funds, open attempts, estimate basis, all-page plan totals and page-only model totals. Subscription sales on plan rows, purchased usage, promotions, goodwill, corrections, provider cost, estimated contribution and attempts. Dispatch time, historical plan, model, outcome and operation. Unknown amounts display under review. |

### Campaigns

| Surface and evidence | Controls, branches and visible outcome |
| --- | --- |
| Tools and list · [campaign desk](../../../apps/admin/src/campaign-desk.tsx) 321–433, 533–733 | Choose a reason, list or reload, create or discard draft. Rows show authorized label, draft, published or closed state and revision. Review offer, add or cancel expense, select up to 20 for a report, remove one, clear, run with count, more campaigns. Returned result replaces the list. A recorded write clears selections. |
| Terms · [campaign form](../../../apps/admin/src/campaign-form.tsx) 14–204, 333–636 | Identifier, shared or personal format, Portal only, opted-in simulated email or unlisted distribution. All eligible, never subscribed, former, new since UTC, current plans or selected accounts. Conditional plan checks and account list. First-month discount by plan or credit amount and days. UTC start and end including milliseconds, total count, budget, per-account count or unlimited, combination flag. Existing identifier, format and benefit type locked. Invalid-field focus and alert. |
| Review, edit, publish, close · [preview](../../../apps/admin/src/campaign-form.tsx) 207–330, 630–674 and [review](../../../apps/admin/src/campaign-desk.tsx) 194–318 | Compare changed fields and previous revision. Show distribution, audience, dates, limits, combination rules, credit life or each plan's discount, first charge, renewal, provider ceiling, fee and full-usage contribution. Edit or discard, preview, save, explicit pause to revise a live offer. Acknowledge estimated losses before publishing. Permanent close with confirmation or cancel. Closed entries have no edit or publish action. |
| Expenses · [expense](../../../apps/admin/src/campaign-desk.tsx) 38–192 | Advertising, sponsorship or partner category, USD amount and a supplied or generated reference. Field-level validation, review, confirm, reminder to reconcile the original action before another entry. |
| Acquisition report · [report](../../../apps/admin/src/campaign-report.tsx) 5–88 | Selection, UTC cutoff, limit, redemptions, unique accounts, held and remaining slots, budget, used, reserved and remaining amounts. Paid subscriptions, first renewal ratio and counts, unresolved, future and early refunds. Pretax collections and refunds, simulated fees, provider costs, estimated contribution, expenses and net contribution. Warn on held offers, open use, disputed payments, refunds or renewal review. Joint reports count shared sales once. |
| Failure and recovery · [decision checks](../../../apps/admin/src/campaign-desk.tsx) 434–650 | Validate task, identity, version and selection where applicable. Range, denied, conflict and unavailable states. Unconfirmed action preserves original intent in memory. Same operator with the right grants sees a summary, replay effect and check button. Hide details on grant loss. Explicit sign-out or a new actor clears recovery. |

### Provider costs, publication and email

| Surface and evidence | Controls, branches and visible outcome |
| --- | --- |
| Provider costs · [staff](../../../apps/admin/src/staff.tsx) 22–38, 344–352, 443–481 | Owner with ledger enabled. UTC cutoff, Free spend against target, projection after the first day, normal, approaching, reached or exceeded alert. Access and sign-up remain open. Subscription, purchased, goodwill and promotional costs, prior alert months. Timed refresh at budget boundary. |
| Repeated requests · [incident controls](../../../apps/admin/src/staff.tsx) 482–541 and [pending work](../../../packages/ui/src/private.tsx) 81–89 | Case, account and scope, exposure at review, current hold and attempt references. False positive or loop stopped, native confirm or cancel. Independent reason, no resend. Pending work asks for cancellation and reconciliation. A completed decision clears only this pause. |
| Model review · [catalog](../../../apps/admin/src/catalog.tsx) 6–195 | Scope, source state, approved revision, last action and check, missed notifications, withdrawals, suspensions, changed conditions and model disclosures. Additions, restrictions, behavior, display or withdrawal show changed identity, family, developer, name, variant, context, output, tools, reasoning, cache, media, streaming, withdrawal and evidence. Effective ceilings exclude withdrawn and suspended models. Pending technical approval or rejection, including notice that stricter limits apply immediately. |
| Private release · [publication](../../../apps/admin/src/publication.tsx) 7–221 | Release, policy revision and eligible count. Freshness alert, publication permission, reader comparison, wait for correction, staged preflight and hold, discard stage, restored choices. Expand deployment reviews for model family, qualification or exclusion, developer, host, deployment, region, evidence, rate, primary or alternate route, Free marker, owner and retest date. |
| Editor and access · [release editor](../../../apps/admin/src/publication.tsx) 224–376 and [access list](../../../apps/admin/src/catalog.tsx) 195–219 | When ready, edit Free membership and the speed, everyday and complex picks for Free and all paid plans. Stage after validating three variants per group and two developers across included models. Compare current and staged paid inventory, Free list and six picks. Activate when allowed, or stage previous choices under current restrictions. Separate immediate suspend and resume for non-withdrawn models. |
| Email activity · [owner summary](../../../packages/ui/src/mail.tsx) 10–86 | Manual status check, busy, unavailable and empty. Counts for the last 100 test messages per family across accounts. Identity, billing and device families distinguish pending, service accepted, provider accepted, mail server delivery, problem, unknown, cancelled, stopped and cancellation requested. No recipient or message body. |

### Roles, plans and financial decisions

| Surface and evidence | Controls, branches and visible outcome |
| --- | --- |
| Roles and permissions · [editor](../../../apps/admin/src/staff.tsx) 39–258, 591 | Owner chooses new or existing role, edits name and 14 individual grants. Required 1–48-character name, character and duplicate checks, impact warning and assignee list. Save or discard dirty form before assignment. Saved grants or none, staff selector including inactive assignees, scope, assign or remove. An inactive assignee can be removed. |
| Account and plan changes · [management](../../../apps/admin/src/management.tsx) 497–766 | Independent target selector for an account or simulated plan terms. Account access inspection, active or inactive, suspend or restore a held account. Confirm device sign-out and automatic authority consequences. Restore retains spending settings and does not revive sessions or automatic billing. Back, confirm, action receipt, refusal, retry review or check original submission with original reason. |
| Subscription · [review](../../../apps/admin/src/management.tsx) 47–164, 408–427 | Current plan, cycle, term end, next term and outstanding proposal. No paid contract, inactive, cancelled and other blockers. Suggested paid plan and monthly or annual cycle, pre-tax estimate, unchanged hint, review suggestion or cancellation. Explain customer confirmation and paid access through term end. |
| Plan terms · [revision editor](../../../apps/admin/src/management.tsx) 165–407, 440–495 | Choose paid plan, compare active versus draft or scheduled version and affected count. Draft monthly and annual USD, optional weekly and five-hour percentages, normal and peak concurrency, effective UTC time against server time. Invalid summary, preview replacement or activation, affected count, notice preview and owner-only approval. A scheduled version blocks drafting. [Isolated prices](../p08-evidence.md) are separate from checkout. |
| Refunds · [finance](../../../apps/admin/src/finance.tsx) 33–201, 228–278, 380–406 | Expand permitted account. Enter order reference and inspect. Show account, order, revision, plan, requested amount, filing time, pending use or payment, blocked approval and subscription or top-up consequences. Approve eligible or deny ineligible. Pending blocks both. A blocked approval can still allow denial. Review reference, amount and original-method destination, cancel or record. |
| Adjustments · [forms](../../../apps/admin/src/finance.tsx) 109–169, 204–227, 279–378 | Verified error reference and correction USD up to seven decimals, or recovery reference, goodwill USD up to six decimals and 1–3,650 days, default 30. Review restores original balance or adds credit, plan unchanged. Invalid, refused and uncertain states. The contract's evidence-only [dismissal](../../../packages/contracts/src/staff.ts) 107–114 has no control in this desk. Keep exceptional handling in the reviewed process. |
| Permission exercise · [staff](../../../apps/admin/src/staff.tsx) 354–373, 608–642 | No assigned access or a fieldset per resource. Action-labelled buttons for the grants below, disabled without grant or reason. Campaign-specific buttons limited to the campaign resource. A check records the permission decision only. |

## Role and scope map

The [14 grants](../../../packages/contracts/src/staff.ts) 19–34 are individually assignable. [Staff projection](../../../apps/api/src/access/staff.ts) 56–63, 247–317 supplies current resources and enabled features. It supplies all grant names on owner resources. This does not make every task meaningful on every resource. Keep every server-side decision independent of menu visibility.

| Effective scope | Where it applies | Negative control for review |
| --- | --- | --- |
| Owner | Directory, roles, assignments, ledger costs and incidents, mail totals and plan activation. Feature configuration still applies. | No delegation of platform ownership through a role. No public status publication authority follows from these controls. |
| Account · `support` | Active queue resource, tickets, assignments, replies, notes and status. | Assignment conveys no refund approval or payment history. A refund link needs separate current order visibility. |
| Account · `payment.read` or `report` | Payment projection or plan, model and usage projection respectively. Can combine under one history. | Only support plus the matching read permission shows embedded history. An investigator cannot adjust funds. |
| Financial resource · `refund`, `correction`, `goodwill` | Independent inspect and decide, evidenced correction, or expiring credit. [Grant check](../../../apps/api/src/access/staff.ts) 330–375. | Verify each alone. Payment read and support cannot substitute. Do not require an added approver for an authorized eligible refund. |
| Account · `suspension`, `subscription.edit` | Access control or renewal proposal and cancellation. [Management policy](../../../packages/database/migrations/021-management.sql) 158–192. | Staff cannot provide the customer's purchase consent. |
| Global catalog · `plan.edit` | Simulated terms and drafting. | Owner alone approves a plan revision. No catalog publishing authority follows. |
| Global catalog · `catalog.review`, `catalog.publish` | Review exposes the desk, approve and reject. Publication and model access also require publish. [Projection and writer](../../../apps/api/src/publication/store.ts) 98–122, 144–169, 197–217. | Publish alone does not open the desk. Reviewer alone sees no staged selection or publish action. |
| Campaign resource · `campaign.edit`, `campaign.publish`, `campaign.expense`, `report` | Create or edit drafts, publish or close, enter expenses, read aggregate results. Live edits require edit and publish. [Campaign authority](../../reference/access-control.md#private-campaign-authority). | Expense or report alone receives no audience details or promotion codes. Account report cannot grant campaign access. |

## Prioritized changes and acceptance tests

P1 means that a decision or its recovery can be misunderstood. P2 covers task friction and accessibility. P3 covers finish. These are UX priorities. No unauthorized write or duplicate payment is inferred from the interface. Suggested labels below are examples.

### AD-01 · P1 · Retain the original financial decision

**Source.** [Finance](../../../apps/admin/src/finance.tsx) 170–239, 343–402 displays an unconfirmed alert but leaves “Record decision” and “Cancel” available. The same button reuses the existing decision while mounted. Closing the disclosure resets it. Changing the shared reason remounts the desk. A later review generates another identity. “Inspect the request again” cannot describe a correction or goodwill-only form. [Finance recovery](../../reference/commerce.md#claims-and-decisions) depends on the original identity.

**Observed in [R4](evidence.md).** The coordinated isolated Chromium probe used an intercepted staff view with one goodwill grant, EN and TR at 320 and 1180 px. In all four runs changing the reason to Training closed the review. After re-entry the finance command was submitted. HTTP 503 left Record decision enabled. Its second click reused the decision ID. Closing and reopening cleared the warning and confirmation. Reviewing the same reference and amount generated a new ID. No financial persistence was involved. This demonstrates loss of recovery context only.

**Change.** Separate draft, submitting, unconfirmed, refused and recorded. Keep the submitted intent above the disclosure and keyed to the authorized actor and resource. Summarize account, action, amount and reference locally. Suppress new matching decisions until reconciled. Example for an unknown goodwill grant, “Credit unconfirmed. Recheck the original decision before issuing another credit.” Distinguish a read-only receipt check from a replay that could apply the original grant. Route lost local state to authorized reconciliation.

**Accept.** For approval, denial, correction and credit, interrupt once before receipt and once after commit. Collapse, reopen, change reason and refresh. Recover the same decision only under current authority. Verify one posting at most and a local receipt. After recorded refusal require a fresh review. On grant loss, sign-out or operator change, hide details and block replay. Extend [finance journey](../../../tools/accounts.mjs) 1258–1305.

### AD-02 · P1 · Say when a check can apply an action

**Observed.** [Management](../../../apps/admin/src/management.tsx) 545–569, 639–675 and [support](../../../apps/admin/src/inbox.tsx) 458–490, 519–541 resend the original command under “Check action” or “Check inbox action”. An original command that never reached the service can still take effect. Support refers to a “reply” even for assignment, status and note. Switching management targets hides unresolved work for the previous target. [Campaign recovery](../../../apps/admin/src/campaign-desk.tsx) 605–649 already explains first application.

**Change.** Add an authorized pending-actions list and intent-specific copy, e.g. “The suspension is unconfirmed. Retrying may suspend this account now.” Show the original reason, target and effect before “Retry original suspension”. Prefer a distinct status-only read where supported. Never submit on opening the list.

**Accept.** Interrupt an assignment, internal note, public reply, suspension and activation both before receipt and after commit. Switch targets, change reason and revoke a grant. Recover only with the original authority and identifier. Preserve one decision and at most one outbound intent. Extend [lost reply](../../../tools/support-journey.mjs) 191–218 and [management recovery](../../../tools/management-journey.mjs) 32–57.

### AD-03 · P1 · Bind investigation and action to one verified account

**Observed.** Inbox, global activity, management and each open financial disclosure select accounts independently. [Management](../../../apps/admin/src/management.tsx) 639–644, 714–764 confirms by label. [Operations](../../../apps/admin/src/operations.tsx) 277–354 may simultaneously show another label. The finance reviewer must re-enter an order reference after finding it. The final financial review does include the identifier.

**Change.** Use a single account context for related tasks, including a short, disambiguating reference and active or suspended status. Clearly label independent tabs if retained. From a permitted payment row, offer “Inspect refund request” with fresh server readback. Bind every review to the selected resource, actor and revision. Keep the direct authorized-reference path for a refund reviewer without history access. Never include private context in a public URL.

**Accept.** Use two similarly labelled accounts. Open A's ticket and B's history. Verify the scope at each transition and confirmation. Switching to B must never retain a staged operation for A as actionable for B. An unresolved submission stays attached to A. A payment reader without refund authority sees no decision buttons.

### AD-04 · P1 · Separate effective access changes from training and checks

**Observed.** Selecting “Training” leaves effective test mutations available. [Role controls](../../../apps/admin/src/staff.tsx) 104–255 warn that all assignees are affected, but save and assign immediately. [Permission checks](../../../apps/admin/src/staff.tsx) 608–642 repeat labels such as “Approve refund” well below their explanatory text. [Authorization](../../../apps/api/src/access/staff.ts) 72–126 records an exercise separately. A recorded grant check alone does not establish scope suitability, service availability or prerequisites such as catalog review.

**Change.** Isolate “Test permissions” behind one scope and capability selector and an explicit “Check permission” button. Use “Training is an audit reason. Confirmed changes affect this test account.” Show saved versus proposed grants, affected staff and scope before saving or assigning. Identify missing dependencies, e.g. “Catalog review is also required to open this desk.” Retain dirty-form blocking.

**Accept.** Check, save, assign and remove using keyboard and touch. Only the latter three can change access. Confirm the actual delta for a role assigned on multiple resources. Discard and stale-policy conflicts must change nothing. Keep inactive assignment removal available and an inactive grant disabled. Verify publish-only, review-only and both together.

### AD-05 · P2 · Give each role a navigable starting point

**Observed.** [Staff shell](../../../apps/admin/src/staff.tsx) 377–642 starts with “Staff access” for every operator. Deep sections sit behind all preceding tool groups, with a second “Account activity” inside support. A user without assigned resources reaches the exercise section to learn that fact.

**Change.** Add a role-filtered task menu, skip-to-work link, active destination and contextual heading. Use the map below. Keep owner-only setup off routine case pages. Start at the assigned queue or first permitted task. For no grants show “No assigned access. Ask the platform owner to assign a role and scope.” Keep refresh and sign-out available.

**Accept.** At 320 and 1180 px reach any permitted primary task without traversing another form. Test direct destination, history, reload and policy change with authorized private fixtures. Move focus to the heading on navigation. Escape without choosing a compact-menu item returns to the trigger. Remove disallowed destinations and clear stale data on grant loss.

### AD-06 · P2 · Make purpose and draft loss local to a task

**Observed.** [Console state](../../../apps/admin/src/staff.tsx) 331–441, 591–607 uses one reason and shared change counters. Changing the reason remounts the campaign, management, financial and history views. Refreshing the queue also invalidates unrelated reviews. A revision change has a notice, while a voluntary purpose change can clear an unsubmitted campaign silently.

**Change.** Present the reason near each audited action with an explicit task scope. Keep it visible during review. Warn before voluntary navigation discards an unsaved form. For required access invalidation, clear immediately and announce what must be reviewed again. Use an inline refresh for a queue and name wider refreshes accurately.

**Accept.** Begin an unsaved campaign and a subscription review, refresh the queue and change purpose. Verify no silent draft loss, no submission with a stale reason and no cross-account reuse. Revoke the role during a dirty edit. Clear affected data immediately on detection without a blocking prompt.

### AD-07 · P1 · Place the refund decision beside its review

**Capture and source.** In the [320 × 850 English refund rehearsal](../../../tools/accounts.mjs) 1272–1279, staging approval removed the initiating button. Focus was on the document body. The visible next task was a usage correction. Seven adjustment controls were between the review and the decision. At scroll position 5,781, Cancel began 1,388 px and Record decision 1,433 px below the top of the viewport. [Finance](../../../apps/admin/src/finance.tsx) 253–375 renders the confirmation after both independent forms. The confirmation has no dedicated focus transfer.

**Change.** Place a focused inline review directly after the inspected order. During review, keep competing edits outside the active task. Name the action and amount, e.g. “Approve USD 5.00 refund”, with the destination, current plan and resulting rights above the buttons. Make the return action “Back to request”. Send focus back to the order after cancellation or to a scoped receipt on success.

**Accept.** With all three finance grants at 320 and 1180 px, stage each decision using Enter and touch. The next keyboard stop must belong to the correct decision. No unrelated inputs can intervene. Announce the summary once. Repeat with one grant, a pending hold and customer withdrawal before confirmation. A withdrawn claim must stop approval and show a refreshed outcome.

### AD-08 · P2 · Show complete dates and selected targets at narrow widths

**Capture and source.** At 320 px Turkish, the [campaign fields](../../../apps/admin/src/campaign-form.tsx) 27–42, 548–567 retained only the tail of the date and time in the visible portion of 194 px native inputs. The English [target selector](../../../apps/admin/src/management.tsx) 729–747 cut off the end of its placeholder. On the same screen the [catalog](../../../apps/admin/src/catalog.tsx) 76–105 uses local dates without a zone, while operations uses UTC and finance uses a local offset. The [trial preview](../../../apps/admin/src/campaign-form.tsx) 270–300 already formats full UTC values.

**Change.** Put a readable UTC value under both date controls and update it on edits. Keep the raw value and millisecond precision. Use a short placeholder such as “Choose target” and show the full selection directly below. Display one explicit time basis for operational review, with local time secondary where useful.

**Accept.** In both offered languages, compare a UTC day boundary, an unrelated edit preserving fractional seconds and two values differing by one minute. At 320 px and enlarged text, operators must be able to read and verify every component without horizontal scrolling inside a field. Compare the same event across related desks.

### AD-09 · P2 · Make invalid values actionable

**Capture and source.** In the [English plan draft](../../../tools/management-journey.mjs) 123–135 at 320 px, monthly USD 24 and annual USD 300 triggered the combined annual price, window, capacity and date alert. The active element remained a button. [Draft validation](../../../apps/admin/src/management.tsx) 239–258, 351–361 does not move focus or give the specific allowed amount. [Adjustment validation](../../../apps/admin/src/finance.tsx) 289–346 shares one ID and amount warning across forms. [Campaign validation](../../../apps/admin/src/campaign-form.tsx) 373–447 demonstrates field-level messages and focus.

**Change.** Associate the specific error with its field and focus the first invalid input. Example, “Annual price must be between USD 24 and USD 288 for this monthly price.” Place precision, allowed range and reference format guidance before entry. Clear only the corrected error.

**Accept.** Test zero, one cent below, exact boundary, one cent above, missing weekly limit, peak below normal, effective date at server time, malformed reference and seven versus six decimal places. Verify keyboard focus, audible error, preserved unaffected values and zero submissions on invalid input.

### AD-10 · P2 · Keep casework and its audience clear

**Capture and source.** The 1180 px English and 320 px Turkish threads separate the amber internal note from the public composer. At narrow widths the account context is several scrolls above the composer. The queue shows counts but no owner or state filter. [Inbox](../../../apps/admin/src/inbox.tsx) 136–246, 407–455, 562–641 retains separate ticket drafts within a desk. Selecting another account replaces that desk. An authorized thread may also show a second “Account activity” heading identical to the standalone heading.

**Change.** Keep account, ticket, status and destination near the message action. Preserve separate forms and “Internal note · staff only”. Add “Assigned to me” and “Waiting for customer” filters using authorized queue data. Name embedded history “Activity for this support account”. Warn before voluntarily abandoning a draft without storing sensitive content in browser storage. Distinguish saved, captured, blocked and pending outcomes beside the composer.

**Accept.** Compose both messages, save a note and change status, then switch tickets and accounts. Verify only the intended draft survives in its authorized context. No internal note appears in a reply or notification. Remove payment-read during composition and confirm the refund link is unavailable. Verify historical pages are read-only and a stale thread requires a fresh read.

### AD-11 · P2 · Keep reporting scope visible while comparing figures

**Capture and source.** The 320 px English activity view is 13,989 px high including the other desks. Its plan totals and model totals share the same visual treatment despite covering different ranges. The headings correctly distinguish them. The dispatch list shows the operation while the financial aggregates count attempts. Zero matching search results have no explicit message. See [operations](../../../apps/admin/src/operations.tsx) 60–160, 275–355 and [report styles](../../../apps/admin/src/operations.css) 1–37.

**Change.** Separate “All activity by plan” and “Models on page 2” with the scope attached to each subtotal. Label the estimated margin basis and distinguish an operation from an attempt. Group charges, corrections, cost and contribution in a comparison table on wide screens, with a single definition list per row on narrow screens. Show “No matching accounts. Clear search.” Preserve denied, no data, pending and zero as distinct states.

**Accept.** Page across eleven records. All-page amounts stay fixed, model totals follow the page, and a stale snapshot forces a new read. Check payment-only, report-only and combined access, unknown contribution, negative contribution and credits. Close history and return focus to the originating result. Reuse [pagination checks](../../../tools/management-journey.mjs) 3–29.

### AD-12 · P2 · Separate technical review, release and immediate model access

**Capture and source.** The 320 px Turkish technical decision sits just above the release heading. The deployment disclosure expands 19 entries in the rehearsal, bringing the document to 14,909 px. At 1180 px the six picks occupy separate full-width selectors. [Access controls](../../../apps/admin/src/catalog.tsx) 195–219 send suspension or resumption directly. [Publication](../../../apps/admin/src/publication.tsx) 89–182, 224–376 shows a generic rule when a recommendation is invalid.

**Change.** Show “Technical source”, “Active release” and “Staged changes” with independent revision and status. Put active restrictions first. Filter deployment evidence by affected model and disposition. Place Free and paid picks in parallel columns on wide screens. Identify the exact missing or duplicate pick. Preview model and impact for immediate access changes, with a short path to urgent suspension. Keep the existing freshness and promotion gates.

**Accept.** Review a withdrawal and a reduced ceiling alongside a display-only change. Confirm restrictions remain effective after rejection. Change eligibility during editing and expire staged readback before activation. No stale activation or silent substitution. Stage prior choices against current restrictions. Repeat with review alone and both grants.

### AD-13 · P2 · Make long campaign work resumable

**Capture and source.** [Campaign list and reset](../../../apps/admin/src/campaign-desk.tsx) 321–431, 548–578, 650–727 has forward paging, no previous-page control and no dedicated zero-item message. A new response replaces prior work. [Draft preview](../../../apps/admin/src/campaign-form.tsx) 275–329, 637–670 gives per-plan detail and loss warnings. At 320 px the English live edit reached 14,116 px including unrelated desks. [Report](../../../apps/admin/src/campaign-report.tsx) 29–85 presents 21 metrics in one grid.

**Change.** Add an explicit empty state, list return with position, and a persistent selected count with the 20-item maximum. Divide the draft into audience, benefit, dates and limits, then impact. Highlight the lowest contribution and the effect of pausing before saving. Group report results by redemptions, budget, renewals and contribution. Put provisional status and reasons beside financial totals.

**Accept.** Select across two pages, reach 20, remove one and return from a joint report. Compare duplicate sales counted once, zero and unresolved renewals. Exercise one losing plan among profitable options, a live edit, a changed revision and grant loss. Preserve the pause and loss acknowledgements and never restore a forbidden audience.

### AD-14 · P2 · Put operation failures where the operator can act

**Capture and source.** The Turkish 320 px pending-work alert appears above the staff heading. The provider-cost heading starts at y = 1,973 px. [Repeated-request controls](../../../apps/admin/src/staff.tsx) 482–541 show attempt identifiers and held exposure but offer no reconciliation route. A restricted user after grant removal sees a conflict, a separate access-change notice, a reason selector and “No assigned access.” [Shared feedback](../../../packages/ui/src/private.tsx) 544–596 is at page level.

**Change.** Give an affected incident an inline status with a safe next step such as “Work remains pending. Check the queue and reconcile sent attempts.” Link only to available, authorized investigation tools. Otherwise identify the responsible operator. Consolidate access-loss feedback, explain when to sign in or refresh and suppress irrelevant action inputs. Keep a single spoken result.

**Accept.** Refuse closure with pending work, use the correct recovery path, then refresh and retry once. A late receipt must not cause another dispatch. On assignment removal, clear affected data and focus the new access status. Verify mail summary failure also has a local retry and leaves independent work available.

### AD-15 · P3 · Refine spacing and action hierarchy

**Capture and source.** The English 320 px suspension review put “Go back” and “Confirm action” 1 px apart vertically, with identical outline styles. “Review account access” and “Review subscription” touched. [Management styles](../../../apps/admin/src/management.css) 1–26 do not lay out the row wrappers. [Shared styles](../../../packages/ui/src/private.css) 37–123, 189–235 give nested sections matching outlines and large reference blocks. In [finance](../../../apps/admin/src/finance.css) 1–7 the detail summary lacks the larger disclosure target used in [catalog](../../../apps/admin/src/catalog.css) 28–32. It measured 25 px high.

**Change.** Use a consistent wrapping action row with 8–12 px gaps and at least 44 px target height for primary controls and disclosure triggers. Promote one next action, keep Back visually secondary and use an explicit verb for destructive choices. Use restrained separators for subordinate content. Keep full references available on demand and in the final review.

**Accept.** At 320, 390, 768, 1180 and 1440 px, check pointer, touch and keyboard operation, visible focus, large text and long translated labels. No clipped option, obscured confirmation, overlapping target or accidental neighboring action.

## Proposed navigation and visual treatment

Use the signed-in header for Admin identity, environment, operator, pending decisions, language and sign-out. The initial sign-in should retain its single, clear action. In the console, offer a persistent task list beside one active work area at desktop widths. Collapse it to a labelled menu when two columns cannot fit. A task heading and compact account or release summary should precede the first input. Keep shared staff styling separate from customer navigation.

| Menu group | Destinations when authorized | First view |
| --- | --- | --- |
| Customer operations | Inbox, account lookup, account access, subscriptions, refunds and adjustments | Assigned work, then the selected account and current status. Reuse the same verified account context across related actions. |
| Models and plans | Technical review, private releases, model access, plan terms | Pending restrictions and reader differences before edits. Separate activation and immediate access controls. |
| Campaigns | Offers, expenses, acquisition reports | Visible list or aggregate-only view according to grants. Offer review retains revision, audience and impact. |
| Reports and operations | Account history, provider costs, repeated requests, email activity | Scope and as-of time, outstanding exceptions, then underlying records. History from support opens the same scoped reader. |
| Staff access | Roles, assignments, permission checks | Owner manages access. Delegated staff inspect their own applicable grants without receiving the directory. |

**Visual details.** Preserve the dark green typography and visible keyboard outline. With the [shared style values](../../../packages/ui/src/private.css) 1–124, the contrast formula on white gives approximately 14.14:1 for body text, 6.61:1 for the primary fill against white text and 6.15:1 for the blue outline. The control border is near 3.02:1 on white. Recheck it on tinted surfaces and at focus. These calculations cover the named color pairs only. Use tabular amounts, aligned labels, compact secondary references and a clear distinction between informational badges, clickable controls and errors. Fit task-level content before introducing an additional panel.

## Cross-role retest and strengths to retain

| Sequence | Required outcome |
| --- | --- |
| Owner saves a role, assigns it, a delegated staff member opens a case, owner removes access | Keep saved-permission preview and assignment lock. On current-policy read remove private data, announce the change, disallow the stale decision and preserve unrelated scope. Repeat after backgrounding and sign-in as a second operator. |
| Support prepares a reply, payment investigator opens history, refund reviewer decides while customer withdraws | Keep notes separate, verify current order visibility and permit only the customer's own refund preview. One final decision survives the race. No assignment, status change or reply confers authority to approve, withdraw or charge. |
| Reviewer approves technical evidence, publisher stages, evidence expires or an offer is withdrawn | Preserve effective ceilings, reader comparison, staged differences and guarded rollback. Review and publication remain distinct. Restore through a new reviewed release only. |
| Editor changes live terms, publisher loses a grant, expense operator records a cost, reporter compares offers | Keep explicit pause consent, loss warning, precise dates, aggregate-only reporting and same-intent recovery. No account list or code in restricted views. One shared sale counts once. |
| Subscription operator proposes a change, owner schedules new simulated terms, operator suspends and restores access | Preserve the explanation of customer consent, pinned terms and effects on automatic billing. No automatic session revival. Check notice preview, recorded decision, latest server state and unchanged historical amounts. |

For implementation review, repeat these cases with keyboard only, a screen reader, physical touch, 200% zoom and narrow reflow in both existing languages. Verify the operator, affected subject, original decision identity, one recorded effect or explicit refusal, focus destination and audible result. Use synthetic evidence only. Keep the [connected prerequisites](../entry-review.md#real-integration) separate.
