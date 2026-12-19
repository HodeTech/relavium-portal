# Portal ADR-0004 — Recover financial state from durable records

**Product Phase 2 · Build Phase 5 · 2026-12-19 · Design baseline**

**Status** Proposed · **Date** 2026-12-19

**Related** [P04](../roadmap/p04-usage-ledger.md) and [Product ADR-0014](../../../Relavium/docs/decisions/0014-managed-metering-quota-and-billing.md)

## Context

Concurrent gateways and delayed provider results can make a fast balance view disagree with recorded spending.

## Decision

Treat durable financial postings and protected reservations as the recovery authority. Use short-lived coordination only with a verified durable counterpart. Reconcile external events by identity. A cache alone loses history on failover. Replaying every uncertain request risks duplicate provider spend. Validate this design under controlled failures before accepting it.

## Consequences

### Positive

Loss of coordination can pause new spending without erasing completed work.

### Negative

Safe recovery may take longer. Document explicit recovery owners, exposure aging and [restore evidence](../runbooks/recovery.md).
