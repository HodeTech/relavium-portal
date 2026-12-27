# Relavium Portal

**Product Phase 2 · Build Phase 5 · Isolated development authorized**

Relavium Portal will manage customer accounts, subscriptions and metered model calls for locally running agents and workflows. A customer can use a personal provider key without an account. [Relavium Access](docs/product-scope.md#relavium-access) starts with an approved device, an explicit model choice and a request. Portal coordinates the three Managed repositories. HodeTech develops [UptimeFinch for public service health](docs/reference/uptimefinch.md) and [HodeConnect for all product email](docs/reference/hodeconnect.md) in parallel. The private Portal rehearsal captures mail locally.

| If you need to… | Start here |
| --- | --- |
| Resume work after a handoff | [Current position](docs/roadmap/current.md) and [shared register](docs/roadmap/tracking.md) |
| Check a product rule | [Product decisions](docs/analysis/private/product-decisions.md) and [decision coverage](docs/roadmap/decisions.md) |
| Review service design | [Documentation map](docs/README.md), [architecture](docs/architecture/README.md) and [contracts](docs/reference/README.md) |
| Plan an integration | [Roadmap](docs/roadmap/README.md) and [handoffs](docs/roadmap/handoffs.md) |
| Contribute or review | [Contributing](CONTRIBUTING.md), [agent guide](AGENTS.md), [Claude entry](CLAUDE.md) and [security reporting](SECURITY.md) |

## Private test environment

Open [test Portal](https://test-portal.relavium.ai/) or [test Admin](https://test-admin.relavium.ai/) with separate preview passwords. Both use synthetic data. See the [Helsinki test addresses and SSH fallback](docs/runbooks/helsinki-preview.md) for access, checks and service readiness. The API and gateway addresses return 503 after authentication until those services are deployed.

## Working locally

The documentation is readable directly as Markdown. For cross-repository links place `Relavium`, `relavium-catalog`, `relavium-portal` and the private `UptimeFinch` checkout side by side. The [roadmap](docs/roadmap/README.md#repository-boundaries) identifies the upstream repositories. Use revision-specific evidence when accepting work.

The [local runbook](docs/runbooks/development-environment.md) covers prerequisites and isolation. Use `pnpm run ci` for the five private builds, browser previews, integration checks against local substitutes and disposable PostgreSQL recovery. See [P01 results](docs/roadmap/p01-evidence.md) and the [stack decision](docs/decisions/0008-isolated-toolchain.md). Check the [owner deadlines and real integration requirements](docs/roadmap/entry-review.md) before working with external services.

## Planning material

Links to the product decision record, Enterprise pricing study and financial workbooks require local copies in `docs/analysis/private/`. Git excludes this directory from new checkouts.

The [pilot study](docs/pilot-launch-review.md), [compatibility audit](docs/catalog-audit-2026-12-19.md), [individual forecast](docs/analysis/private/relavium-karlilik.xlsx), [Enterprise study](docs/analysis/private/enterprise-fiyatlandirma-analizi.md) and [Enterprise forecast](docs/analysis/private/enterprise-ekonomi.xlsx) inform decisions. Internal forecasts and provider costs are unsuitable for publication in public assets or customer responses.
