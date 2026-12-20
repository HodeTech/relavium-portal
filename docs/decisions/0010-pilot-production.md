# Portal ADR-0010 — Place the production pilot on Hetzner

**Accepted · Option B · Architecture only · 2026-12-20 · P01-05**

**Author** Codex · **Decision owner** Relavium product owner · **Technical reviewers** Platform, data, security and operations

## Approval scope

On 2026-12-20 the Relavium product owner explicitly approved **Option B** as the production pilot architecture. Defer every new allocation and installation, including short-lived staging, until the owner confirms production deployment readiness and separately authorizes the exact cost and scope. This record authorizes no reservation, purchase, connection, data transfer or traffic change. Existing Helsinki previews stay separate.

## Context

The [earlier study](../pilot-launch-review.md#hetzner-maliyeti-ve-yerleşim) proposed nine servers across two German locations. The current request adds Helsinki and prioritizes CX23 and CX33. We need a recoverable spending ledger, independent stream admission and useful service during maintenance. Choose based on failure behavior as well as price.

This placement decision draws on [ADR-0005](0005-release-isolation.md) and [ADR-0004](0004-durable-usage.md). Both remain proposed. [ADR-0009](0009-private-recovery.md) covers a stopped local database only. [UptimeFinch](0006-uptimefinch.md) retains its own release and failure boundary.

## Alternatives

The [same estimate](../architecture/production.md#monthly-model) includes external allowances and contingency in every row. All options need the same custody, restore, workload and data-location review.

| Option | Topology | Consequence of losing a location | Model per month |
| --- | --- | --- | ---: |
| A · Two sites | Falkenstein and Helsinki. Two front doors in Falkenstein, one database standby in Helsinki. | Falkenstein loss removes both endpoints. Either site loss stops synchronous writes until the second copy is rebuilt. | €157.49 |
| **B · Two service sites and a recovery site** | Same two service sites. Nuremberg adds a second pair of front doors and a third database copy. | A single standby loss leaves a synchronous peer. Loss of the writer still requires fencing, evidence and manual promotion. | **€184.48** |
| C · Dedicated database CPUs | B with three CCX13 database hosts. | Same site behavior. Dedicated CPU reduces scheduling contention. Disk and network latency still require measurement. | €296.03 |

A single site with backups fails the requested geographic separation. A dedicated CPU is justified only if measured contention prevents safe admission. Under B the extra €23.47 of provider cost over A buys an alternate endpoint for each traffic class and one more durable copy. We pay for these at launch even when the reserve endpoints carry no customers.

## Decision

Use [B and its boundaries](../architecture/production.md). Keep one writer, two named physical standbys and synchronous confirmation from at least one of them. Keep both service tiers warm in Germany and Finland. Use two app LBs and two streaming LBs, one of each in Falkenstein and Nuremberg. Move DNS under incident authority. Never let a routing decision promote a database or replay a model request.

The protected financial path takes priority over uptime. With uncertain authority, no durable peer or incomplete reconciliation, pause new paid work. The provider-wide failure case still requires independent recovery and communication.

## Consequences and reversal

The design adds three machines relative to the earlier study and requires exercising both Germany–Finland paths. The model depends on limited shared-instance supply. Even replacing just the Finnish CX hosts with CPX would put this model over the €275 planning envelope. Reopen this decision if Finland cannot process the approved data, a site or size is unavailable, the cost envelope is exceeded, or [capacity and recovery gates](../runbooks/production-readiness.md) fail. A smaller pilot limit is preferable to unverified failover. Returning to A needs explicit risk acceptance. No automatic downgrade is allowed.

### Europe-wide outage risk

All three server locations are in Europe. A widespread regional disruption could make both service sites and the recovery site unavailable together. An independent backup alone cannot keep the service running. The owner acknowledged this residual risk when selecting B.

**After the platform becomes operational**, revisit disaster recovery center (DRC) planning, including whether to maintain recovery capacity outside Europe. This is a follow-up note only. No additional site, funding or cross-region data transfer is approved. The existing [backup, restore and incident checks](../runbooks/production-readiness.md#incident-decisions) still apply.

### Scope clarification

**2026-12-20.** “Recovery site” in option B means reserve load balancers, a database copy, monitoring and archive storage in Nuremberg. There is no third service pool. Losing both service sites leaves the reserve without targets. Losing both German sites leaves Helsinki without public ingress. Losing Helsinki and Nuremberg leaves Falkenstein without a synchronous peer. Treat maintenance plus loss of the other site the same way. [Keep affected operations closed](../runbooks/production-readiness.md#incident-decisions) until the required resources and authority return. No emergency capacity or budget is included.

The proposed two-hour exercise assumes an available, authorized recovery destination. A two-site, provider-wide or Europe-wide loss has no demonstrated recovery time under this placement. Platform and operations should present these scenarios and alternatives to the product owner at the first operational review after launch, or earlier if qualification fails. Record a dated DRC disposition and next review there. This clarification leaves the accepted topology and allocation restrictions unchanged.
