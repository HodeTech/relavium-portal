# Repository structure and ownership

**Product Phase 2 · Build Phase 5 · 2026-12-19 · Design baseline**

## Present checkout

Root guides serve contributors and agents. [Documents](README.md) hold design, contracts, decisions, standards and evidence plans. [Workflows](../.agents/README.md) live under `.agents/skills`. The product decision record, Enterprise pricing study and two economic workbooks are local files in the Git-ignored directory `docs/analysis/private/`. No application directory is required to read this material.

## Proposed workspace for P01

| Proposed path | Responsibility | Excluded responsibility |
| --- | --- | --- |
| `apps/portal` | Account, billing, usage, device and support screens | Granting permissions or computing authoritative charges |
| `apps/admin` | Scoped staff operations, review and reporting | Provider credentials, implicit tenant access |
| `apps/api` | Identity, policies, catalog release service, commerce and user queries | Upstream model dispatch |
| `apps/gateway` | Authenticated admission, streams, provider pools, cancellation | Organization administration or running user tools |
| `apps/worker` | Durable internal events, mail, settlement comparison and reconciliation | Executing customer workflows or retaining request content |
| `packages/contracts` | Validated boundary types and revision fixtures | Application imports, ORM entities or vendor types |
| `packages/identity`, `packages/policy` | Scope resolution, grants and policy evaluation | Rendering or network side effects in policy evaluation |
| `packages/metering`, `packages/billing` | Usage reservation and economic calculations, separate units | Provider-specific HTTP logic |
| `packages/database`, `packages/config` | Migrations, scoped access, environment validation | Secrets in browser builds |
| `packages/ui` | Localized components and accessibility helpers | Network authorization or financial state ownership |

This is a candidate map for [P01](roadmap/p01-foundation.md). Create a package only when its consumer, test and dependency boundary are understood. Keep independent service releases and shared contract compatibility. A gateway worker is never a Portal-hosted agent runner.

The [Relavium client](../../Relavium/docs/roadmap/phases/phase-5-managed-inference.md) and [Catalog publisher](../../relavium-catalog/docs/roadmap/phase-5-managed-inference.md) ship from separate repositories. Prefer reviewed versioned artifacts and examples over sibling source imports.
