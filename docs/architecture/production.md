# Production pilot on Hetzner

**Option B architecture approved · 2026-12-20 · [ADR-0010](../decisions/0010-pilot-production.md) · [P01-05](../roadmap/p01-foundation.md#p01-05-prepare-operating-environments)**

**No allocation now.** The owner approved the topology. Sizing, prices and operating targets still require verification. The separate [qualification and response plan](../runbooks/production-readiness.md) specifies when to order, what to prove and how to reverse a change. Do not reuse a preview machine, account, database, audience or deployment key.

## Request paths

Falkenstein (FSN1) and Helsinki (HEL1) run application and streaming replicas. Nuremberg (NBG1) supplies reserve ingress, the third PostgreSQL node and internal monitoring. All three are in [eu-central](https://docs.hetzner.com/cloud/general/locations/). They share provider, network and [Europe-wide outage risks](../decisions/0010-pilot-production.md#europe-wide-outage-risk). Confirm eligibility for both countries for each data class, backup, workload identity and contracted model route before admitting real data.

```mermaid
flowchart TB
    Web["Portal, API and webhooks"] --> AppDNS["Application DNS"]
    Client["Managed clients"] --> StreamDNS["Gateway DNS"]
    AppDNS --> A1["FSN1 · app LB11"]
    AppDNS -.-> A2["NBG1 · reserve app LB11"]
    StreamDNS --> G1["FSN1 · stream LB11"]
    StreamDNS -.-> G2["NBG1 · reserve stream LB11"]
    A1 --> App["App pool · FSN1 and HEL1"]
    A2 --> App
    G1 --> Gate["Gateway pool · FSN1 and HEL1"]
    G2 --> Gate
    App --> Writer["FSN1 · one writer"]
    Gate --> Writer
    Gate --> Cache["FSN1 coordination · HEL1 replica"]
    Writer --> DE["NBG1 · standby"]
    Writer --> FI["HEL1 · standby"]
    Writer --> Archive["Encrypted base backups and WAL"]
    Archive --> Local["NBG1 · object storage"]
    Archive --> Outside["Independent provider and account"]
```

Dotted arrows show DNS changes under operator control. Each of the four load balancers has two preconfigured **private IPv4** targets in its own service pool, one per service site. No load balancer forwards to another. Start with round robin. Measure long-lived stream imbalance and test least connections before changing policy.

### Host names and listeners

Publish `portal.relavium.ai` and `api.relavium.ai` on application ingress. Isolate the signed merchant callback path. Keep `gateway.relavium.ai` on stream ingress. Publish only tested address families.

Admin uses private DNS and a separate authenticated staff origin at `admin.relavium.ai`. Bind the staff UI and its API routes only to Operations. Enforce capability, tenant, current assignment and audit on either replica. Public listeners reject staff hosts, staff-only API paths and unknown names.

The [LB11 catalog](https://www.hetzner.com/cloud/load-balancer/) lists FSN1 and NBG1. This design needs no Helsinki LB. [Cross-location targets](https://docs.hetzner.com/networking/load-balancers/faq/) are possible in the same network zone and private Network. Hardware failover of one LB cannot recover a lost location. Treat the published 10,000 connections as a product limit. Measure application capacity separately.

Pass TCP 443 through to the target reverse proxy. Terminate TLS separately for each environment and service. A managed HTTPS listener would forward HTTP to targets. Use scoped DNS challenges for renewal, overlap certificates, test both ingress pairs with the original host name and alert at 30, 14 and 7 days to expiry. If client IPs are required, enable PROXY protocol on both LB pairs and compatible dedicated target listeners. Trust only the connecting LB addresses, discard untrusted forwarded headers and test health probes independently.

### Routing and admission

Distinguish private target checks on HTTPS 8443 from the public [admission check](../reference/uptimefinch.md) on the actual gateway 443 listener. The first tests safe routing and drain state. The second must fail if fresh authority to admit work expires. Keep a non-sensitive status response reachable during an admission stop. Deny private lookups without current authorization.

A proposed private check interval of 10 seconds, timeout of 3 seconds and three failures must be tested. Do not depend on public status, mail or a particular model for general readiness. Enforce write authority, capacity and route permission again on every admission. Remove draining targets from new traffic and finish existing streams within the reviewed deadline. Never retry a dispatched stream at the proxy.

Use independently controlled authoritative DNS. Start with a proposed 60-second TTL. Keep reserve addresses out of normal answers and probe them directly with correct TLS names.

Both public pairs start closed to customer requests at the target proxy. Identify the ingress by its actual private LB peer, before processing forwarded client metadata. Permit only scoped rehearsal checks until release. Keep the reserve pair probe-only until an authorized switch. Enforce a common admission stop and limits on every pair, including requests on existing connections. Measure actual resolver convergence and long-lived connections. Changing an address cannot move a running stream.

## Placement and cost inputs

Each count denotes a separate VM or managed resource. Mirror compatible releases at both service sites. Use separate identities and resource limits for the API, static origins, staff interface and worker even where they share a machine. Keep durable work in the transactional outbox. Consumers use stable effect IDs and leases. There is no live workflow executor.

| Role | FSN1 | HEL1 | NBG1 | Initial size and reason |
| --- | ---: | ---: | ---: | --- |
| Application, static origins and worker | 1 | 1 | 0 | CX33 · 4 shared vCPU, 8 GB RAM, 80 GB disk. Bound background work to protect sign-in and status. |
| Streaming gateway | 1 | 1 | 0 | CX33 · same size. Isolate long connections, memory and provider credentials. |
| PostgreSQL | 1 | 1 | 1 | CX33 · one per site. Same promotion capacity. Qualify disk latency, WAL retention and rebuild space before deployment. |
| Transient coordination | 1 | 1 | 0 | CX23 · 2 shared vCPU, 4 GB RAM, 40 GB disk. Bound memory and rebuild from durable state. |
| Controlled outbound access and operator tunnel | 1 | 1 | 0 | CX23 · separate interfaces, processes and policies. No application credentials. Test each alone. |
| Internal metrics and alerts | 0 | 0 | 1 | CX23 · bounded retention, no payloads. Independent alert path required when this site fails. |
| Application LB11 and streaming LB11 | 2 | 0 | 2 | Two independent ingress classes per German site. |
| Encrypted object storage | 0 | 0 | 1 | One [Nuremberg bucket](https://docs.hetzner.com/storage/object-storage/overview/) plus an independently administered off-provider copy. |

## Network and access policy

```mermaid
flowchart TB
    Users["Customers"] -->|TCP 443| Front["Application and stream LBs"]
    Front -->|Private targets| Ingress["Host firewall · ingress listeners"]
    Ingress --> Services["Authorized app and gateway roles"]
    Staff["Approved staff"] -->|Restricted tunnel| Filter["Cloud Firewall · access hosts"]
    Filter --> Access["Private staff access proxy"]
    Access -->|HTTPS| Admin["Private staff API"]
    Admin --> Data["Host firewall · private data listeners"]
    Services --> Data
    Services -->|Mutual TLS| Proxy["Outbound proxy · per-role allowlist"]
    Proxy --> Out["Cloud Firewall · outbound rules"]
    Out --> Partners["Approved destinations only"]
```

The access and outbound proxies run as separate services on each of two hosts. A compromised host can affect both functions. Keep staff authentication and provider key custody outside those hosts. If the boundary fails review, separate the roles onto different machines and reprice before deployment.

Keep production in its own project. Use distinct private Networks for ingress, data and operations. Attach each VM only where needed. Ingress includes the four LBs and their matching targets. Data includes app, gateway, coordination and database hosts. Operations reaches the outbound proxies, private management listeners and monitoring. Use stable private addresses, authenticated services and default-deny host rules on every interface. Disable transit between these networks.

App and gateway hosts use all three [available Network attachments](https://docs.hetzner.com/networking/networks/faq/). Verify MTU, reboot persistence and isolation. Terminate tunnels at separate authenticated access proxies on Operations. Use named application-level outbound proxies and private service discovery for the writer. Avoid competing default routes and a floating private IP. Retrying through a second proxy requires proof that the first did not dispatch.

[Cloud Firewalls](https://docs.hetzner.com/cloud/firewalls/faq/) filter server public traffic. They do not protect private Network traffic. With no outbound rules, new outbound connections are allowed. [Private transport](https://docs.hetzner.com/networking/networks/faq/) has no automatic encryption. Use explicit outbound allow rules plus host filtering and mutual TLS or an authenticated tunnel. Apply Cloud Firewalls to the two public access hosts. [Private-only servers](https://docs.hetzner.com/cloud/servers/faq/) lack this service and Rescue. Require first-boot host isolation and a tested independent console or signed-image rebuild path. Treat LB listeners as a separate policy surface. Apply request size limits, timeouts and abuse controls at the edge proxy and service.

| Source | Allowed destination | Enforcement and denial case |
| --- | --- | --- |
| Internet | Public LBs on TCP 443 only | No public addresses on app, gateway, monitoring, coordination or database nodes. Reject direct public origins and unknown host names. |
| Each LB pair | Its two private proxies on TCP 443 and readiness on 8443 | Allow only corresponding LB source addresses. No general management or debugging response. |
| Approved operators | Restricted tunnel endpoints on UDP 51820, then named private services | Two public IPv4s, one per access VM. Restrict peer networks, require managed devices and individual credentials. Staff HTTPS and temporary operator SSH use distinct policies. No public SSH, database or staff listener. Require MFA and audited time-limited elevation. |
| Approved services | Current writer on TLS 5432, coordination clients on TLS 6379 | Separate workload roles. No writes from monitoring. Replicas authenticate to the writer with separate replication rights. Restrict cache replication to its peer. |
| Service and backup agents | Either authenticated outbound proxy on private TCP 8444 | No public default route on workloads. Each proxy enforces separate destination lists and identities. End-to-end TLS stays intact. Gateway alone reaches approved inference destinations and provider secrets. Limit payments, mail, archive, certificate and update traffic to their respective roles. |
| Infrastructure clients | Controlled DNS, time, signed releases and telemetry collectors | Restrict resolvers and time sources. Authenticate collectors, bound buffers and exclude request bodies, media, credentials and raw upstream errors. Test loss of either access VM. |

Tie permission to service and tenant at the application boundary. Network membership grants no refund or account access. Restrict operators independently of the proxy service. Losing both access paths stops external effects. Out-of-band incident access must remain possible without Portal login.

## State and recovery

### Durable admission

Use one private writer endpoint. App and gateway check durable authority for identity, revocations, holds and grants. Configure [synchronous replication](https://www.postgresql.org/docs/16/runtime-config-replication.html) with `ANY 1` of two individually authenticated, named standbys and [synchronous commit](https://www.postgresql.org/docs/16/runtime-config-wal.html) set to `on`. Require durable remote flush before acknowledging critical changes or dispatching any funded operation. Do not use standby reads for admission. If no peer can confirm, stop new mutations and reconcile any uncertain commit by its existing operation ID.

A [cancelled replication wait](https://github.com/postgres/postgres/blob/REL_16_STABLE/src/backend/replication/syncrep.c) can leave a locally visible transaction without remote confirmation. Bound client waiting independently of the commit. A local row, a timeout or a bare driver result is insufficient. Before acknowledging a critical mutation or releasing an outbox effect, require evidence that a named peer on the current timeline has flushed through the commit or a later verified WAL position. Include the durable claim on the exact operation and attempt. Invalidate the proof on writer change. This applies to Free calls, paid dispatch, merchant effects and grants. Keep ambiguous outcomes pending and query their original identity.

[Recheck at dispatch](../reference/service-contracts.md) for every queued effect, including Free and reused connections. Serialize with policy changes. Verify the current generation, claim, permissions, route, protected hold, capacity and spending limits, coordination state, synchronous peer and external archive coverage. Honor stops even if admission previously passed. If the attempt may already have left, keep the hold and look up the outcome.

Use the same durability boundary for permissions. A grant can authorize a private read, export or staff action only after its version is durably confirmed and current. Apply restrictive changes immediately. Deny access while revocation history or grant coverage is uncertain, including after a promotion.

One standby may be behind. Never infer election or freshness from the replication setting. Use the [fencing and comparison procedure](../runbooks/production-readiness.md#writer-recovery) before promotion. Coordination is disposable. Losing a verified counter or hold pauses new spending until rebuilt. Keep the [financial invariants](../decisions/0004-durable-usage.md) during restore.

### Archive continuity

Stream WAL continuously to two independent destinations, with a proposed 60-second archive switch interval. Use separate delivery queues with bounded local space, gap detection and alarms on retained WAL. Keep a replay source for the lagging destination. Never report a missing segment as archived. If queues or disk approach exhaustion, close writes before the database runs out of space.

Take daily encrypted base backups. Verify checksums and uninterrupted WAL coverage at each destination. Test a provisional seven-day PITR window with a prior starting base, subject to approved retention and deletion rules. Protect the external copy with independently held keys, deletion protection and a separate recovery identity.

Each admission site must verify a fresh, independently retrievable record of the last complete external base and uninterrupted WAL position even when internal monitoring fails. Measure elapsed time since the oldest uncovered committed change and refresh the proof at least every minute, including quiet periods. Alert at two minutes of lag. Stop new exposure at five minutes, or immediately if proof is missing, stale or unverifiable. Test loss of the local bucket while external archiving continues. A verified recovery point can still omit recent permissions and purchases. Apply the [missing-interval rule](../runbooks/production-readiness.md#writer-recovery) before restoring authority. Follow [PostgreSQL PITR guidance](https://www.postgresql.org/docs/16/continuous-archiving.html). Measure archive growth under light traffic and peaks. A forced WAL switch can increase storage.

Plan for [standby archiving](https://www.postgresql.org/docs/16/warm-standby.html). Ordinary primary archiving after promotion can miss inherited segments and timeline history. Preserve local copies until verified, use duplicate-safe archival from standbys or explicit backfill, and reject a same-name object with different bytes. Never declare a complete restore chain from the new timeline alone.

## Monthly model

**2026-12-20 · EUR net planning inputs, no order or guaranteed capacity.** The [provider catalog](https://www.hetzner.com/cloud/) indicates constrained availability. The [Helsinki reduction](https://www.hetzner.com/pressroom/price-reduction-cloud-servers-in-helsinki-now-15-percent-cheaper/) applies to new CPX and CCX orders or rescales. Apply no discount to CX. Use the [published cost comparison](https://cloudtally.eu/hetzner-cloud-prices) as a secondary price snapshot and replace every line with a location-specific quote before allocation.

| B · recurring item | Count and monthly unit rate | EUR |
| --- | ---: | ---: |
| CX33 | 7 × 8.49 | 59.43 |
| CX23 | 5 × 5.49 | 27.45 |
| LB11 including one [public IPv4](https://docs.hetzner.com/networking/load-balancers/overview/) each | 4 × (6.99 + 0.50) | 29.96 |
| [Additional primary IPv4](https://docs.hetzner.com/general/infrastructure-and-availability/ipv4-pricing/) for outbound and tunnel hosts | 2 × 0.50 | 1.00 |
| Object Storage base, within accrued quotas | 1 × 6.49 | 6.49 |
| **Hetzner subtotal** | **12 VMs, 4 LBs, 2 extra IPv4s, 1 storage base** | **124.33** |

Use the [study's $30 monthly allowance](../pilot-launch-review.md#hetzner-maliyeti-ve-yerleşim) once for external backup, key custody, mail, UptimeFinch and miscellaneous usage. Add a proposed €10 reserve for DNS and operations tooling. At $1.15 per euro, the planning total is `(124.33 + 10 + 30 / 1.15) × 1.15 = €184.48`, including 15% contingency. At $1.05–1.25 per euro it ranges from €187.34 to €182.08. The €275 envelope leaves €90.52 at the central rate. None of these figures grants spending authority.

| Scenario against B | Change to provider subtotal | Provider per month | Including allowances and contingency |
| --- | --- | ---: | ---: |
| A · FSN1 and HEL1 alone | Move monitoring to FSN1 and the bucket to HEL1. Remove the NBG1 standby and two LBs. Rehearse loss of the Finnish bucket with the external copy. | €100.86 | €157.49 |
| B · approved topology | As listed | €124.33 | €184.48 |
| More stream memory | Both gateways to CX43 at €15.99 each | €139.33 | €201.73 |
| C · dedicated database CPU | Three CCX13 at €42.99 twice in Germany and €36.49 in Finland | €221.33 | €296.03 |
| No CX in HEL1 | Replace only the three Finnish CX33 with CPX32 and two CX23 with CPX22 at the rates below | €210.83 | €283.95 |
| No CX stock | CPX32 at €35.49 × 4 and €29.99 × 3, CPX22 at €19.49 × 3 and €16.49 × 2 | €360.83 | €456.45 |

Assume reproducible server images and native database recovery. Optional [VM backups](https://docs.hetzner.com/cloud/billing/faq/) on all B instances would add about €17.38 before contingency. [Attached volumes are excluded](https://docs.hetzner.com/cloud/servers/backups-snapshots/faq/) from those images. Obtain separate prices for staging, recovery overlap, retention beyond quotas, network overage, additional volumes, licenses and any missing external services. Exclude tax, labor, payment fees and model spend. A stopped VM [still incurs charges](https://docs.hetzner.com/cloud/general/locations/). Order only after approval and delete temporary resources after evidence and retention checks.
