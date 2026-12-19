# Portal ADR-0003 — Separate selection, spending and payment consent

**Product Phase 2 · Build Phase 5 · 2026-12-19 · Design baseline**

**Status** Accepted · **Date** 2026-12-19

**Related** [Extra Usage](../analysis/private/product-decisions.md#1822-extra-usage-and-top-ups), [fallback](../analysis/private/product-decisions.md#37-paid-fallback-for-free-accounts) and [cards](../analysis/private/product-decisions.md#121-saved-payment-methods)

## Context

A saved card, connection, top-up or included limit could otherwise trigger an unintended charge. A work account may coexist with personal funds.

## Decision

Evaluate consent separately for the selected context, purchased spending, automatic paid alternatives, renewal backup and automatic purchases. Enforce the approved order for included and granted value. Blanket consent at login would bypass independent decisions.

## Consequences

### Positive

A denied request leaves unrelated funding and local work intact.

### Negative

More decisions must survive renewal, reconnect and revocation. Recheck [funding rules](../reference/money-and-entitlements.md) before each operation.
