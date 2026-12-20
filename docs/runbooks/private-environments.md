# P01 operating rehearsal

**2026-12-19 · Codex · Approved access matrix for isolated fixtures only.** [Authorization](../decisions/0007-isolated-development.md) and [storage decision](../decisions/0009-private-recovery.md). The deployable units are static assets or importable Bun modules. None opens an external listener. Production roles, hosts, spend and access grants remain unprovisioned.

The separately authorized [Helsinki preview](helsinki-preview.md) serves the two static builds on loopback behind password-protected HTTPS. SSH access remains available. The multi-site sizing below remains an exercise.

## Access and custody

| Principal | Authorized local scope | Target deployment boundary |
| --- | --- | --- |
| Portal and admin | Separate static roots and origins. No cookies, secrets or account sessions. | Separate portal and admin hosts, host-only sessions and scoped staff sign-in. No shared wildcard cookie or account authority from staff assignment. |
| Account API | Account projection after trusted scope check. Database login p_account role reads one owner. | Private identity and billing networks. Limit browser origins and service roles. No provider credential. |
| Receipt processor and worker | p_receipts records verified fixture intent. p_worker reads that scope's outbox and applies one matching grant. | Dedicated queue, worker identity and registration per environment. No arbitrary callbacks or customer workflows. |
| Gateway | p_gateway posts synthetic measurements on the selected device. In-memory test traffic only. | Streaming host with separate ingress and drain. Gateway-only credentials, rotated with audited custody. Do not share payment keys. |
| Correction reviewer | p_correct appends a bounded correction with a reason once. | Require dedicated action grant, actor evidence and current authority. Support assignment grants nothing. |
| Storage custodian | Private socket and temporary migration owner, no listener on TCP. Disposable archive with an ephemeral key. | Private database, replication and backup networks, one fenced writer. Independent encrypted archive with separate key administrators and tested access during site loss. |
| Status and communications | Local test audience only. No DNS, external probes or subscriptions. | Product-scoped telemetry writer separate from public publishing and responder identity. No spending authority. |

`local`, `ci` and `staging-rehearsal` accept memory substitutes only. Each test process receives a fresh private directory. The [lab](../../tests/fixtures/lab.ts) separates receipt sets and namespaces, caps pending streams at 64 and rejects arbitrary destinations. No represented environment includes live checkout or model funds. Real staging needs independently reviewed egress denial, databases, queues, backups, registrations, domains, managed secrets, rotation and telemetry audiences under P00-07.

## UptimeFinch preview transition

The [Portal preview unit](../../infra/hetzner/relavium-portal-preview.service) denies access to the UptimeFinch reader, commercial preview and previous reader directory. The former path remains only as a deny rule during rollback retention. At an authorized [cutover](../../../UptimeFinch/docs/runbooks/helsinki-preview.md#prepare-the-brand-cutover), stage the directories first. Reload the unit definitions and restart the Portal preview before exposing content. Confirm the directories are inaccessible from its mount namespace and recheck both web roots. Repeat when adding a directory that was absent at startup. Remove the previous restriction only after retiring the old directory and rollback target.

The [dedicated UptimeFinch service](../../../UptimeFinch/infra/hetzner/uptimefinch-preview.service) now binds loopback 18792. The earlier Relavium preview was configured for 18787. Record both active and boot-enabled states. Check the new service for `X-UptimeFinch-Preview: synthetic`. Neither installation nor rollback of UptimeFinch should stop the earlier Relavium endpoint. Use the [shared host plan](../architecture/helsinki-test.md#status-duplication) before considering consolidation.

## Sizing and reversal

**Historical rehearsal only.** Keep the following FSN1/NBG1 figures for reproducing the earlier simulation. For the approved Option B architecture use [ADR-0010](../decisions/0010-pilot-production.md), the [new monthly model](../architecture/production.md#monthly-model) and the [approval sequence](production-readiness.md#decisions-in-order). No paid capacity is requested.

For the FSN1/NBG1 exercise use one CX33 application host, one CX43 stream host, one dedicated CCX13 PostgreSQL node and one CX23 coordination host at each site. Add one CX33 monitoring host in FSN1. Choose separate LB11 ingress for app and stream traffic. TCP passthrough to independently renewed host TLS, private authenticated backend links, no public data or administration ports. Verify certificate chain, host matching, expiry, renewal failure and rollback from each site before enabling ingress. Keep staff behind a separate access policy.

The [study's net monthly quote basis](../pilot-launch-review.md#hetzner-maliyeti-ve-yerleşim) agrees with the [published server price comparison](https://trackvps.com/hetzner-price-increase) checked 2026-12-19. Three CX33 at €8.49, two CX43 at €15.99, two CCX13 at €42.99 and two CX23 at €5.49 total €154.41. Add €30.88 backups, €4.50 addresses, €14.98 ingress and €6.49 storage for €211.26 plus a separate $30 allowance including status. Excludes VAT, separate staging, usage and operations labor. [Hetzner's catalog](https://www.hetzner.com/cloud/) flagged cost-optimized inventory unavailable. Keep this sizing for simulation only. Infrastructure owner must confirm actual stock, location, final vendor quote and load results before commitment. Do not automatically substitute costlier machines or drop the standby.

1. Verify a clean source and artifact hashes, expand schema, admit compatible readers, then switch writers. Deploy one worker and API, one gateway, then web roots independently. Inspect readiness, payment lag, grant delivery and stream continuity before advancing. Keep previous artifacts.
2. On incompatibility disable new behavior, drain requests, return only affected consumers to compatible artifacts and preserve expanded storage. Isolate the old writer before restoring an approved checkpoint. Reconcile uncertain receipts, holds and revoked grants before reopening. Run [recovery](recovery.md) for the full site-loss procedure.
3. Portal platform owns `status.relavium.ai` delegation and the public component map. UptimeFinch owns binding, certificate, external observations and publishing infrastructure. Use an independent test audience and independently authenticated communications owner. Before delegation, verify DNS and TLS externally from both locations and confirm an independently hosted fallback bulletin through the product site and offline client help. Keep a copy of the prior DNS and binding. If verification fails, withdraw the new mapping, restore the last verified record or remove delegation, confirm propagation and use the preannounced bulletin. Shared DNS, cloud, account login and notification suppliers each need a separate failure drill. No fallback address is live here. Follow [incident response](incident-response.md#public-status-during-an-incident).
