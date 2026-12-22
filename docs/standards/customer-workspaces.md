# Customer workspaces and administration

**2026-12-22 · Navigation proposal for design review · Individual pilot and first commercial release**

## What exists

The [private customer reader](../../packages/contracts/src/access.ts) returns a single individual scope and a Free plan. The [customer app](../../apps/portal/src/portal.tsx) can identify this account and its connected devices. The [offline design file](../../apps/portal/review/customer.tsx) also supplies synthetic usage. Its totals cannot establish a right to use a model or settle a charge. The [staff app](../../apps/admin) uses [independent authority](../reference/access-control.md#private-staff-calls). No customer role opens it.

[Individual pilot acceptance](../roadmap/README.md#release-boundaries) still requires the [dashboard and history](../roadmap/p08-operations.md). [P11](../roadmap/p11-teams.md) follows the first operating review, starting with the common organization model. [P12](../roadmap/p12-enterprise.md) reuses it for Enterprise. The first commercial release reviews all three audiences. No organization account, selector, authorization contract, sales capability or permission to launch is present in the individual build.

## Recommended navigation

Use one customer portal at `portal.relavium.ai`. Keep Relavium staff operations at `admin.relavium.ai`. An organization administrator is a customer. The [authority matrix](../reference/access-control.md#scope-check) governs grants. The screen names, grouping and interaction patterns below are recommendations, subject to review at P11 and P12.

| Question | Visible answer | Effect |
| --- | --- | --- |
| Who signed in? | Verified account in the header. Personal profile, language, credentials and CLI device management have a stable account location. | Account-wide changes explain their reach. An organization administrator cannot disconnect someone else's personal devices. |
| Where am I working? | Show personal scope and plan even when only one scope exists. Offer a workspace picker once another verified membership exists. On mobile keep the active name outside the drawer. | Open only a permitted workspace. A picker lists available memberships. A customer cannot select their own role. |
| Who funds this use? | Label the personal account or the selected organization and applicable funding before consent. Explain BYOK separately as use of the person's own provider. | A context change on the website cannot change an active CLI selection, activate paid work, give a seat or authorize fallback. |
| What can I do here? | Show **My usage** for eligible members and the appropriate access explanation for BYOK-only participants. Add **Management**, **Billing** or **Support** only for the relevant grants. | A person can have several permissions in one organization and different permissions in another. The person can move between their own use and management without a second customer login, subject to organization sign-in requirements. |

Use the same navigation conventions across plans. Separate customer applications for members and managers would duplicate identity, help and account recovery, and complicate switching when the same person does both. Combining all actions on one dashboard would put personal and organization totals beside each other without a clear owner. The recommended grouping costs an extra navigation step for some managers. Preserve the current workspace name and the personal versus organization report title across that step. Never use color alone.

## Screen map by audience

Read the rows as examples of independent permissions. A grant for one resource or action carries no implicit right to any of the others. In customer-facing copy use [Relavium Access](../product-scope.md#relavium-access) for the service.

| Selected scope and user | Default view | Additional destinations and boundaries |
| --- | --- | --- |
| Personal | Setup until first success, then Usage | One person's plan, balances, devices, invoices, privacy and help. A business invoice recipient does not create an organization. |
| Team participant using only BYOK | Access status | Explain the absence of an assigned seat. Keep local credentials and provider history local. Joining a workspace alone creates no paid seat. No empty chart suggesting a measured zero. |
| Team member with a seat | My usage | Seat type, own activity, applicable caps, current shared availability and why a request stopped. A member cap reserves nothing. No peer history or personal deductions. |
| Team administrator | Team overview, or My usage if also a seat holder | Membership, invitations, seats, pool, limits and authorized reports. Show member totals only under a scoped reporting grant. Purchases, member spending and auto-recharge remain distinct decisions. An administrator can manage without a paid seat. |
| Enterprise member | My access and own authorized activity | Show organization policy, access state and the internal help route. Never display a fictitious Team pool, personal Free allowance, contract terms or organization balances to an ordinary member. |
| Enterprise administrator | Organization overview | Authorized lifecycle, SSO, roles, access reviews, policy, audit and organization controls. On approved postpayment distinguish the monthly cap they can set from the credit limit Relavium controls. Administration alone cannot fund the account. |
| Enterprise billing delegate | Organization billing | Expose only granted statements and operations. Separate platform billing from metered use, and available, held and settled amounts from each other. A funding grant cannot approve credit, read personal invoices or change organization roles. |
| Enterprise support | Internal contact instructions or organization support | Self-Service administrators have standard support. Assisted administrators and designated technical contacts have priority support. A contact designation alone carries no administration or billing permission. |
| Relavium staff | Separate staff application | Require independently provisioned, action-specific staff access. Never include staff as a workspace or reuse the customer session. |

**Team.** Follow the [seat](../roadmap/p11-teams.md#p11-02-assign-and-bill-mixed-seats), [shared budget](../roadmap/p11-teams.md#p11-03-enforce-the-shared-budget) and [Extra Usage](../roadmap/p11-teams.md#p11-04-authorize-team-extra-usage) rules. Distinguish invitations from assigning a paid seat. The activation minimum applies to paid seats only. When shared availability and a member cap disagree, explain the binding limit. A member limit or a five-hour limit cannot trigger paid continuation. Show no paid continuation without the applicable shared exhaustion, permission and funding.

**Enterprise.** Follow [organization onboarding](../roadmap/p12-enterprise.md#p12-01-qualify-administration-and-deployment), [funding](../roadmap/p12-enterprise.md#p12-08-fund-the-enterprise-balance) and [support](../roadmap/p12-enterprise.md#p12-06-operate-support-tiers). Membership has no seat charge. Relavium Access is metered from the first request. Prepayment is the default. Never expose postpayment as a self-service switch. Preserve earlier liabilities and holds if funding changes. A payment interruption must not break independent BYOK.

## Switching and failures to review

1. **Enter.** Ask the service for permitted memberships. Show the current and destination names, product and billing owner before confirming a switch. Require any organization identity checks before exposing its data. An invitation, a business email domain or a URL is insufficient.
2. **Change.** Close open details and discard stale drafts, selections, cursors and export links. Cancel in-flight reads and ignore late responses from the previous owner. Key account and organization state by the authenticated subject, scope and authority revision. While loading, show the destination and a pending state without old figures. Announce the result and focus the new heading. Clear private views on sign-out.
3. **Enforce.** Re-evaluate session, membership, target, billing owner, action and current grants at the service for every read and write, including exports, queued delivery, audit and support links. A hidden navigation entry is only a usability choice. Recheck before a billable seat change, purchase or dispatch. Show a new preview after any relevant change.
4. **Lose access.** Remove stale organization data on revocation. A role downgrade should remove affected controls and any pending privileged preview. A removed member sees an explicit access-lost message and can choose another permitted workspace. Never silently return to personal billing or retry work. Preserve prior settlements with their original payer and keep unknown outcomes pending.
5. **Coordinate with CLI.** Follow the [organization handoff](../roadmap/handoffs.md) and [R5-17](../../../Relavium/docs/roadmap/phases/phase-5-managed-inference.md#r5-17-support-organization-contexts). Confirm the active account and payer on the initiating client. Verify resumption after role change, suspension and removal. Check an independent direct connection still works.

## Verification and remaining decisions

| Review | Example | Expected result |
| --- | --- | --- |
| P11-01 and P11-05 | One person manages A, holds a seat in B and has a personal plan. Open A's report, switch to B, then receive a late A response. | B shows only that member's authorized information. No A export, cached data, billing controls or peer details appear. Personal devices and entitlements are intact. |
| P11-02 through P11-04 | An administrator without a seat invites a BYOK user. A separate seated member hits a personal cap while shared capacity remains. | No implied purchase, seat, member spending or recharge. Explain that member's limit without triggering Extra Usage. |
| P12-01, P12-06 and P12-08 | Compare an Assisted technical contact, a non-funding administrator, an authorized payer and a payer in another organization. | Support, member management and payment are independent. Deny mismatched requests at the service and verify result, notification and audit scope. |
| P12-04, P12-05 and P12-07 | An approved postpaid organization is suspended with prior usage outstanding. | Explain the hold at the right level of detail, retain the liability and protect personal and Team funds. Verify reinstatement from the service. |

Before P11 billing, settle ownership transfer, last-administrator recovery, seat-change timing and reductions below the activation minimum. Review the precise customer grants, invitation lifecycle, reporting detail and export recipients before defining APIs. At P12 verify organization-specific identity, contract, data handling and deployment evidence. These are open implementation decisions. A visual study establishes no enforcement or release evidence.
