# Repository structure and ownership

**Product Phase 2 · Build Phase 5 · 2026-12-19 · Isolated workspace**

## Present checkout

Root guides serve contributors and agents. [Documents](README.md) hold design, contracts, decisions, standards and evidence plans. [Workflows](../.agents/README.md) live under `.agents/skills`. The product decision record, Enterprise pricing study and two economic workbooks are local files in the Git-ignored directory `docs/analysis/private/`. No application directory is required to read this material.

## P01 workspace

| Path | Current private behavior | Boundary |
| --- | --- | --- |
| [portal](../apps/portal) and [admin](../apps/admin) | Separate EN/TR browser builds with synthetic account window and staff previews | No user data, live roles, grants, price calculation or private imports |
| [api](../apps/api) | Scoped account projection, version and readiness | No dispatch or connected identity |
| [gateway](../apps/gateway) | Scoped attempt lookup, version and local readiness | No real inference, provider credential or workflow execution |
| [worker](../apps/worker) | Notice validation and asynchronous aggregate handling | No external delivery |
| [contracts](../packages/contracts) | Strict service and traffic examples, independent permission controls and version | No ORM, vendor or application types |
| [config](../packages/config) and [database](../packages/database) | Closed environment settings, transactional SQL, service roles and intent delivery | No browser dependencies or shared owner session |
| [ui](../packages/ui) | Localized components, public revision and preview state | No secret, server grant or financial authority |
| [operations](../packages/operations) | Readiness snapshots, attempt metrics and bounded local export | No raw observations in public or status results |
| [Hetzner](../infra/hetzner) | Private preview, separate test listeners and receiver | Operator installation and recovery stay outside the web package |
| [Helsinki workflow](../.github/workflows/helsinki-test.yml) | Validate PRs and Master builds and package six files | Only a separate owner dispatch can publish an eligible Master commit to test |
| [tests](../tests) and [tools](../tools) | Synthetic consumers, prior reader, builds, isolated execution and restoration | Disposable fixtures only |

Use the [local runbook](runbooks/development-environment.md) to exercise the [P01 contract](reference/pilot-1.json) and [versioned supplement](reference/pilot-2.json) and test a portal-only reversal. Add identity, policy, billing and metering packages when their consumer, test and dependency boundary are understood. Keep service releases independent and shared contracts compatible. A gateway worker is never a Portal-hosted agent runner.

The [Relavium client](../../Relavium/docs/roadmap/phases/phase-5-managed-inference.md) and [Catalog publisher](../../relavium-catalog/docs/roadmap/phase-5-managed-inference.md) ship from separate repositories. Prefer reviewed versioned artifacts and examples over sibling source imports.
