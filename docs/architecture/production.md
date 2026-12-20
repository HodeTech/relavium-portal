# Production pilot on Hetzner

**Proposed · 2026-12-20 · [ADR-0010](../decisions/0010-pilot-production.md) · [P01-05](../roadmap/p01-foundation.md#p01-05-prepare-operating-environments)**

**No allocation now.** This is a bill of materials and a traffic plan for review. The separate [qualification and response plan](../runbooks/production-readiness.md) specifies when to order, what to prove and how to reverse a change. Do not reuse a preview machine, account, database, audience or deployment key.

## Request paths

Falkenstein (FSN1) and Helsinki (HEL1) run application and streaming replicas. Nuremberg (NBG1) supplies reserve ingress, the third PostgreSQL node and internal monitoring. All three are in [eu-central](https://docs.hetzner.com/cloud/general/locations/). They share provider and network risks. Confirm eligibility for both countries for each data class, backup, workload identity and contracted model route before admitting real data.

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

Dotted arrows show DNS changes under operator control. Each of the four load balancers has two preconfigured **private IPv4** targets in its own service pool, one per service site. No load balancer forwards to another. Prefer equal distribution initially. Measure long-lived stream imbalance and test least connections before changing policy.

- Publish `portal.relavium.ai` and `api.relavium.ai` on application ingress. Isolate the signed merchant callback path. Keep `gateway.relavium.ai` on stream ingress. Publish only tested address families. Admin uses private DNS and a separate authenticated staff origin at `admin.relavium.ai`. Public listeners reject staff hosts and unknown names.
- The [LB11 catalog](https://www.hetzner.com/cloud/load-balancer/) lists FSN1 and NBG1. This design needs no Helsinki LB. [Cross-location targets](https://docs.hetzner.com/networking/load-balancers/faq/) are possible in the same network zone and private Network. Hardware failover of one LB cannot recover a lost location. Treat the published 10,000 connections as a product limit. Measure application capacity separately.
- Pass TCP 443 through to the target reverse proxy. Terminate TLS separately for each environment and service. A managed HTTPS listener would forward HTTP to targets. Use scoped DNS challenges for renewal, overlap certificates, test both ingress pairs with the original host name and alert at 30, 14 and 7 days to expiry. Accept original client metadata only from configured proxies on a dedicated listener.
- Check target readiness on a separate private HTTPS port with bounded checks. A proposed interval of 10 seconds, timeout of 3 seconds and three failures must be tested. Do not depend on public status, mail or a particular model for general readiness. Enforce write authority, capacity and route permission again on every admission. Remove draining targets from new traffic and finish existing streams within the reviewed deadline. Never retry a dispatched stream at the proxy.
- Use independently controlled authoritative DNS. Start with a proposed 60-second TTL. Keep reserve addresses out of normal answers and probe them directly with correct TLS names. Measure actual resolver convergence and long-lived connections. Changing an address cannot move a running stream.

## Placement and cost inputs

Each count denotes a separate VM or managed resource. Mirror compatible releases at both service sites. Use separate identities and resource limits for the API, static origins, staff interface and worker even where they share a machine. Keep durable work in the transactional outbox. Consumers use stable effect IDs and leases. There is no live workflow executor.

| Role | FSN1 | HEL1 | NBG1 | Initial size and reason |
| --- | ---: | ---: | ---: | --- |
| Application, static origins and worker | 1 | 1 | 0 | CX33 · 4 shared vCPU, 8 GB RAM, 80 GB disk. Bound background work to protect sign-in and status. |
| Streaming gateway | 1 | 1 | 0 | CX33 · same size. Isolate long connections, memory and provider credentials. |
| PostgreSQL | 1 | 1 | 1 | CX33 · one per site. Same promotion capacity. Qualify disk latency, WAL retention and rebuild space before approval. |
| Transient coordination | 1 | 1 | 0 | CX23 · 2 shared vCPU, 4 GB RAM, 40 GB disk. Bound memory and rebuild from durable state. |
| Controlled outbound access and operator tunnel | 1 | 1 | 0 | CX23 · separate interfaces, processes and policies. No application credentials. Test each alone. |
| Internal metrics and alerts | 0 | 0 | 1 | CX23 · bounded retention, no payloads. Independent alert path required when this site fails. |
| Application LB11 and streaming LB11 | 2 | 0 | 2 | Two independent ingress classes per German site. |
| Encrypted object storage | 0 | 0 | 1 | One [Nuremberg bucket](https://docs.hetzner.com/storage/object-storage/overview/) plus an independently administered off-provider copy. |

## Network and access policy

Keep production in its own project. Use distinct private Networks for ingress, data and operations. Attach each VM only where needed. Ingress includes the four LBs and their matching targets. Data includes app, gateway, coordination and database hosts. Operations reaches the outbound proxies, private management listeners and monitoring. Use stable private addresses, authenticated services and default-deny host rules on every interface. Disable transit between these networks. Test the interface limits, MTU and paths before rollout.

[Cloud Firewalls](https://docs.hetzner.com/cloud/firewalls/faq/) filter server public traffic. They do not protect private Network traffic. With no outbound rules, new outbound connections are allowed. [Private transport](https://docs.hetzner.com/networking/networks/faq/) has no automatic encryption. Use explicit outbound allow rules plus host filtering and mutual TLS or an authenticated tunnel. Treat LB listeners as a separate policy surface. Apply request size limits, timeouts and abuse controls at the edge proxy and service.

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

Use one private writer endpoint. App and gateway check durable authority for identity, revocations, holds and grants. Configure [synchronous replication](https://www.postgresql.org/docs/16/runtime-config-replication.html) with `ANY 1` of two individually authenticated, named standbys and [synchronous commit](https://www.postgresql.org/docs/16/runtime-config-wal.html) set to `on`. Require durable remote flush before acknowledging critical changes or dispatching a paid call. Do not use standby reads for admission. If no peer can confirm, stop new mutations, bound waits and reconcile any uncertain commit by its existing operation ID.

One standby may be behind. Never infer election or freshness from the replication setting. Use the [fencing and comparison procedure](../runbooks/production-readiness.md#writer-recovery) before promotion. Coordination is disposable. Losing a verified counter or hold pauses new spending until rebuilt. Keep the [financial invariants](../decisions/0004-durable-usage.md) during restore.

Stream WAL continuously to two independent destinations, with a proposed 60-second archive switch interval. Take daily encrypted base backups. Verify checksums and uninterrupted WAL coverage at each destination. Test a provisional seven-day PITR window with a prior starting base, subject to approved retention and deletion rules. Protect the external copy with independently held keys, deletion protection and a separate recovery identity. Alert on oldest unarchived change at two minutes and stop new financial exposure at five minutes without independently recoverable coverage. Follow [PostgreSQL PITR guidance](https://www.postgresql.org/docs/16/continuous-archiving.html). Measure archive growth under light traffic and peaks. A forced WAL switch can increase storage.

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
| A · FSN1 and HEL1 alone | Move monitoring to FSN1. Remove NBG1 standby and two LBs. | €100.86 | €157.49 |
| B · proposed | As listed | €124.33 | €184.48 |
| More stream memory | Both gateways to CX43 at €15.99 each | €139.33 | €201.73 |
| C · dedicated database CPU | Three CCX13 at €42.99 twice in Germany and €36.49 in Finland | €221.33 | €296.03 |
| No CX stock | CPX32 at €35.49 × 4 and €29.99 × 3, CPX22 at €19.49 × 3 and €16.49 × 2 | €360.83 | €456.45 |

Assume reproducible server images and native database recovery. Optional [VM backups](https://docs.hetzner.com/cloud/billing/faq/) on all B instances would add about €17.38 before contingency. [Attached volumes are excluded](https://docs.hetzner.com/cloud/servers/backups-snapshots/faq/) from those images. Obtain separate prices for staging, recovery overlap, retention beyond quotas, network overage, additional volumes, licenses and any missing external services. Exclude tax, labor, payment fees and model spend. A stopped VM [still incurs charges](https://docs.hetzner.com/cloud/general/locations/). Order only after approval and delete temporary resources after evidence and retention checks.
