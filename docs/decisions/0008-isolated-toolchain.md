# Portal ADR-0008 — Private builds and local test services

**2026-12-19 · Accepted for P01 isolation only.** Codex, acting under the owner's delegated P01 technical decision authority. Portal engineering owns the pins and rollback. [ADR-0007](0007-isolated-development.md) limits every effect. This does not accept ADR-0004 or ADR-0005 for production.

## Context

[Product ADR-0016](../../../Relavium/docs/decisions/0016-api-framework-hono.md) and [ADR-0017](../../../Relavium/docs/decisions/0017-cloud-runtime-bun.md) set Hono and Bun. We need independent releases, a real transactional store and a small contract surface that a different Node application can read offline. [Experiments and repeat points](../roadmap/p01-evidence.md) cover the following set.

## Decision

| Boundary and maintainer | Selection and alternatives | Data, support and fallback |
| --- | --- | --- |
| Build · platform | Node 22.23.1, pnpm 10.34.10, Turbo 2.11.17, TypeScript 7.1.2 strict, Biome 2.6.11 and Playwright 1.66.1. Use a frozen workspace graph instead of independent lockfiles. | Build inputs only. Disable remote cache, telemetry and publication. [Node 22 LTS](https://nodejs.org/en/about/previous-releases) on Darwin arm64, target Linux x64 CI separately. Requalify on Node 24 before 22 maintenance ends. Direct package builds remain possible without Turbo. |
| HTTP · services | Bun 1.5.0 at the host, Hono 5.0.3 and Zod 4.6.7 for Fetch and strict validation. A Node-only framework would tie stream handling to another host. | Synthetic input only. On missing cancellation, drain or runtime support stop the affected build. Node tests remain available. Changing deployment runtime needs a product decision. |
| UI · web | React and React DOM 19.3.1 with Vite 8.4.4. Native controls, local CSS and no account cache. | Synthetic public fields. Revert one static directory. TanStack Router 1.171.0 and Query 5.108.9 add route and cache lifecycle work without a second route or remote read here. Tailwind 4.3.5 and shadcn CLI 4.24.1 would add a CSS toolchain and generated source to review. Revisit with P02 journeys and long histories. |
| Records · storage | PostgreSQL 16.16, Drizzle 0.45.4 with postgres 4.3.0. The test-only embedded distribution 16.16.0-beta.19 runs native PostgreSQL on a private socket. SQLite cannot exercise PostgreSQL roles and concurrent transactions. | Synthetic rows only. Use SQL migrations for grants and policies, typed queries for consumers. [PostgreSQL 16 support](https://www.postgresql.org/support/versioning/) through 2028-11-09. Stay on current minors. Fence writer and restore a clean backup on incompatibility. |

The npm manifests report MIT for pnpm, Turbo, Hono, Zod, Bun wrapper, React, Vite and the test database wrapper, Apache-2.0 for TypeScript, Playwright and Drizzle, MIT or Apache-2.0 for Biome and Unlicense for postgres. See the packaging clarification below for binary notices. PostgreSQL has its own license. See the [lockfile](../../pnpm-lock.yaml) for the transitive graph, including platform binaries. No redistribution approval. For rolling packages assume no guaranteed LTS. Review support, licenses, new install scripts and transitive changes on each pin change and before any release. Rebuild, repeat affected tests and retain the prior lock and artifacts. Pin regressions block adoption.

### Packaging clarification · 2026-12-20

The installed Darwin Bun package contains a manifest, README and executable. No standalone license or third-party notice file was observed. The embedded PostgreSQL wrapper declares MIT. Its README describes separate native binary terms. Review upstream PostgreSQL and bundled component notices separately before redistribution. Do not infer clearance from the wrapper license. Keep the pinned manifests, lockfile and required notices with any candidate.

The verified Linux x64 package matched the lock integrity. Its postinstall script matches Darwin's symlink hydration script. The Linux map lists 14 relative pairs under `native/lib`. Darwin has no pairs. [Workspace policy](../../pnpm-workspace.yaml) permits only the Linux hook. Run storage startup and restore after installation, since the hook itself ignores failed symlinks.

## Limits and consequences

- Better Auth 1.7.31 and its device plugin loaded under Bun. Keep them outside the workspace until P02 proves local linking, origin checks, revocation, staff separation and adapter migrations. Use synthetic principals only. Never implement a substitute authentication protocol.
- BullMQ 6.9.0 loaded but queue recovery and Redis 7 failover remain unqualified. [Redis licensing](https://redis.io/legal/licenses/) varies by release. Use a transactional PostgreSQL outbox for local durable delivery. This adds writer load and requires replay checks. Preserve [product ADR-0014](../../../Relavium/docs/decisions/0014-managed-metering-quota-and-billing.md) for metering. Resolve disputed safety rules in P00-05 and prove Redis rebuild before relying on real-time counters.
- Keep provider, identity, payment and status integrations disabled. No sibling imports. Exchange bounded versioned JSON independently of Zod versions. A future Relavium package needs a reviewed version, provenance, license, portable dependency closure and parity on Node and Bun. A private 0.0.0 workspace reference supplies none of these.
- Operational products, infrastructure, real client versions, retention and binding prices require their own evidence. Reject incompatible readers and keep the prior service available through the rollback window.
