# Portal architecture

**Product Phase 2 · Build Phase 5 · 2026-12-20.** The [decision records](../decisions/README.md) distinguish approved boundaries from proposals. Option B approval covers production placement only.

| Design | Scope |
| --- | --- |
| [The Relavium provider in Catalog](catalog-portal-sync.md) | Maintain the official provider, approve its models and publish one list for Catalog, the portal and the CLI. |
| [Service topology](overview.md) | Service and failure boundaries. |
| [Identity and billing context](identity-and-tenancy.md) | Device approval and tenant context. |
| [Managed request lifecycle](request-lifecycle.md) | From queue to final settlement. |
| [Payments and entitlement changes](commerce.md) | Apply merchant outcomes and preserve rights. |
| [Shared Helsinki test host](helsinki-test.md) | Existing CX33, static reviews, isolated platform previews, resource limits and readiness checks. |
| [Production pilot on Hetzner](production.md) | Approved Option B topology, operating boundaries, regional risk and estimated costs. |
| [Deployment and continuity](operations.md) | Deployment, failover, recovery and independent UptimeFinch communication. |
