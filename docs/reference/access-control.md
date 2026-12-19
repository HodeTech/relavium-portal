# Authorization and device state

**Product Phase 2 · Build Phase 5 · 2026-12-19 · Design baseline**

## Scope check

Resolve principal, authenticated session, tenant, billing owner, action, target, current membership and applicable policy. Evaluate all required grants at use. Reject missing or mismatched scope before disclosing a private record. A previously authorized historical settlement still belongs to its original owner.

| Actor | May act within | Independent approval or restriction |
| --- | --- | --- |
| Anonymous browser | Public prices, public offers and sign-in | Never sees pending models, cost or customer projections |
| Customer | Personal devices, plan, balance, payment documents, support and consent | Cannot choose an arbitrary payer or issue a refund |
| Personal billing owner | Read and change [spending permissions](service-contracts.md#spending-permissions) and confirm or withdraw an owned [subscription refund request](commerce.md#subscription-refund-review) | Withdrawal cannot approve a payout or authorize a replacement order. Require each opt-in separately. A saved method, staff role or device session alone cannot authorize a new debit. |
| CLI device | Its active account, approved context, usage and authorized model work | No staff actions or direct card operation. Recheck revocation before new work. |
| Team administrator | Workspace membership, seat allocation, caps and authorized purchases | Customer roles do not confer Portal staff powers. Team spending and recharge require separate controls. |
| Team member | Assigned scope and plan | Shared paid use needs the member-specific grant. No use of personal funds on denial. |
| Enterprise administrator | Own membership, monthly spending cap and eligible support | Relavium controls the total credit limit and postpayment approval. |
| Enterprise funding authority | Initiate and inspect a [prepayment](money-and-entitlements.md#enterprise-prepayment) for the explicitly authorized organization | Require the billing grant separately from administration and support. Only verified settlement credits funds. No self-approval of postpayment. |
| Assisted technical contact | Technical support for that organization | No administrative permissions by designation |
| Platform owner | Assign staff actions and approve eligible refunds | Financial policy and audit still apply. |
| Staff | Only explicit actions in authorized scope | Grant payment read, refund, correction, goodwill, plan edit, publication, suspension, campaign expense, report and support actions independently. |
| Internal service | Its named purpose and scoped event | Worker permission cannot extend the original grant to a new customer action. |

## Device and account transitions

1. Issue a pending challenge. The host shows the address and user code until a decision, timeout or cancellation. The portal presents the device and account before authorization.
2. Approval is single-use. Only the originating host can consume the result. Denial, expiry, duplicate poll or cancellation cannot activate another session. Respect server polling intervals.
3. Register one active device, notify its owner by email and expose last activity. Account limits aggregate across devices. No fixed CLI device count is imposed.
4. Revoking one or all devices prevents new admissions, invalidates refresh authority and preserves local credentials for unrelated providers. Preserve correlation for a dispatch already made. On sign-out clear private UI caches.
5. Account linking and recovery must establish control of the affected identity. A matching display name or unverified email alone cannot merge accounts. Do not duplicate a Free allowance. Device count or IP alone cannot justify a sharing warning.

Use [decisions 83–85](../analysis/private/product-decisions.md#83-pilot-sign-in-methods), [staff permissions](../analysis/private/product-decisions.md#93-internal-admin-roles) and [device policy](../analysis/private/product-decisions.md#106-connected-cli-devices). For every allowed case test a second account, a revoked grant and direct API access.
