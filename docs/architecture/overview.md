# Service topology

```mermaid
flowchart LR
    CLI["Local client"] -->|Device and usage| API["Account API"]
    CLI -->|Selected model request| GW["Gateway"]
    Web["Customer portal"] --> API
    Staff["Admin"] --> API
    API --> Records["Identity, policy and financial records"]
    GW --> Records
    GW -->|Permitted call| Upstream["Approved deployment"]
    API --> MoR["Merchant"]
    Records --> Worker["Internal delivery and reconciliation"]
    Worker -.->|Approved email intents| Mail["HodeConnect"]
    Mail -.->|Delivery records and future inbound handoff| Worker
    Catalog["Official Catalog input"] --> API
    API --> Public["Public projection"]
```

**Product Phase 2 · Build Phase 5 · 2026-12-19 · Design baseline**

The customer application and the staff application use different privileges. They meet at the account service. The gateway authenticates the selected owner, waits for capacity and obtains spend authority for a single call. Only that service uses upstream credentials. The [domain map](../analysis/private/product-decisions.md#deployment-and-architecture-context) and [service decision](../decisions/0001-service-boundaries.md) keep local execution independent.

Dashed [HodeConnect](../reference/hodeconnect.md) paths show planned integration. Workers submit scoped intents and pull delivery events. Inbound support requires a separate contract. The private build supports local capture and a [synthetic REST v2 rehearsal](../roadmap/hodeconnect-delivery.md).

## Failure boundaries

- Account or publication outage prevents new operations that cannot be authorized. Local direct connections keep working.
- A provider outage affects eligible routes individually. An uncertain prior call retains exposure. Switching requires an eligible alternative and independent authority.
- Merchant delay leaves an identifiable pending purchase. Internal work can check status and deliver notices without taking a second payment.
- Mail failure delays the affected notices or code flow. Keep unrelated service health, direct connections, financial truth and independent incident communication intact.
- A browser can lose connectivity without undoing a confirmed charge or renewing permissions.

See [interface ownership](../reference/service-contracts.md), [data ownership](../reference/data-ownership.md) and [catalog synchronization](catalog-portal-sync.md).
