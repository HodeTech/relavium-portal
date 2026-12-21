# Shared Helsinki test host

**2026-12-21 · P01-05 · Existing CX33 · Private previews only**

Use the existing Helsinki machine for small, synthetic interactive previews. Keep the live website and Catalog available first. The current previews need no additional VM, load balancer, persistent Portal database or paid service. The [production architecture](production.md) and its separate allocation decision remain unchanged.

## What runs where

The [console inspection](../roadmap/p01-evidence.md#helsinki-console-inspection) confirmed four vCPUs, 8 GB RAM and 80 GB local disk. System Caddy handles HTTPS for live and test names. It serves the website and Catalog files directly and forwards platform requests to loopback services. This host shares its disk, public edge, network and failure domain with live traffic. It cannot demonstrate production capacity, isolated real integrations or independent outage reporting.

```mermaid
flowchart LR
    edge["System Caddy · HTTPS"] ---> live["Live website and Catalog files"]
    edge --> auth["Test hosts · separate logins"]
    auth --> copies["Static website and Catalog copies"]
    auth --> held["API and gateway · 503"]
    auth --> portal
    auth --> reader
    auth --> management
    auth --> staff
    subgraph budget["previews.slice · observed services"]
        portal["Portal and Admin · one Caddy"]
        reader["UptimeFinch reader"]
        management["UptimeFinch management"]
        staff["UptimeFinch workforce"]
    end
```

The [installed private transport](../../infra/hetzner/test-deploy/README.md#portal-private-transport) accepts the Portal deployment identity only over WireGuard. Check the [installation status](../roadmap/p01-evidence.md#cx33-retirement-and-test-approval) before use. The diagram combines the intended routing with the observed service inventory. See [HTTPS checks](../roadmap/p01-evidence.md#shared-cx33-verification) and [host measurements](../roadmap/p01-evidence.md#helsinki-console-inspection). Verify the upstream bindings before changing any route.

| Surface | Routing and ownership | Operating decision |
| --- | --- | --- |
| Live Relavium website and Catalog | System Caddy serves their independent production roots. The other repositories control publication. | Keep live roots, feed, release pointers and deployment accounts outside all test changes. |
| Website and Catalog UI previews | `test-www.relavium.ai` and `test-catalog.relavium.ai/catalog/` are authenticated static snapshots. | Keep the existing snapshots for manual review only. Refresh on demand for material site or browser changes. No dedicated process, per-branch copy, scheduled build or auto-deploy. |
| Catalog publication rehearsal | `catalog-staging.relavium.ai` belongs to Catalog. | Preserve the separate synthetic feed contract check. A static browser snapshot cannot replace it. |
| Portal and Admin | `test-portal.relavium.ai` and `test-admin.relavium.ai` use one [private Caddy](../../infra/hetzner/Caddyfile) on 18788 and 18789 with distinct roots and host names. | Keep the two synthetic clients available. They have no live sessions, API traffic or payment authority. Promote together and skip identical web content. |
| API and gateway | `test-api.relavium.ai` and `test-gateway.relavium.ai` return an authenticated 503 at the edge. | Preserve these reservations. The current [API](../../apps/api/src/main.ts) and [gateway](../../apps/gateway/src/main.ts) export in-process handlers. Neither provides a deployable service listener. |
| Worker and storage | The [worker](../../apps/worker/src/main.ts) consumes an injected receiver. [PostgreSQL](../decisions/0009-private-recovery.md) is disposable in the local lab. | Run with synthetic fixtures on the workstation or in private CI. No public worker endpoint, idle database, cache or production job consumer here. |
| UptimeFinch | [Reader](../../../UptimeFinch/docs/runbooks/helsinki-preview.md) on `test-status.uptimefinch.com` at 18792. [Customer management and workforce](../../../UptimeFinch/docs/runbooks/helsinki-commercial.md) on `test-management.uptimefinch.com` at 18790 and `test-admin.uptimefinch.com` at 18791. | Keep the product's own three services. The product retired its preview workflow. Preserve the management and workforce SQLite stores during releases. Commercial state and enrollment stay separate from the reader. |

### Static previews

A [Caddy file server](https://caddyserver.com/docs/caddyfile/directives/file_server) reads from a directory. These two copies add storage, edge traffic, TLS and access management. Removing a hostname alone saves no VM or dedicated application process. Use local builds and CI by default. Keep a preview only while a reviewer needs its HTTPS origin. Links in snapshots can lead to live sites.

If either static origin is retired, have its repository owner suspend the manual test publication first. Preserve the last known-good pointer and Caddy snippet. Withdraw only that test host, validate the complete edge configuration, verify both live sites and the separate feed rehearsal, then retire its DNS, access and retained files under the agreed recovery policy. On failure restore its protected route and pointer. No production release or feed should move.

### Legacy reader retirement

On 2026-12-21 the operator removed the separate StatusTide process, release root, unit and five edge routes. The [operator record](../roadmap/p01-evidence.md#cx33-retirement-and-test-approval) covers the verification and rollback. Use the UptimeFinch test hosts above. Keep `status.relavium.ai` reserved for independent production status. The retired test names have no replacement alias on this server.

## Shared resource budget

The table shows source limits for the four maintained units. The [preview slice](../../infra/hetzner/previews.slice) limits the group to two CPUs and 3 GiB with a 2,500 MiB high watermark, zero swap and 192 tasks. System Caddy and its static requests are outside this limit. The parent limits apply across all members under [systemd resource control](https://www.freedesktop.org/software/systemd/man/latest/systemd.resource-control.html).

| Reviewed unit | CPU quota | Memory max | Task limit |
| --- | ---: | ---: | ---: |
| [Portal and Admin](../../infra/hetzner/relavium-portal-preview.service) | 50% | 256 MiB | 48 |
| [UptimeFinch reader](../../../UptimeFinch/infra/hetzner/uptimefinch-preview.service) | 100% | 512 MiB | 48 |
| [UptimeFinch management](../../../UptimeFinch/infra/hetzner/uptimefinch-test-management.service) | 50% | 512 MiB | 48 |
| [UptimeFinch workforce](../../../UptimeFinch/infra/hetzner/uptimefinch-test-workforce.service) | 50% | 384 MiB | 48 |
| Four unit ceilings combined | 250% | 1,664 MiB | 192 |

These four units alone cannot reach the parent memory high watermark. Include any additional slice members such as UptimeFinch journey jobs before scheduling them. Keep optional journeys off until measured concurrency fits both the parent and the host. Outside the slice, the [Portal listener](../../infra/hetzner/test-deploy/portal-test-sshd.service) and [shared listener](../../infra/hetzner/test-deploy/test-deploy-sshd.service) each allow 512 MiB and 64 tasks with no unit CPU quota. Reserve up to another 1 GiB and 128 tasks plus system Caddy, the OS and live workloads. Inspect their actual usage during a transfer.

The four CPU ceilings already exceed the shared quota and the task ceilings equal the parent limit. Include any helpers in the measured totals. Check child throttling counters even when the parent is below quota. Do not treat unused nominal memory as deployment capacity. Build off-host. Keep load tests, database restoration, mass imports and synthetic traffic sweeps away from this VM.

Use the [read-only resource report](../../infra/hetzner/preview-usage.sh) through the approved operator session on the host. Compare snapshots at idle, during a representative UI review and after a release. Inspect available system memory, per-unit and group tasks, CPU throttling, memory pressure and OOM counters, disk space, retained copies and both UptimeFinch state directories. Check live-site latency separately. Cumulative counters require a before and after comparison. Stop expansion if host evidence is missing, resource limits are hit, live traffic regresses or disk cannot hold the incoming and rollback copies. Revert the latest affected preview before raising limits.

## Publishing and future services

1. Use [ADR-0011](../decisions/0011-portal-test-delivery.md). After the `development` PR merges, use a clean copy of that exact `Master` revision to run the [isolated checks](../runbooks/development-environment.md#preview-and-status-checks). On the authorized operator workstation first require a successful `sh infra/hetzner/check-preview.sh` for both origins and the reserved service responses. Then use [the publication procedure](../runbooks/helsinki-preview.md#publish-to-helsinki-test). The comparison stops at the first difference. A deliberate change can proceed after review. An unexpected difference, failed health check or inconclusive comparison blocks publication. Require a six-file match after activation.
2. If all six files match, leave the active pointer, restart state and rollback history alone. If a reviewed artifact differs, confirm the release and environment before using the dedicated Portal test path. The [receiver source](../../infra/hetzner/test-deploy/receive.py) requires both complete UI roots before a switch and leaves the last distinct rollback point intact on a repeat upload. Confirm the installed version separately. It checks each private target and the product-specific HTTPS challenges. Verify protected responses after activation. Restore the prior pair on failure. The test receiver cannot update its own installation.
3. UptimeFinch [retired its preview dispatch](../../../UptimeFinch/docs/runbooks/helsinki-preview.md#retired-publishing-route). Preserve its reader and commercial services. Never use a Portal release for that product.
4. For a future API or worker use a separate loopback service identity, capped resources, private store and test-only queue. Keep test domains, roles, session cookies, records, signing keys and telemetry separate from live systems and from UptimeFinch. Require a runnable artifact, durable migration and rollback evidence where applicable, approved capacity and enforced outbound isolation before replacing a reservation. Validate failure responses before enabling any route.
5. Keep real integrations, including vendor sandboxes, under [P00-07](../roadmap/entry-review.md#real-integration). If isolation or capacity needs a new paid environment, preserve the [owner's allocation decision](../decisions/0010-pilot-production.md#approval-scope). Continue the private lab until a separate decision. Keep a single CX33 failure out of all production resilience claims.
