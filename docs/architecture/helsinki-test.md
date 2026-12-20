# Shared Helsinki test host

**2026-12-20 · P01-05 · Existing CX33 · Private previews only**

Use the existing Helsinki machine for small, synthetic interactive previews. Keep the live website and Catalog available first. The current previews need no additional VM, load balancer, persistent Portal database or paid service. The [production architecture](production.md) and its separate allocation decision remain unchanged.

## What runs where

The [console inspection](../roadmap/p01-evidence.md#helsinki-console-inspection) confirmed four vCPUs, 8 GB RAM and 80 GB local disk. System Caddy handles HTTPS for live and test names. It serves the website and Catalog files directly and forwards platform requests to loopback services. This host shares its disk, public edge, network and failure domain with live traffic. It cannot demonstrate production capacity, isolated real integrations or independent outage reporting.

```mermaid
flowchart LR
    edge["System Caddy · HTTPS"] ---> live["Live website and Catalog files"]
    edge --> auth["Test hosts · separate logins"]
    auth --> copies["Static website and Catalog copies"]
    auth --> held["API and gateway · 503"]
    auth --> legacy
    auth --> portal
    auth --> reader
    auth --> management
    auth --> staff
    subgraph budget["previews.slice · observed services"]
        legacy["Earlier status preview"]
        portal["Portal and Admin · one Caddy"]
        reader["UptimeFinch reader"]
        management["UptimeFinch management"]
        staff["UptimeFinch workforce"]
    end
```

The diagram combines the intended routing with the observed service inventory. See [HTTPS checks](../roadmap/p01-evidence.md#shared-cx33-verification) and [host measurements](../roadmap/p01-evidence.md#helsinki-console-inspection). Verify the upstream bindings before changing any route.

| Surface | Routing and ownership | Operating decision |
| --- | --- | --- |
| Live Relavium website and Catalog | System Caddy serves their independent production roots. The other repositories control publication. | Keep live roots, feed, release pointers and deployment accounts outside all test changes. |
| Website and Catalog UI previews | `test-www.relavium.ai` and `test-catalog.relavium.ai/catalog/` are authenticated static snapshots. | Keep the existing snapshots for manual review only. Refresh on demand for material site or browser changes. No dedicated process, per-branch copy, scheduled build or auto-deploy. |
| Catalog publication rehearsal | `catalog-staging.relavium.ai` belongs to Catalog. | Preserve the separate synthetic feed contract check. A static browser snapshot cannot replace it. |
| Portal and Admin | `test-portal.relavium.ai` and `test-admin.relavium.ai` use one [private Caddy](../../infra/hetzner/Caddyfile) on 18788 and 18789 with distinct roots and host names. | Keep the two synthetic clients available. They have no live sessions, API traffic or payment authority. Promote together and skip identical web content. |
| API and gateway | `test-api.relavium.ai` and `test-gateway.relavium.ai` return an authenticated 503 at the edge. | Preserve these reservations. The current [API](../../apps/api/src/main.ts) and [gateway](../../apps/gateway/src/main.ts) export in-process handlers. Neither provides a deployable service listener. |
| Worker and storage | The [worker](../../apps/worker/src/main.ts) consumes an injected receiver. [PostgreSQL](../decisions/0009-private-recovery.md) is disposable in the local lab. | Run with synthetic fixtures on the workstation or in private CI. No public worker endpoint, idle database, cache or production job consumer here. |
| UptimeFinch | [Reader](../../../UptimeFinch/docs/runbooks/helsinki-preview.md) on `test-status.uptimefinch.com` at 18792. [Customer management and workforce](../../../UptimeFinch/docs/runbooks/helsinki-commercial.md) on `test-management.uptimefinch.com` at 18790 and `test-admin.uptimefinch.com` at 18791. | Keep the product's own three services. The reader publication account controls only the public synthetic bundle. Preserve the management and workforce SQLite stores during releases. Commercial state and enrollment stay separate from the reader. |
| Earlier Relavium status preview | `test-status.relavium.ai` still responds with the previous reader marker. | Keep out of UptimeFinch release health checks. Confirm the route and consumers before any consolidation. Preserve `status.relavium.ai` for independent production status. |

### Static previews

A [Caddy file server](https://caddyserver.com/docs/caddyfile/directives/file_server) reads from a directory. These two copies add storage, edge traffic, TLS and access management. Removing a hostname alone saves no VM or dedicated application process. Use local builds and CI by default. Keep a preview only while a reviewer needs its HTTPS origin. Links in snapshots can lead to live sites.

If either static origin is retired, have its repository owner suspend the manual test publication first. Preserve the last known-good pointer and Caddy snippet. Withdraw only that test host, validate the complete edge configuration, verify both live sites and the separate feed rehearsal, then retire its DNS, access and retained files under the agreed recovery policy. On failure restore its protected route and pointer. No production release or feed should move.

### Status duplication

The two protected reader addresses returned identical synthetic status JSON in English and Turkish on 2026-12-20. Their HTML, history, bulletin and preview headers differed. The console showed two distinct reader services in the shared slice. The earlier service accounted for about 39 MiB at idle. The observation does not establish whether the audiences can share a presentation. Prefer the UptimeFinch reader for new checks.

Before removing the earlier reader, verify its actual binding, outstanding clients and branding with both owners. If both audiences can share the new reader, retain separate authentication and a fixed upstream host. Rehearse a switch with preserved prior routing and compare both locales, history, bulletin, staff denial and live-site health. Restore the previous route on disagreement. Retire the former process only after proving it has no remaining consumers. No shutdown, route change or new public alias is authorized by this note.

## Shared resource budget

The table shows source limits for the four maintained units. The [fifth observed unit](../roadmap/p01-evidence.md#helsinki-console-inspection) is the earlier reader. Its individual limits still need verification. The [preview slice](../../infra/hetzner/previews.slice) limits the group to two CPUs and 3 GiB with a 2,500 MiB high watermark, zero swap and 192 tasks. System Caddy and its static requests are outside this limit. The parent limits apply across all members under [systemd resource control](https://www.freedesktop.org/software/systemd/man/latest/systemd.resource-control.html).

| Reviewed unit | CPU quota | Memory max | Task limit |
| --- | ---: | ---: | ---: |
| [Portal and Admin](../../infra/hetzner/relavium-portal-preview.service) | 50% | 256 MiB | 48 |
| [UptimeFinch reader](../../../UptimeFinch/infra/hetzner/uptimefinch-preview.service) | 100% | 512 MiB | 48 |
| [UptimeFinch management](../../../UptimeFinch/infra/hetzner/uptimefinch-test-management.service) | 50% | 512 MiB | 48 |
| [UptimeFinch workforce](../../../UptimeFinch/infra/hetzner/uptimefinch-test-workforce.service) | 50% | 384 MiB | 48 |
| Four unit ceilings combined | 250% | 1,664 MiB | 192 |

The four CPU ceilings already exceed the shared quota and the task ceilings equal the parent limit. Include the earlier reader and any helper in the measured totals. Check child throttling counters even when the parent is below quota. Do not treat unused nominal memory as deployment capacity. Build off-host. Keep load tests, database restoration, mass imports and synthetic traffic sweeps away from this VM.

Use the [read-only resource report](../../infra/hetzner/preview-usage.sh) through the approved operator session on the host. Compare snapshots at idle, during a representative UI review and after a release. Inspect available system memory, per-unit and group tasks, CPU throttling, memory pressure and OOM counters, disk space, retained copies and both UptimeFinch state directories. Check live-site latency separately. Cumulative counters require a before and after comparison. Stop expansion if host evidence is missing, resource limits are hit, live traffic regresses or disk cannot hold the incoming and rollback copies. Revert the latest affected preview before raising limits.

## Publishing and future services

1. From a clean reviewed `development` source run the [isolated checks](../runbooks/development-environment.md#preview-and-status-checks). On the authorized operator workstation first require a successful `sh infra/hetzner/check-preview.sh` for both origins and the reserved service responses. Then use [the publication procedure](../runbooks/helsinki-preview.md#publish-to-helsinki-test). The comparison stops at the first difference. A deliberate change can proceed after review. An unexpected difference, failed health check or inconclusive comparison blocks publication. Require a six-file match after activation.
2. If all six files match, leave the active pointer, restart state and rollback history alone. If a reviewed artifact differs, confirm the release and environment before using the dedicated Portal test path. The [receiver source](../../infra/hetzner/test-deploy/receive.py) requires both complete UI roots before a switch and leaves the last distinct rollback point intact on a repeat upload. Confirm the installed version separately. It checks each private target and the product-specific HTTPS challenges. Verify protected responses after activation. Restore the prior pair on failure. The test receiver cannot update its own installation.
3. For a UptimeFinch reader release, verify its published binding, snapshot revision and digest against the staged fixture, then check the reader marker, status, history, bulletin and staff denial. Recheck the restored reader if activation fails. Keep commercial units outside reader restarts.
4. For a future API or worker use a separate loopback service identity, capped resources, private store and test-only queue. Keep test domains, roles, session cookies, records, signing keys and telemetry separate from live systems and from UptimeFinch. Require a runnable artifact, durable migration and rollback evidence where applicable, approved capacity and enforced outbound isolation before replacing a reservation. Validate failure responses before enabling any route.
5. Keep real integrations, including vendor sandboxes, under [P00-07](../roadmap/entry-review.md#real-integration). If isolation or capacity needs a new paid environment, preserve the [owner's allocation decision](../decisions/0010-pilot-production.md#approval-scope). Continue the private lab until a separate decision. Keep a single CX33 failure out of all production resilience claims.
