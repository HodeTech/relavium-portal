# P11 — Organizations and Team Managed

**Product Phase 2 · Build Phase 5 · First commercial release · 2026-12-19**

[Roadmap](README.md) · [Status and evidence](tracking.md#p11) · [Verification](verification.md)

First commercial release, after the public individual pilot. Reuse account, inventory and financial services with explicit organization context. Keep personal entitlements independent.

**Product decisions** [1–6](../analysis/private/product-decisions.md#16-product-customers-and-revenue), [39](../analysis/private/product-decisions.md#39-team-pricing-model), [40](../analysis/private/product-decisions.md#40-team-managed-seat-options), [41](../analysis/private/product-decisions.md#41-team-managed-monthly-prices), [42](../analysis/private/product-decisions.md#42-minimum-team-managed-seats), [43](../analysis/private/product-decisions.md#43-team-managed-annual-pricing), [44](../analysis/private/product-decisions.md#44-team-managed-pool-contributions), [45](../analysis/private/product-decisions.md#45-team-managed-pool-controls), [46](../analysis/private/product-decisions.md#46-team-managed-usage-windows), [47](../analysis/private/product-decisions.md#47-team-managed-weekly-limit), [48](../analysis/private/product-decisions.md#48-team-managed-five-hour-limit), [49](../analysis/private/product-decisions.md#49-team-managed-extra-usage), [50](../analysis/private/product-decisions.md#50-team-managed-extra-usage-pricing), [51](../analysis/private/product-decisions.md#51-team-balance-recharge), [78](../analysis/private/product-decisions.md#78-first-pilot-scope).

**For this phase** [Customer navigation proposal](../standards/customer-workspaces.md) · [Workspace authority](../reference/access-control.md) · [Shared funding](../reference/money-and-entitlements.md) · [Test selection](../standards/testing.md)

## Work and acceptance

### P11-01 Separate workspaces and billing owners

**Depends on** [P10-07](p10-pilot-release.md#p10-07-review-the-first-operating-period).

Create organizations, invitations, membership, customer permissions and audit history. Separate staff privileges from workspace administration. Decide ownership transfer and seat-change timing before billing. Keep basic membership, management and BYOK-only participation free.

**Acceptance.** A user belonging to two organizations cannot view another workspace's usage or pay from a personal balance. Removing access takes effect on the next dispatch without deleting historical records.

### P11-02 Assign and bill mixed seats

**Depends on** [P11-01](p11-teams.md#p11-01-separate-workspaces-and-billing-owners).

Support Standard, Premium and Max seats with a minimum of three active Managed seats to activate. Apply the monthly and annual seat schedules, mixed assignments and per-member concurrency. Resolve reductions below the minimum explicitly.

**Acceptance.** Check $20, $50 and $100 monthly and ten months prepaid for twelve. Verify the seven, two and one mixed seat example at $340 monthly and $3,400 annually. Peak ranges are 10/20, 20/30 and 30/50 respectively.

### P11-03 Enforce the shared budget

**Depends on** [P11-02](p11-teams.md#p11-02-assign-and-bill-mixed-seats).

Contribute half the monthly list price per assigned seat. Apply the shared monthly pool, mandatory weekly limit at half the pool, optional member monthly caps and optional shared and member five-hour limits based on the weekly allowance.

**Acceptance.** The mixed team yields $170 monthly and $85 weekly. A request counts once against the pool and obeys every applicable cap. Both short-window controls default off. In the later Team review compare [F17](../reference/money-and-entitlements.md#five-hour-boundary) for enabled shared and member scopes separately. Preserve decision 48 and keep personal and Team clocks isolated. Changing one member cannot double-credit the pool.

### P11-04 Authorize Team Extra Usage

**Depends on** [P11-03](p11-teams.md#p11-03-enforce-the-shared-budget).

Implement administrator-funded purchases and individually permitted spending. Enable continuation only after a shared weekly or monthly limit, at 2.40 times provider cost. Default both spending and auto-recharge off. Separate administrator auto-recharge consent, threshold, amount and monthly cap. Verify the member and five-hour caps still govern authorized continuation. Notify on success or failure.

**Acceptance.** Reaching a member or five-hour cap never triggers paid continuation. No personal balance is used. A depleted shared balance stops paid work. Manual funding remains possible at the automatic cap.

### P11-05 Accept the Team workflow

**Depends on** [P11-04](p11-teams.md#p11-04-authorize-team-extra-usage), [R5-17](../../../Relavium/docs/roadmap/phases/phase-5-managed-inference.md#r5-17-support-organization-contexts).

Review invitations, mixed subscriptions, role changes during work, concurrent shared usage, caps, unused funds, billing history, recovery and scoped switching in the installed client.

**Acceptance.** Trace one workspace across annual and monthly examples. Receipts, aggregate reporting and per-member totals reconcile. Require evidence of tenant isolation and continuity for individual users.

## Phase exit

Team readiness is recorded independently. The first commercial release also requires Enterprise acceptance in P12.
