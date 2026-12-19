# Portal ADR-0007 — Start isolated individual pilot development

**Accepted scope** Development in isolation · **Date** 2026-12-19

**Decision owner** Relavium product owner · **Recorded by** Portal planning

**Authority** [Option A](../analysis/private/product-decisions.md#isolated-development) and [product ADR-0252](../../../Relavium/docs/decisions/0252-allow-isolated-managed-development.md)

## Context

A single P00-07 decision previously held all implementation until company, merchant, provider and product evidence was complete. The owner will handle the three commercial workstreams in parallel. The first technical questions concern workspace choices, client contracts and behavior under test.

## Decision

Accept **P00-08** for the isolated scope in the [entry review](../roadmap/entry-review.md). Begin P01-01, R5-01 and C5-01 independently. Permit subsequent individual pilot work as its technical inputs become available. Keep all effects inside a controlled environment with synthetic data, local substitutes and external integrations disabled. Preserve existing approval requirements for dependencies, financial policies and shared contracts.

Keep **P00-07** for real integration. Product Phase 1, all commercial and processing evidence and explicit authority remain mandatory. The first real use can precede P10, so check the scope before each change. Require independent decisions for live checkout and public registration. This decision selects no vendor, buys no capacity, grants no permission to process customer data and leaves organization releases and cloud execution outside scope.

### Alternatives

- Waiting for all signatures would avoid rework but delay identity, usage and cross-client tests that need no external services.
- An external sandbox would exercise a vendor protocol early but require credentials, data transfer and terms before clearance. Local substitutes keep the same interfaces testable without those dependencies.

## Consequences

### Positive

- Teams can exercise a complete synthetic journey and identify incompatible contracts before committing spend. The [owner checkpoints](../roadmap/entry-review.md#owner-checkpoints) show when a missing agreement first affects real work.

### Negative

- Prices, merchant events and deployment behavior can differ from examples. Label each result by scope, hold incomplete tasks open and rerun affected checks on approved revisions. Never convert a fixture result into a service verdict.
- If a test reaches an external service, isolation becomes uncertain or authority changes, stop that path, restore the isolated configuration, review any exposure and invalidate affected results. Require a fresh scope check before resuming.
