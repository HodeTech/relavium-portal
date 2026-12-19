# Reference contracts

**Product Phase 2 · Build Phase 5 · 2026-12-19 · Design baseline**

These are pre-development semantic contracts. They describe what consumers must agree on. Wire paths, database schemas, dependencies and operating credentials have not been provisioned. Check the [decision queue](../decisions/README.md) before making proposals effective.

| Contract | Use it for |
| --- | --- |
| [Service operations](service-contracts.md) | Callers, authority, idempotency, results and version negotiation |
| [Access control](access-control.md) | Device states, owners, staff, organization roles and denials |
| [Technical publication](publication.md) | Revision ownership, approval, projection and withdrawal |
| [Inference](inference.md) | Queueing, operation and attempt states, price admission and uncertainty |
| [Money and entitlements](money-and-entitlements.md) | Units, funding, daily controls, team limits and credit |
| [Commerce](commerce.md) | Orders, plan changes, renewals, refunds and campaigns |
| [Data ownership](data-ownership.md) | Writers, scope, evidence, visibility and recovery |
| [Events and errors](events-and-errors.md) | Repeatability and caller recovery actions |
| [Operations](operations.md) | Monitoring, availability, capacity and recovery measurements |
| [StatusTide](statustide.md) | Public impact, independent checks, proposed asynchronous delivery and compatibility |
| [Integration evidence](integration-evidence.md) | Per-route and per-vendor permission and compatibility checks |

Business amounts and the approved formula live in [product decisions](../analysis/private/product-decisions.md). The [architecture index](../architecture/README.md) explains how these contracts fit together. Every future machine-readable contract should have one named owner, version, compatibility fixtures and a link here.

For P01 isolated consumers use the [pilot-1 profile](service-contracts.md#isolated-pilot-1), [machine-readable examples](pilot-1.json) and [private contracts package](../../packages/contracts/src/index.ts). No endpoint is provisioned.
