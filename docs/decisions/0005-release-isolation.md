# Portal ADR-0005 — Deploy account and streaming services independently

**Product Phase 2 · Build Phase 5 · 2026-12-19 · Design baseline**

**Status** Proposed · **Date** 2026-12-19

**Related** [Infrastructure study](../pilot-launch-review.md#4-mimari-yayın-ve-işletme)

## Context

Streaming lifetimes and customer-facing releases differ. A control plane restart could otherwise interrupt paid work.

## Decision

Test independent service artifacts, compatibility windows and graceful drain. Keep customer execution outside background workers. Compare the proposed two-site layout against one-site restoration, operational cost and measured availability. Geographic separation alone cannot establish safe writer failover.

## Consequences

### Positive

Web updates can leave admitted calls and settlement work intact.

### Negative

Mixed-version testing and operational overhead increase. Use [capacity and recovery checks](../roadmap/p10-pilot-release.md) before choosing the final topology.
