# Customer and Admin Portal UX review

**29 December 2026 · Individual pilot · Original review at c46f205 · [Implementation and retests](delivery.md)**

[Plan comparison, billing and pricing evidence](plan-catalog.md) · [Customer dashboard and redesign](customer-redesign.md) · [Delivery and verification](delivery.md) · [Action plan](actions.md) · [Proposed menus and visual system](design.md) · [Evidence and repeat procedure](evidence.md) · [Measurements](measurements.csv) · [Prior UAT](../uat-2026-12-28/follow-up.md)

> This document, the domain studies and the source line numbers describe the original build. Use the [delivery record](delivery.md) for the subsequent changes, browser results and remaining checks.

**Start with the decisions that can cost money, send a message or change access.** A stale allowance can tell someone that spending is enabled after revocation. Changing display currency can reset a yearly choice. Staff can lose the identity of a pending decision by closing its section. Resolve these cases before accepting a redesigned journey. In parallel, prototype a task menu for Admin and direct access to reports, spending and billing prerequisites for customers.

## Scope and priority

Three domain reviewers examined the private screens, caller and reader behavior, translated copy, roles, critical controls, visual hierarchy and recovery. A coordinating reviewer ran a separate rendered review of both portals and cross-checked navigation, transaction continuity, design and the action plan. This is an expert review with local observations. Human comprehension, actual launch behavior and production effects remain unmeasured.

| Review and screen inventory | P1 | P2 | P3 | Total |
| --- | ---: | ---: | ---: | ---: |
| [Customer, navigation and support](customer.md#screen-and-interaction-inventory) | 2 | 13 | 2 | 17 |
| [Spending, plans, checkout and billing](commerce.md#screen-and-interaction-inventory) | 5 | 10 | 2 | 17 |
| [Staff console and role-specific desks](admin.md#screen-and-control-inventory) | 5 | 9 | 1 | 15 |
| **All open recommendations** | **12** | **32** | **5** | **49** |

P1 means a material risk of misunderstanding a consequential decision, its target or recovery. P2 means difficulty completing, finding, reading or recovering a task. P3 means visual or language refinement. These are recommended implementation priorities. The 49 items include source observations, scriptable failures, design judgments and one sample-only focus finding. None establishes an unauthorized debit, unintended disclosure, duplicate settlement or a new release verdict.

## The twelve priority cases

| ID | What can go wrong | What the next iteration must show |
| --- | --- | --- |
| CU-01 | “Check message” can submit the original support request after an interruption. Returning may show a locked empty form. | Explain the pending message and separate the read from a possible send. |
| CU-09 | Recovery can disconnect existing CLIs and cancel pending approvals without a clear explanation beforehand. | State those effects before verification and provide a reconnect path. |
| CX-01 | A failed read after an opt-out leaves the previous spending state on Usage. | Invalidate every affected surface until a successful current read. Preserve the earlier Models fix. |
| CX-02 | Renewal text appears when automatic collection is off. | Distinguish service end and an authorized next debit on every surface. |
| CX-04 | During renewal retry, the cancellation sheet replaces the future retry deadline with an earlier date. | Label the ended term and retry window independently. |
| CX-05 | Withdrawal omits the original cutoff and puts focus on the terminal confirmation. | Explain closure, timing and restoration before a deliberate separate decision. Preserve refund-specific exchange help. |
| CX-09 | Choosing a different estimate currency drops Annual selection in the reviewed fixture. | Keep the selected term through preference readback. Reconfirm any changed quote. |
| AD-01 | Closing an unresolved financial review removes the in-page warning. A new review can create another decision identity. | Preserve the unresolved operation and reconcile it first. See [R4](evidence.md#check-log). |
| AD-02 | A staff “check” can still apply a support or management command. | Clearly distinguish read-only status from a same-command retry. |
| AD-03 | Separate selectors can put an investigation and intended action on different accounts. | Show the verified subject and clear stale review on every target change. This is a usability risk from source review. |
| AD-04 | Permission testing uses effective-action verbs. The Training reason does not itself simulate an action. | Separate rehearsal from actual changes and preview the exact access difference. |
| AD-07 | Staging an approval can put the next decision below unrelated financial forms and lose focus. | Put the review and actions together and focus a safe starting point. |

## What to preserve and what to change

**Customer.** Keep the recognizable identity, restrained palette, owner and plan context, desktop rail and compact menu. The keyboard study reached the right heading on 128 selections in the separate design sample. In the authenticated TR 320 example, opening the populated report moved spending from y=894 to 5,006. The current page also splits every quick top-up amount at 320. Group the existing nine destinations, allow safe return navigation, keep spending and request history independently reachable and put the missing setup step before a blocked payment action.

**Admin.** The owner view at EN 1180 contained 125 rendered controls including disabled controls, over 6,023 px, without a task navigation landmark. One later TR 320 support state reached 13,067 px. A restricted worker's initial TR 320 state had 19 controls. Keep the current grant boundaries, role-specific reduction, audit context, loss acknowledgements and ability to restore prior choices through a new release. Give each operator a useful starting task and one visible target. Move permission testing to a dedicated tool.

**Shared quality.** Language, errors and status belong at the decision. A header alert alone does not help someone several screens below it. Compare actual EN/TR screens with [the visual specification](design.md). Use localized legible numbers, explicit recipients and reasons, stable focus, text alternatives for charts and clear distinctions between last-known, unavailable, pending and final.

## Review boundary and next checkpoint

The [evidence log](evidence.md) separates static previews, the standalone design study, the authenticated private harness and targeted scripted responses. The full account and device harness passed with temporary diagnostics. All 472 document-width observations across eight widths fit the viewport. This does not prove the content of every native field was visible. Page count, interaction count and checkpoint count are different measures.

The initial review produced documentation and a local review artifact. Direct dependencies remain in [P08](../p08-operations.md), [P09](../p09-campaigns.md), the [register](../tracking.md), [handoffs](../handoffs.md) and [decision coverage](../decisions.md). The [action plan](actions.md) tracks the subsequent isolated work. Real participants, assistive technology, physical devices and connected acceptance remain open.
