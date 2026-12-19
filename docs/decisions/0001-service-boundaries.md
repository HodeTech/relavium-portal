# Portal ADR-0001 — Separate Managed services from execution

**Product Phase 2 · Build Phase 5 · 2026-12-19 · Design baseline**

**Status** Accepted · **Date** 2026-12-19

**Related** [Product scope](../analysis/private/product-decisions.md#16-product-customers-and-revenue) and [website ownership](../analysis/private/product-decisions.md#deployment-and-architecture-context)

## Context

A customer may use the same tools, agents and workflows through direct and Managed connections. Moving execution to Portal would change custody of local state.

## Decision

Keep inference egress and account services in Portal. Leave workflow execution and host state in Relavium. Use the [workspace map](../project-structure.md) as a proposal for deployable units. A separate repository per hostname adds coordination overhead for one shared set of account operations. A single release for every service couples dashboard changes to active streams.

## Consequences

### Positive

One service family can provide account and financial history across hosts. Independent deployment keeps web changes away from in-flight calls.

### Negative

Different service versions must coexist. Use compatible examples and promotion order from [release guidance](../runbooks/release.md).
