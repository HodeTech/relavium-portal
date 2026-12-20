# Deployment and continuity

```mermaid
flowchart LR
    Customers --> AppLB["Application ingress"]
    Hosts --> StreamLB["Streaming ingress"]
    AppLB --> API["Portal and public account API"]
    Staff["Private staff access"] --> Internal["Private staff API"]
    Internal --> DB
    StreamLB --> Gateways
    API --> DB["Single financial writer"]
    Gateways --> DB
    Gateways --> Fast["Transient coordination"]
    DB --> Standby["Standbys in separate locations"]
    DB --> Archive["Encrypted off-site recovery"]
    Standby -.->|Backfill| Archive
    Monitoring["UptimeFinch external probes"] --> AppLB
    Monitoring --> StreamLB
```

**Product Phase 2 · Build Phase 5 · 2026-12-20 · Architecture only**

The owner selected [Option B](../decisions/0010-pilot-production.md). Use the [production layout and cost model](production.md) and [incident decisions](../runbooks/production-readiness.md#incident-decisions) for future qualification.

The [release isolation proposal](../decisions/0005-release-isolation.md) remains open. The earlier [nine-server study](../pilot-launch-review.md#4-mimari-yayın-ve-işletme) is historical. Option B has two service sites and a reserve for ingress and data. Losing both service sites leaves no running application or gateway. Separate customer, staff and inference entry points, service credentials and operating environments. Keep internal stores and secret access away from browsers.

## Independent public status

[UptimeFinch](../decisions/0006-uptimefinch.md) serves `status.relavium.ai` separately from the Portal workspace. These proposed connections operate outside the synchronous customer request path.

```mermaid
flowchart LR
    subgraph Relavium
        App["Portal API and gateway"] --> Local["Private metrics"]
        Local --> Export["Bounded aggregate export"]
    end
    subgraph UptimeFinch
        Checks["Independent checks"] --> Eval["Evaluate component health"]
        Eval --> Page["Public page and read API"]
        Publish["Approved updates"] --> Page
        Publish --> Notify["Opted-in subscribers"]
    end
    Checks -->|Bounded readiness| App
    Export -.->|Asynchronous| Eval
    Owner["Relavium communications owner"] -->|Separate sign-in| Publish
    Observer["Independent observer"] --> Page
```

Review shared DNS, hosting, identity, notification and network dependencies. A second Hetzner location cannot demonstrate independence from a provider-wide failure. Validate the page, detection, publishing, delivery and alternate bulletin separately using the [integration profile](../reference/uptimefinch.md).

## During failure

Remove unhealthy targets from admission. Drain streams where possible. A failed writer requires isolation before promotion of a replacement. A second site alone cannot prove single-writer authority. If disputed, hold financial mutations and compare processor and provider records with open reservations before resumption.

Collect content-free signals for service readiness and customer impact. Separate gateway availability from route outcomes. Use [UptimeFinch and the independent fallback](../runbooks/incident-response.md#public-status-during-an-incident) under the incident owner's authority. [Operational measures](../reference/operations.md), [restore rehearsal](../runbooks/recovery.md) and [release procedure](../runbooks/release.md) define the evidence.
