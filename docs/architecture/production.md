# Production pilot on Hetzner

**Option B architecture approved · 2026-12-20 · [ADR-0010](../decisions/0010-pilot-production.md) · [P01-05](../roadmap/p01-foundation.md#p01-05-prepare-operating-environments)**

**No allocation now.** The owner approved the topology. Sizing, prices and operating targets still require verification. The separate [qualification and response plan](../runbooks/production-readiness.md) specifies when to order, what to prove and how to reverse a change. Do not reuse a preview machine, account, database, audience or deployment key.

The controls below are proposals to qualify. NBG1 has no service replicas. No two-site loss leaves both working service capacity and a synchronous peer. See the [recovery limits](../decisions/0010-pilot-production.md#scope-clarification) before scheduling maintenance.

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
    DE -.->|Backfill| Archive
    FI -.->|Backfill| Archive
    Archive --> Local["NBG1 · object storage"]
    Archive --> Outside["Independent provider and account"]
```

Dotted DNS arrows show changes under operator control. Standby arrows show archival backfill after failover. Each of the four load balancers has two preconfigured **private IPv4** targets in its own service pool, one per service site. No load balancer forwards to another. Start with round robin. Measure long-lived stream imbalance and test least connections before changing policy.

### Host names and listeners

Publish `portal.relavium.ai` and `api.relavium.ai` on application ingress. Keep `gateway.relavium.ai` on stream ingress. Publish only tested address families.

Reserve a separate, environment-specific merchant callback name on application ingress. Route only its registered POST path to an isolated receipt listener and process. Bound body bytes, concurrency, rate and deadline independently of sign-in. Set limits from the reviewed merchant contract before registration. Verify the signature over the bounded raw body, timestamp and destination before parsing. Match the transaction and owner, record the merchant event ID and digest with a dedicated outbox entry, then acknowledge only after [durable confirmation](#durable-admission). Exact replay returns the same receipt. Quarantine conflicting content. Only the scoped reconciliation worker may apply the effect. Never grant rights on a browser return.

Admin uses private DNS and a separate authenticated staff origin at `admin.relavium.ai`. Bind the staff UI and its API routes only to Operations. Enforce capability, tenant, current assignment and audit on either replica. Public listeners reject staff hosts, staff-only API paths and unknown names.

The [LB11 catalog](https://www.hetzner.com/cloud/load-balancer/) lists FSN1 and NBG1. Confirm both sites and stock against the actual project quote. This design needs no Helsinki LB. [Cross-location targets](https://docs.hetzner.com/networking/load-balancers/faq/) are possible in the same network zone and private Network. Hardware failover of one LB cannot recover a lost location. Treat the published 10,000 connections as a product limit. Measure application capacity separately.

Pass TCP 443 through to the target reverse proxy. Terminate TLS separately for each environment and service. A managed HTTPS listener would forward HTTP to targets. Use scoped DNS challenges for renewal, overlap certificates, test both ingress pairs with the original host name and alert at 30, 14 and 7 days to expiry. If client IPs are required, enable PROXY protocol on both LB pairs and compatible dedicated target listeners. Trust only the connecting LB addresses, discard untrusted forwarded headers and test health probes independently.

### Routing and admission

Distinguish private target checks on HTTPS 8443 from the public [admission check](../reference/uptimefinch.md) on the actual gateway 443 listener. The private check must fail on drain or loss of fresh local access to the current writer, required coordination or archive proof. Withdraw an isolated target from both LB pairs even if its process responds. Fail the public check on loss of admission authority. Retain only non-sensitive status on reachable listeners, with independent status during total withdrawal. Deny private lookups without current authorization.

A proposed private check interval of 10 seconds, timeout of 3 seconds and three failures must be tested. Do not depend on public status, mail or a particular model for general readiness. Enforce write authority, capacity and route permission again on every admission. Remove draining targets from new traffic and finish existing streams within the reviewed deadline. Never retry a dispatched stream at the proxy.

Use independently controlled authoritative DNS. Start with a proposed 60-second TTL. Keep reserve addresses out of normal answers and probe them directly with correct TLS names.

Both public pairs start closed to customer requests at the target proxy. Identify the ingress by its actual private LB peer, before processing forwarded client metadata. Permit only scoped rehearsal checks until release. Keep the reserve pair probe-only until an authorized switch. Enforce a common admission stop and limits on every pair, including requests on existing connections. Measure actual resolver convergence and long-lived connections. Changing an address cannot move a running stream.

## Placement and cost inputs

Each count denotes a separate VM or managed resource. Mirror compatible releases at both service sites. Portal, Admin, API, receipt processing and the worker may share the application VM. Isolate processes, service identities, secrets, resource limits and release units. Give each HTTP origin a separate host name and upstream listener behind the appropriate ingress. Keep streaming on separate gateway VMs. Keep durable work in the transactional outbox. Consumers use stable effect IDs and leases. There is no live workflow executor.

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

The access and outbound proxies run as separate services on each of two hosts. A compromised host can affect both functions. Keep staff authentication and provider key custody outside those hosts. Require security review of joint compromise and explicit owner acceptance of the residual risk before deployment. Otherwise hold deployment and review the [separate-host scenario](#monthly-model).

Keep production in its own project. Use distinct private Networks for ingress, data and operations. Attach each VM only where needed. Ingress includes the four LBs and their matching targets. Data includes app, gateway, coordination and database hosts. Operations reaches the outbound proxies, private management listeners and monitoring. Use stable private addresses, authenticated services and default-deny host rules on every interface. Disable transit between these networks.

Attach each PostgreSQL and coordination VM directly to Operations as well as Data. Place the NBG1 collector on Operations only. Bind replication, database and coordination listeners to Data only. From the Operations interfaces allow the named backup, update and monitoring agents to reach both proxy addresses on TCP 8444 with mutual TLS and the scoped relay and telemetry flows below. Admit operator sessions only through the access policy. Deny routing, NAT and generic forwarding. Rehearse archive delivery from each possible writer with one proxy down.

App and gateway hosts use all three [available Network attachments](https://docs.hetzner.com/networking/networks/faq/). Verify MTU, reboot persistence and isolation. Terminate tunnels at separate authenticated access proxies on Operations. Use named application-level outbound proxies and private service discovery for the writer. Avoid competing default routes and a floating private IP. Retrying through a second proxy requires proof that the first did not dispatch.

[Cloud Firewalls](https://docs.hetzner.com/cloud/firewalls/faq/) filter server public traffic. They do not protect private Network traffic. With no outbound rules, new outbound connections are allowed. [Private transport](https://docs.hetzner.com/networking/networks/faq/) has no automatic encryption. Use explicit outbound allow rules plus host filtering and mutual TLS or an authenticated tunnel. Apply Cloud Firewalls to the two public access hosts. [Private-only servers](https://docs.hetzner.com/cloud/servers/faq/) lack this service and Rescue. Require first-boot host isolation and a tested independent console or signed-image rebuild path. Treat LB listeners as a separate policy surface. Apply request size limits, timeouts and abuse controls at the edge proxy and service.

| Source | Allowed destination | Enforcement and denial case |
| --- | --- | --- |
| Internet | Public LBs on TCP 443 only | No public addresses on app, gateway, monitoring, coordination or database nodes. Reject direct public origins and unknown host names. |
| Each LB pair | Its two private proxies on TCP 443 and readiness on 8443 | Allow only corresponding LB source addresses. No general management or debugging response. |
| Approved operators | Restricted tunnel endpoints on UDP 51820, then named private services | Two public IPv4s, one per access VM. Restrict peer networks, require managed devices and individual credentials. Staff HTTPS and temporary operator SSH use distinct policies. No public SSH, database or staff listener. Require MFA and audited time-limited elevation. |
| API, gateway and worker identities | Current writer on TLS 5432, scoped coordination on TLS 6379 | Enforce current tenant, capability and operation at both service and storage. Deny cross-owner access. Static origins have no data login. Replication identities can reach only the designated peer. |
| Receipt listener and reconciliation worker | Dedicated receipt store and queue on the writer | Separate receipt insert and effect grants. Deny general account access and arbitrary postings. Audit signature outcome, duplicate disposition and scoped effect without raw bodies. |
| Service and backup agents | Either authenticated outbound proxy on private TCP 8444 | No public default route on workloads. Each proxy enforces separate destination lists and identities. End-to-end TLS stays intact. Gateway alone reaches approved inference destinations and provider secrets. Limit payments, archive, certificate and update traffic to their respective roles. Only authorized delivery roles may reach the approved [HodeConnect](../reference/hodeconnect.md) service. Exclude direct mail-provider and SMTP access. |
| Outbound proxy identity | Private permit verifier on Operations over TLS 8445 | Permit validation only. Deny direct database access. Record sender generation, safe reference and decision. |
| Backup, verification and admission agents | Through 8444 to named archive or proof endpoints on TLS 443 | Distinct append, verification and proof-only read identities. No deletion or restore keys. Audit generation and coverage. |
| Infrastructure clients | Private discovery and time relays on Operations, signed releases and authenticated telemetry collectors | Restrict callers by service role. No monitoring writes to business stores. Bound buffers and exclude request bodies, media, credentials and raw upstream errors. Test loss of either access VM. |

Tie permission to service and tenant at the application boundary. Network membership grants no refund or account access. Restrict operators independently of the proxy service. Losing both access paths stops external effects. Out-of-band incident access must remain possible without Portal login.

### Operator access and discovery

Budget a separately administered, redundant managed identity broker outside the twelve VMs. Require independent failure domains, managed device verification, staff and operator clients with distinct audiences, short-lived credentials and an independently available revocation path. Managed clients contact the broker over HTTPS. Private relying parties use their own allowlisted 8444 path to its TLS 443 endpoints. No inbound broker connection to Data is needed. Require fresh authorization and audit before granting or extending access. On broker failure, deny grants and exercise the independent recovery procedure below. Qualify data location, loss of one endpoint and total outage before ordering.

Use the tunnel for transport only. A separate identity broker verifies a managed device and hardware-backed MFA. Issue short-lived staff sessions or individual SSH certificates for an approved role, target and incident, with a proposed 15-minute elevation limit. Record approval, principal, action, target and outcome in an independently retained log. Terminate open sessions on expiry or revocation. Deny staff shell access and any elevation without an audit path.

For loss of both access hosts or the identity service, qualify an independent provider control-plane identity for power isolation and console access. Prefer a signed-image rebuild of a fenced access host within approved capacity if direct console access is unavailable. Require the incident lead and a second custodian, separately held hardware keys, independent DNS and recovery accounts, time-limited access, audit review and credential rotation. If neither access path is proven, keep the service closed.

Run separate private DNS and time relays on each access VM within tested capacity. Restrict private DNS over TLS on TCP 853 to authenticated workloads and managed tunnel clients. Serve separate staff and service zones from signed revisions. Only the relays may reach allowlisted upstream resolvers and time sources. Restrict authenticated time exchange to TCP 4460 and UDP 123 between clients, relays and approved sources. Deny arbitrary forwarding. Test both relays separately. Remove affected targets and suspend time-dependent grants, window changes and dispatch if sync is uncertain or absolute clock offset reaches one second. Restore only after independent time checks agree.

Publish a signed writer identity and generation with a proposed five-second discovery TTL. Check the generation on each checkout and effect, including persistent connections. Refuse stale or conflicting answers. During [writer recovery](../runbooks/production-readiness.md#writer-recovery), invalidate old sessions and pools before publishing a replacement. A name change alone cannot fence a writer.

## State and recovery

### Durable admission

Use one private writer endpoint. App and gateway check durable authority for identity, revocations, holds and grants. Configure [synchronous replication](https://www.postgresql.org/docs/16/runtime-config-replication.html) with `ANY 1` of two individually authenticated, named standbys and [synchronous commit](https://www.postgresql.org/docs/16/runtime-config-wal.html) set to `on`. Require durable remote flush before acknowledging critical changes or dispatching any funded operation. Do not use standby reads for admission. If no peer can confirm, stop new mutations and reconcile any uncertain commit by its existing operation ID.

A [cancelled replication wait](https://github.com/postgres/postgres/blob/REL_16_STABLE/src/backend/replication/syncrep.c) can leave a locally visible transaction without remote confirmation. Bound client waiting independently of the commit. A local row, a timeout or a bare driver result is insufficient. Before acknowledging a critical mutation or releasing an outbox effect, require evidence that a named peer on the current timeline has flushed through the commit or a later verified WAL position. Include the durable claim on the exact operation and attempt. Invalidate the proof on writer change. This applies to Free calls, paid dispatch, merchant effects and grants. Keep ambiguous outcomes pending and query their original identity.

[Recheck at dispatch](../reference/service-contracts.md) for every queued effect, including Free and reused connections. Serialize with policy changes. Verify the current generation, claim, permissions, route, protected hold, capacity and spending limits, coordination state, synchronous peer and external archive coverage. Honor stops even if admission previously passed. If the attempt may already have left, keep the hold and look up the outcome.

At each outbound proxy, require an authenticated, single-use permit bound to the sender generation, operation, attempt, destination and expiry. Use a private mutual TLS endpoint on the application tier to verify and consume it atomically against the current writer before opening a dedicated effect channel. Deny on loss of authority. Disallow sharing tunnels across effects. The gateway retains provider credentials and end-to-end TLS. Close channels on revocation and fence unreachable senders before replacement. Treat any permit consumed before a racing stop as possible dispatch.

Use the same durability boundary for permissions. A grant can authorize a private read, export or staff action only after its version is durably confirmed and current. Apply restrictive changes immediately. Deny access while revocation history or grant coverage is uncertain, including after a promotion.

One standby may be behind. Never infer election or freshness from the replication setting. Use the [fencing and comparison procedure](../runbooks/production-readiness.md#writer-recovery) before promotion. Coordination is disposable. Losing a verified counter or hold pauses new spending until rebuilt. Keep the [financial invariants](../decisions/0004-durable-usage.md) during restore.

### Archive continuity

Stream WAL continuously to two independent destinations, with a proposed 60-second archive switch interval. Use separate delivery queues with bounded local space, gap detection and alarms on retained WAL. Keep a replay source for the lagging destination. Never report a missing segment as archived. If queues or disk approach exhaustion, close writes before the database runs out of space.

Take daily encrypted base backups. Verify checksums and uninterrupted WAL coverage at each destination. Test a provisional seven-day PITR window with a prior starting base, subject to approved retention and deletion rules. Protect the external copy with independently held keys, deletion protection and a separate recovery identity.

Place two independent verification workers on the FSN1 and HEL1 coordination VMs, one per site. Isolate process identities, memory, CPU and keys from coordination and the archive writer. Neither worker needs a database login. Each reads the external copy through either proxy and writes only its own signed proof stream. Pin both keys and track a separate sequence per signer. Compare each proof to the independently established current writer generation and timeline. One fresh matching proof suffices during loss of a worker or site. Alert on loss of redundancy. Conflicting coverage for the same segment, contradictory valid proofs or loss of all qualifying proofs close admission immediately. Test either site alone, key rotation and restoration of the sequence floors before opening writes.

Have the archive agent publish a manifest with environment, cluster ID, writer generation, timeline ancestry, base ID and checksum, contiguous WAL range, covered log sequence number and commit time. An independent verifier reads the external objects, checks continuity and signs a sequenced proof with its own key and verification time every 30 seconds, including quiet periods. Each admission site retrieves it through either authorized proxy and verifies the signature against a pinned independent key, even when NBG1 monitoring is unavailable. Reject wrong scope, signature, generation, rollback, future time, missing segments or proof age of 60 seconds or more. Compare coverage with the oldest uncovered commit on the writer. Alert at two minutes of lag.

At five minutes of uncovered changes, or immediately on unverifiable proof, stop all business mutations and dispatch, including Free, grants, reservations, callback acknowledgements and settlements. Deny uncertain access and retain restrictive stops. Preserve in-flight holds and collect terminal evidence independently for reconciliation. Do not release an irreversible external effect without independent recovery evidence for its exact claim. Test how this affects latency before relying on the capacity model. Allow only recovery work, evidence capture and authorized status reads. If independent records cannot establish an outcome, keep it pending under the [missing-interval rule](../runbooks/production-readiness.md#writer-recovery).

Test loss of the local bucket while external archiving continues. Follow [PostgreSQL PITR guidance](https://www.postgresql.org/docs/16/continuous-archiving.html). Measure archive growth under light traffic and peaks. A forced WAL switch can increase storage.

Plan for [standby archiving](https://www.postgresql.org/docs/16/warm-standby.html). Ordinary primary archiving after promotion can miss inherited segments and timeline history. Preserve local copies until verified, use duplicate-safe archival from standbys or explicit backfill, and reject a same-name object with different bytes. Never declare a complete restore chain from the new timeline alone.

## Monthly model

**2026-12-20 · EUR net planning inputs, no order or guaranteed capacity.** The [provider catalog](https://www.hetzner.com/cloud/) indicates constrained availability. The [Helsinki reduction](https://www.hetzner.com/pressroom/price-reduction-cloud-servers-in-helsinki-now-15-percent-cheaper/) applies to new CPX and CCX orders or rescales. Apply no discount to CX. The CPX sensitivity uses the rounded price pairs below. They imply reductions of about 15.5% for CPX32 and 15.4% for CPX22. Do not apply another percentage. Use the [published cost comparison](https://cloudtally.eu/hetzner-cloud-prices) as a secondary price snapshot and replace every line with a location-specific quote before allocation.

| B · recurring item | Count and monthly unit rate | EUR |
| --- | ---: | ---: |
| CX33 | 7 × 8.49 | 59.43 |
| CX23 | 5 × 5.49 | 27.45 |
| LB11 including one [public IPv4](https://docs.hetzner.com/networking/load-balancers/overview/) each | 4 × (6.99 + 0.50) | 29.96 |
| [Additional primary IPv4](https://docs.hetzner.com/general/infrastructure-and-availability/ipv4-pricing/) for outbound and tunnel hosts | 2 × 0.50 | 1.00 |
| Object Storage base, within accrued quotas | 1 × 6.49 | 6.49 |
| **Hetzner subtotal** | **12 VMs, 4 LBs, 2 extra IPv4s, 1 storage base** | **124.33** |

Use the [study's $30 monthly allowance](../pilot-launch-review.md#hetzner-maliyeti-ve-yerleşim) once for external backup, key custody, HodeConnect, UptimeFinch and miscellaneous usage. Reconcile shared email costs once by producer before launch. Add a proposed €10 reserve for DNS and operations tooling. At $1.15 per euro, the planning total is `(124.33 + 10 + 30 / 1.15) × 1.15 = €184.48`, including 15% contingency. At $1.05–1.25 per euro it ranges from €187.34 to €182.08. The €275 envelope leaves €90.52 at the central rate. None of these figures grants spending authority.

| Scenario against B | Change to provider subtotal | Provider per month | Including allowances and contingency |
| --- | --- | ---: | ---: |
| A · FSN1 and HEL1 alone | Move monitoring to FSN1 and the bucket to HEL1. Remove the NBG1 standby and two LBs. Rehearse loss of the Finnish bucket with the external copy. | €100.86 | €157.49 |
| B · approved topology | As listed | €124.33 | €184.48 |
| Separate access from outbound | Two additional CX23 and two public IPv4s at the same assumed rates, subject to review | €136.31 | €198.26 |
| More stream memory | Both gateways to CX43 at €15.99 each | €139.33 | €201.73 |
| C · dedicated database CPU | Three CCX13 at €42.99 twice in Germany and €36.49 in Finland | €221.33 | €296.03 |
| No CX in HEL1 | Replace only the three Finnish CX33 with CPX32 and two CX23 with CPX22 at the rates below | €210.83 | €283.95 |
| No CX stock | CPX32 at €35.49 × 4 and €29.99 × 3, CPX22 at €19.49 × 3 and €16.49 × 2 | €360.83 | €456.45 |

The model includes no emergency service pool or extra synchronous peer. Include independent paging, heartbeat checks, proof verification, relay load, identity and emergency access in the quote. The €10 tooling reserve must cover the managed broker including MFA and audit, paging and DNS together. Its sufficiency is unverified. Include verifier capacity in both coordination VM trials and account for external signing and storage operations. Price any shortfall separately before approval.

**Storage sensitivity.** The study allows 1 TB for external backup. As a sizing example, nine 40 GiB bases including overlap plus eight days at one 16 MiB WAL segment per minute total 540 GiB per destination. Retaining three copies of each WAL segment would raise that to 900 GiB before versions, history and metadata. Higher write rates can exceed both estimates. Measure retained bytes, duplicate uploads, transfer, requests, restore and key costs. At a projected 80% of any allowance, reprice before allocation or growth. Keep retention and the independent copy intact.

Assume reproducible server images and native database recovery. Optional [VM backups](https://docs.hetzner.com/cloud/billing/faq/) on all B instances would add about €17.38 before contingency. [Attached volumes are excluded](https://docs.hetzner.com/cloud/servers/backups-snapshots/faq/) from those images. Obtain separate prices for staging, recovery overlap, retention beyond quotas, network overage, additional volumes, licenses and any missing external services. Exclude tax, labor, payment fees and model spend. A stopped VM [still incurs charges](https://docs.hetzner.com/cloud/general/locations/). Order only after approval and delete temporary resources after evidence and retention checks.
