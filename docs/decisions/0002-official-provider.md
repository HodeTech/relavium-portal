# Portal ADR-0002 — Review one official inventory

**Product Phase 2 · Build Phase 5 · 2026-12-19 · Design baseline**

**Status** Accepted · **Date** 2026-12-19

**Related** [Decisions 89–91](../analysis/private/product-decisions.md#89-adding-new-managed-models)

## Context

Relavium must appear among provider choices. Other providers have independent catalogs. Importing all upstream listings would mistake technical availability for permission to sell.

## Decision

Catalog authors official technical definitions. Portal reviews them, applies commercial policy and publishes the approved views. Gateway decides at dispatch. Editing the same model independently in two dashboards would create competing revisions. The wire format and reserved identity path still require interoperability approval.

## Consequences

### Positive

Users can compare one set of offers across account and public views. A display edit cannot confer technical authority.

### Negative

Readers may lag during an outage. Use [publication and withdrawal controls](../reference/publication.md) and retain approved history.
