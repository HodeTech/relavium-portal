# Payments and entitlement changes

```mermaid
sequenceDiagram
    participant User
    participant API
    participant Merchant
    participant Records
    participant Worker
    User->>API: Confirm dated quote
    API->>Records: Protect order and campaign eligibility
    API->>Merchant: Request checkout
    Merchant-->>API: Verified result or pending status
    alt Verified success with no conflicting case
        API->>Records: Apply confirmed effects together once
        Records-->>Worker: Publish committed change
        Worker-->>User: Deliver notice and document
    else Pending or conflicting receipt
        API->>Records: Preserve order for reconciliation without activation
    else Verified rejection
        API->>Records: Close unsuccessful order and release unused holds
    end
    User->>API: Read current rights
```

**Product Phase 2 · Build Phase 5 · 2026-12-19 · Design baseline**

A browser redirect can happen before or after a merchant notification. The service reconciles both against one order. A confirmed result changes rights and records the effective term. Internal publication and mail can retry independently. An ambiguous payment preserves prior rights under the [subscription policy](../reference/commerce.md).

See [subscription refund review](../reference/commerce.md#subscription-refund-review) for F14. Withdrawal restores the original entitlement. A fresh quote and separate customer consent precede any subsequent payment.

## History and reversals

Separate cash collection, plan service value, credits and provider costs. Each report answers a different question. A campaign budget controls promised benefits. Actual contribution uses collected payments and realized costs. Corrections reference original postings. No price update rewrites a prior invoice.

The [funding contract](../reference/money-and-entitlements.md), [event rules](../reference/events-and-errors.md) and [reconciliation guide](../runbooks/reconciliation.md) specify which records to compare. Follow [consent boundaries](../decisions/0003-spend-authority.md).
