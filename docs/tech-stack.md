# Technology evaluation

**Product Phase 2 · Build Phase 5 · 2026-12-19 · Design baseline**

Use the [original proposal](analysis/private/product-decisions.md#deployment-and-architecture-context) for background. The table covers the original candidates and broader qualification work. The [selection record](#selection-record) identifies the narrower set in use. The UptimeFinch product decision is recorded separately. This evaluation authorizes no software dependency, service purchase or deployment.

| Area | Candidate and reason to test | Required evidence before selection |
| --- | --- | --- |
| Workspace | Strict TypeScript, pnpm workspaces and Turborepo for shared checks | Independent application builds, affected dependents and reproducible lockfile on the approved runtime |
| Web | React, Vite, TanStack Router and Query, Tailwind and shadcn/ui for typed screens and shared controls | EN/TR, keyboard, large histories, isolation of browser caches and sanitized errors |
| Services | Bun, Hono and Zod for typed boundaries and streaming | Disconnect propagation, backpressure, runtime compatibility with shared packages and identity libraries, graceful drain |
| Storage | PostgreSQL, Drizzle, row-level controls and Redis for short-lived coordination | Isolation under pooling, transaction retries, migration compatibility, failover and rebuild without extra spend |
| Identity | Better Auth, device approval and later SAML or OIDC | Account linking, revocation, staff separation and organization lifecycle |
| Operations | Docker Compose, Caddy, GitHub Actions, OpenTelemetry, Prometheus and Grafana | Separate release and rollback paths, redaction, isolated credentials, usable alerts |
| Hosting | [Approved Hetzner Option B](decisions/0010-pilot-production.md) with FSN1 and HEL1, NBG1 in reserve, off-site encrypted copies and managed secret custody | Current quotes, permitted locations, real capacity and recovery measurements. Separate infrastructure from provider spending. |
| Public service status | [UptimeFinch is selected](decisions/0006-uptimefinch.md). Its stack and host are evaluated in the separate HodeTech project. | [Joint evidence](roadmap/verification.md#uptimefinch-acceptance) for independence, scope, privacy, coverage, delivery and cost. |
| Email | [HodeConnect](decisions/0013-hodemail.md) for all product email. Rehearse REST v2 with a synthetic sink. | [Per-purpose qualification](reference/hodeconnect.md) including sender, content, delivery evidence and recovery |
| External contracts | A single approved MoR, authorized models and exchange rate sources | Dated capability records for each integration and a safe result on dependency failure |

## Selection record

For changes to the [P01-01](roadmap/p01-foundation.md#p01-01-test-the-stack-and-record-the-choices) selection, record version, support window, license, runtime and platform constraints, owner, alternatives, evidence and fallback in an ADR. Check installed tool documentation before changing build behavior. Validate release economics again at [P10](roadmap/p10-pilot-release.md).

[ADR-0008](decisions/0008-isolated-toolchain.md) records the isolated subset and remaining evaluations. [Workspace pins](../package.json) and the [lockfile](../pnpm-lock.yaml) govern private builds. See [P01 evidence](roadmap/p01-evidence.md) before expanding that scope.

[ADR-0012](decisions/0012-isolated-accounts.md) adds Better Auth 1.7.31 for [isolated individual accounts](roadmap/p02-evidence.md) only. The API owns the adapter. External identity, actual staff authenticators and organization lifecycle remain separate evaluations.

### Test coverage tooling · 2026-12-27

Portal engineering uses the pinned Bun test runner for service lines, Playwright Chromium for browser ranges and native Node V8 profiles for the supporting scripts. Bun alone misses rendered journeys. The [coverage collector](runbooks/development-environment.md#coverage-and-sonar) uses `source-map-js` 1.3.0 (BSD-3-Clause), already locked through PostCSS, as an explicit development dependency to map the generated positions. It adds no packages to the lock graph or application dependencies. Maps remain in memory. Check mapping compatibility when changing Vite, Bun or Chromium on the supported Node hosts. The uninstrumented CI command remains independent of Sonar availability.
