# Repository structure and ownership

**Product Phase 2 · Build Phase 5 · 2026-12-23 · Isolated workspace**

## Present checkout

Root guides serve contributors and agents. [Documents](README.md) hold design, contracts, decisions, standards and evidence plans. [Workflows](../.agents/README.md) live under `.agents/skills`. The product decision record, Enterprise pricing study and two economic workbooks are local files in the Git-ignored directory `docs/analysis/private/`. No application directory is required to read this material.

## Isolated workspace

| Path | Current private behavior | Boundary |
| --- | --- | --- |
| [portal](../apps/portal) and [admin](../apps/admin) | Separate EN/TR static previews and [in-memory private entries](../tools/accounts.mjs) for customer, checkout, model and staff journeys on reserved origins | No real identities, grants, authoritative quotes or server imports |
| [api](../apps/api) | Scoped account projection, [private checkout](reference/commerce.md#isolated-checkout) with an [offline Dodo adapter](reference/dodo-payments.md), version, readiness, [in-process identity and staff services](reference/access-control.md#private-authority-profile), [private catalog writer](reference/publication.md#private-publication) and [private metering](../apps/api/src/ledger) including [gateway admission](../apps/api/src/ledger/admission.ts) and [daily comparisons](../apps/api/src/ledger/reconcile.ts) | No external payment, identity, inference or mail calls |
| [gateway](../apps/gateway) | Scoped attempt lookup, version and local readiness. The harness exercises [release admission](../apps/gateway/src/catalog.ts), [scheduling](../apps/gateway/src/schedule.ts) and [private dispatch](../apps/gateway/src/dispatch.ts) | No real inference, provider credential or workflow execution |
| [worker](../apps/worker) | Notice validation and asynchronous aggregate handling. Only the test harness schedules [candidate reconciliation](../apps/worker/src/catalog.ts) | No external delivery |
| [contracts](../packages/contracts) | Strict service and traffic examples, independent permission controls, account, [checkout](../packages/contracts/src/checkout.ts), staff, model and [gateway](../packages/contracts/src/gateway.ts) inputs and views | No ORM, vendor or application types |
| [config](../packages/config) and [database](../packages/database) | Closed environment settings, transactional SQL, service roles and intent delivery | No browser dependencies or shared owner session |
| [ui](../packages/ui) | Localized components, public revision and preview state | No secret, server grant or financial authority |
| [operations](../packages/operations) | Readiness snapshots, attempt metrics and bounded local export | No raw observations in public or status results |
| [Hetzner](../infra/hetzner) | Private preview, separate test listeners and receiver | Operator installation and recovery stay outside the web package |
| [Helsinki workflow](../.github/workflows/helsinki-test.yml) | Validate PRs and Master builds and package six files | Only a separate owner dispatch can publish an eligible Master commit to test |
| [tests](../tests) and [tools](../tools) | Synthetic consumers, prior reader, builds, isolated execution and restoration | Disposable fixtures only |

Use the [local runbook](runbooks/development-environment.md) to exercise the [P01 contract](reference/pilot-1.json) and [versioned supplement](reference/pilot-2.json) and test a portal-only reversal. Keep identity inside the API under [ADR-0012](decisions/0012-isolated-accounts.md). Exercise metering through [ADR-0015](decisions/0015-isolated-ledger.md) with the authenticated customer and staff projections. [ADR-0017](decisions/0017-isolated-gateway.md) limits dispatch to private substitutes. [ADR-0018](decisions/0018-isolated-checkout.md) defines private checkout. [ADR-0019](decisions/0019-merchant-boundary.md) places the [Dodo adapter](../apps/api/src/checkout/dodo) behind the server-side [merchant interface](../apps/api/src/checkout/merchant.ts). [ADR-0020](decisions/0020-isolated-lifecycle.md) covers renewals and returns. [ADR-0021](decisions/0021-isolated-operations.md) covers customer and staff operations. [ADR-0022](decisions/0022-isolated-campaigns.md) connects private offers to reservations, grant posting and reports. Keep service releases independent and shared contracts compatible. A gateway worker is never a Portal-hosted agent runner.

The [Relavium client](../../Relavium/docs/roadmap/phases/phase-5-managed-inference.md) and [Catalog publisher](../../relavium-catalog/docs/roadmap/phase-5-managed-inference.md) ship from separate repositories. Prefer reviewed versioned artifacts and examples over sibling source imports.
