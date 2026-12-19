# Identity and billing context

```mermaid
sequenceDiagram
    participant Host
    participant API
    participant Browser
    participant Gateway
    Host->>API: Request device approval
    API-->>Host: Expiring challenge
    Browser->>API: Sign in and review device
    Browser->>API: Approve this challenge
    Host->>API: Check approval
    API-->>Host: Scoped session
    Host->>Gateway: Request selected offer in explicit context
    Gateway->>API: Check session, membership and permissions
    API-->>Gateway: Current scope or refusal
```

**Product Phase 2 · Build Phase 5 · 2026-12-19 · Design baseline**

The host keeps the session in its protected credential store. Browser approval proves a device connection. Sending a prompt requires the user's selected model and a valid billing context. Account recovery and device approval use different proofs.

## Scope propagation

Identify the principal, selected tenant, resource owner and authorized action. Derive billing responsibility from current membership. An organization can withdraw access after a quote or while a call waits. Check again at dispatch. Preserve the original owner for settlement and history. A revoked membership never redirects a charge to personal funds.

Staff access requires an independent action grant. A support assignment permits work on that conversation within the allowed scope. It cannot convey account ownership or transaction privileges. Background work carries the minimum scope of its triggering operation and checks current authority for new effects.

See [authority matrix](../reference/access-control.md), [spending decision](../decisions/0003-spend-authority.md) and [data handling](../standards/security-and-privacy.md).
