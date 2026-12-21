# P01 — Portal foundation and shared contracts

**Product Phase 2 · Build Phase 5 · Individual pilot · 2026-12-19**

[Roadmap](README.md) · [Status and evidence](tracking.md#p01) · [Verification](verification.md) · [Local results and review record](p01-evidence.md)

Start with one portal workspace. Maintain separate deployable applications and a small set of shared packages. Treat the [stack and hosting review](../pilot-launch-review.md#4-mimari-yayın-ve-işletme) as a proposal until qualified.

**Product decisions** [1–6](../analysis/private/product-decisions.md#16-product-customers-and-revenue), [78](../analysis/private/product-decisions.md#78-first-pilot-scope), [83](../analysis/private/product-decisions.md#83-pilot-sign-in-methods), [84](../analysis/private/product-decisions.md#84-connecting-the-cli), [89](../analysis/private/product-decisions.md#89-adding-new-managed-models), [90](../analysis/private/product-decisions.md#90-managing-the-relavium-provider), [100](../analysis/private/product-decisions.md#100-customer-usage-reports), [111](../analysis/private/product-decisions.md#111-customer-portal-and-email-languages).

**For this phase** [Development environment](../runbooks/development-environment.md) · [Service topology](../architecture/overview.md) · [Engineering boundaries](../standards/engineering.md) · [Infrastructure](../standards/infrastructure.md)

## Work and acceptance

Start P01-01 under [isolated development](entry-review.md#isolated-development). Exercise the workspace, CI, private builds, disposable storage, configuration checks and a local UptimeFinch receiver without deploying. For P01-05 and P01-06 rehearse environment separation and recovery locally. Leave actual infrastructure, remote delivery and external probes pending their own approvals.

### P01-01 Test the stack and record the choices

**Depends on** [P00-08](p00-entry-conditions.md#p00-08-authorize-isolated-development).

Review strict TypeScript, pnpm and Turborepo, React, Vite, TanStack, Tailwind and shadcn/ui, Bun, Hono and Zod, Better Auth, PostgreSQL with Drizzle, Redis and a background queue. Check release support, streaming cancellation and dependency policy. Confirm the boundary for versioned Relavium packages.

**Acceptance.** Document the approved runtime and dependency decisions, evidence of compatibility for critical libraries and a fallback for unresolved integrations.

### P01-02 Separate application releases

**Depends on** [P01-01](p01-foundation.md#p01-01-test-the-stack-and-record-the-choices).

Define independently testable builds for portal, admin, API, gateway and background operations. Separate environments, data and secrets. Share versioned contracts, UI, identity, billing, metering, database and configuration packages only where needed.

**Acceptance.** A shared contract change exercises all consuming builds. A portal-only rollback leaves gateway streams, data compatibility and admin deployment intact. No production secret is needed in a preview.

### P01-03 Publish consumer agreements

**Depends on** [P01-01](p01-foundation.md#p01-01-test-the-stack-and-record-the-choices), [R5-01](../../../Relavium/docs/roadmap/phases/phase-5-managed-inference.md#r5-01-baseline-the-client-and-assign-contracts).

**Schedule amendment · 2026-12-21.** The owner brought the isolated Relavium work forward during MVP review. The [client source check](p01-evidence.md#relavium-account-reader) passed. Repeat the [release checks](handoffs.md#resume-after-the-relavium-mvp) on the shipped tag before final acceptance.

Own the service contracts for accounts, device approval, offer views, admission, streaming, errors, withdrawal, usage and payment events. Include a bounded customer charge or verified plan basis for local budget checks, opaque route and price references, and an authenticated status lookup for uncertain attempts. Agree on which requests can be repeated, version negotiation, expiry, monetary precision, request identity, redaction and unsupported features.

**Acceptance.** Issue versioned examples for successful, stale, unauthenticated, denied, interrupted and duplicate requests. Include the [spending permissions](../reference/service-contracts.md#spending-permissions) read and independent mutations, conflicting edits and revocation between reservation and dispatch. Include F14 pending and terminal case revisions with separate consent and F17 absent, unopened, active, exhausted and uncertain windows. Relavium can consume the account and window examples offline. Keep concrete formats in the designated reference home.

**UptimeFinch check.** Prepare [delivery examples](../reference/uptimefinch.md#asynchronous-delivery-proposal) for independent testing. Separate public health from authenticated request status. Include missing intervals, an unsupported revision and a withdrawn mapping.

### P01-04 Establish tenant and financial boundaries

**Depends on** [P01-02](p01-foundation.md#p01-02-separate-application-releases), [P01-03](p01-foundation.md#p01-03-publish-consumer-agreements).

After P01-03 acceptance, complete the [remaining storage review and retest](handoffs.md#resume-after-the-relavium-mvp) against the agreed contracts.

Give accounts, billing owners, devices, grants, purchases, invoices, usage and corrections stable identities. Plan transactional migrations, row-level isolation, separate service roles, immutable financial history, event delivery and replay protection.

**Acceptance.** Test two tenants including identical external identifiers, wrong-role access, worker retries, migration and restoration. A second delivery has one business effect and historical postings stay explainable.

### P01-05 Prepare operating environments

**Depends on** [P01-02](p01-foundation.md#p01-02-separate-application-releases).

Keep the [existing Helsinki test host](../architecture/helsinki-test.md) separate from production and connected staging. Use [ADR-0011](../decisions/0011-portal-test-delivery.md) for owner-approved test publications. Use [Option B approved in ADR-0010](../decisions/0010-pilot-production.md) as the [production architecture](../architecture/production.md). Defer paid allocation and installation until the application is ready and the owner approves an exact quote and scope. Use the [readiness and incident plan](../runbooks/production-readiness.md) for certificates, private routes, access controls, secret custody, backup destinations and independent UptimeFinch coverage. Portal, Admin and API may share an application VM with separate host names, listeners, processes, service identities and resource limits. Keep streaming gateways on separate VMs. Prepare synthetic test traffic and a provider simulator.

**Acceptance.** Record the chosen sizes and quoted costs, approved access matrix, deployment order and reversal procedure. A staging environment cannot contact live checkout or spend production model funds.

**UptimeFinch check.** Document ownership and reversal for `status.relavium.ai`, independent DNS and TLS checks, a separate test audience and fallback discovery. Map shared hosting, authentication and delivery risks without waiting for a live UptimeFinch deployment.

### P01-06 Establish observability and safeguards

**Depends on** [P01-04](p01-foundation.md#p01-04-establish-tenant-and-financial-boundaries), [P01-05](p01-foundation.md#p01-05-prepare-operating-environments).

Instrument availability, queue delay, first-token latency, reservation age, release drift and payment lag. Define redaction, health categories, bounded probes, alert routing, UptimeFinch export boundaries and an audit trail for privileged operations.

**Acceptance.** A synthetic incident is visible without prompts, completions, media bytes, credentials, personal payment data or raw upstream exceptions. One hung probe cannot block the health response.

**UptimeFinch check.** With a local receiver, test minimal bounded readiness, asynchronous aggregate delivery, a full buffer and a missing acknowledgement. Account operations, gateway admission and settlement never wait for UptimeFinch. Use the [export limits](../reference/uptimefinch.md#asynchronous-delivery-proposal).

## Phase exit

The repositories can work from versioned examples. A reversible deployment exists in an isolated environment with tenant, secret and telemetry checks.
