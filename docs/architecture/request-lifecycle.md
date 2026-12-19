# Managed request lifecycle

```mermaid
flowchart TD
    Request["Selected request"] --> Check["Validate identity, offer and permissions"]
    Check --> Queue["Wait without charge"]
    Queue --> Admit["Recheck limits, route and price"]
    Admit --> Hold["Protect maximum exposure"]
    Hold --> Send["Record attempt and dispatch"]
    Send --> Known["Measured result"]
    Known --> Settle["Settle once and release remainder"]
    Send --> Unknown["Outcome unknown"]
    Unknown --> Lookup["Check status and reconcile"]
    Lookup --> Known
    Lookup --> Pending["Retain disputed exposure"]
    Lookup -->|Failure proven safe| Refusal
    Send -->|Other final failure| Final["Reconcile costs and close without replacement"]
    Lookup -->|Other final failure| Final
    Send --> Refusal["Proven non-execution or replacement-safe failure"]
    Refusal --> Release["Reconcile costs and release unused hold"]
    Release --> Policy{"Separate replacement authorized?"}
    Policy -->|Yes, new attempt only| Admit
    Policy -->|No| Done["Return recorded outcome"]
```

**Product Phase 2 · Build Phase 5 · 2026-12-19 · Design baseline**

A queue position costs nothing. A hold protects funds against other requests. A physical attempt can reach a provider even if the gateway receives no final frame. Keep those stages separate. Limit the operation's total attempts and wait under reviewed policy. Another attempt requires a provable safe result, a new eligibility check and remaining authority under the same logical operation.

## Streaming and asynchronous work

The local host owns the transcript and tool loop. Streaming bytes need no durable replay buffer on Portal. A reconnect asks for the prior result state. Long-running media jobs retain an authorized operation reference and settlement evidence. Deliver bytes to the host, then retain no server-side media archive. A provider can bill a cancelled job. Treat customer remedies separately.

[Operation semantics](../reference/inference.md), [financial rules](../reference/money-and-entitlements.md) and [reconciliation](../runbooks/reconciliation.md) define the required recovery behavior. The physical storage proposal remains [under review](../decisions/0004-durable-usage.md).
