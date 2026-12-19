# Engineering boundaries

**Product Phase 2 · Build Phase 5 · 2026-12-19 · Design baseline**

## Responsibility

Use the [proposed module map](../project-structure.md) to assign each change. Keep domain calculations deterministic given explicit time, price and policy inputs. Pass infrastructure through small interfaces owned by consumers. Transport code authenticates, parses and translates. Domain rules decide. Storage retains evidence. UI renders the authoritative result.

Keep dependencies directional. A shared contract cannot import an application, browser state, storage entity or provider SDK. No gateway secrets or admin capabilities in public build artifacts. Test server-only imports against each eventual client build. A shared package change exercises all consumers and their supported versions.

## TypeScript baseline for the proposed stack

- Use strict checking. Parse unknown boundary inputs into domain types. Avoid implicit coercion, unchecked casts, assertion-based validation and silent defaulting of enum values.
- Distinguish tenant, account, offer, deployment, operation, physical attempt and posting identities. Separate amount, currency, token count, duration and percentage. A bare number is insufficient at a financial boundary.
- Represent pending, unknown, denied and confirmed outcomes distinctly. Handle state variants exhaustively. Preserve original failures internally only after redaction.
- Pass cancellation and deadlines through long-running work. Await or explicitly supervise asynchronous operations. Cleanup on cancellation and verify the persisted result before retry.
- Keep precision rules inside the financial domain. Pass a clock to calendar calculations. Test exact boundaries, concurrent writes and historical recalculation.

## Dependencies

Reuse approved libraries for authentication, credential storage, transport security and financial integrations. Keep vendor types in adapters. For a new runtime dependency record the need, alternatives, support and license evidence, transitive footprint, data access, rollback and owner in a [decision](../decisions/README.md). Use the actual lockfile and package manager once established. Avoid new dependencies for an isolated helper with no durable need.

A complete change includes observable failure behavior, relevant fixtures, documented ownership, deployment compatibility and a way to recover prior service without corrupting history.
