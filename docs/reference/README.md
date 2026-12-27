# Reference contracts

**Product Phase 2 · Build Phase 5 · 2026-12-19 · Design baseline**

The contracts describe required behavior. The isolated [service examples](service-contracts.md#isolated-pilot-1), [migrations](../../packages/database/migrations) and [operational checks](operations.md#isolated-observation-profile) cover a subset. See [P01 evidence](../roadmap/p01-evidence.md) for scope and the [decision queue](../decisions/README.md) for open choices. No integration credentials are provisioned.

| Contract | Use it for |
| --- | --- |
| [Service operations](service-contracts.md) | Callers, authority, idempotency, results and version negotiation |
| [Access control](access-control.md) | Device states, owners, staff, organization roles and denials |
| [Technical publication](publication.md) | Revision ownership, approval, projection and withdrawal |
| [Inference](inference.md) | Queueing, attempt states, price admission, uncertainty and the [private gateway profile](inference.md#private-gateway-profile) |
| [Private usage journal](usage-ledger.md) | Scoped writer, `usage-1` limits, historical receipts, recovery and operator alerts |
| [Money and entitlements](money-and-entitlements.md) | Units, funding, daily controls, team limits and credit |
| [Commerce](commerce.md) | Orders, plan changes, renewals, refunds and campaigns |
| [Dodo Payments](dodo-payments.md) | Private checkout protocol, original merchant, product mapping, delivery and [qualification](../runbooks/merchant-qualification.md) |
| [Data ownership](data-ownership.md) | Writers, scope, evidence, visibility and recovery |
| [Events and errors](events-and-errors.md) | Repeatability and caller recovery actions |
| [Operations](operations.md) | Monitoring, availability, capacity and recovery measurements |
| [UptimeFinch](uptimefinch.md) | Public impact, independent checks, proposed asynchronous delivery and compatibility |
| [HodeConnect](hodeconnect.md) | REST v2 direct content, [delivery form](../roadmap/hodeconnect-delivery.md), inbound support, delivery status, retries and suppression |
| [Integration evidence](integration-evidence.md) | Per-route and per-vendor permission and compatibility checks |

Business amounts and the approved formula live in [product decisions](../analysis/private/product-decisions.md). The [architecture index](../architecture/README.md) explains how these contracts fit together. Every future machine-readable contract should have one named owner, version, compatibility fixtures and a link here.

For P01 isolated consumers use the [version rules](service-contracts.md#isolated-pilot-1), [original examples](pilot-1.json), [pilot-2 supplement](pilot-2.json) and [private contracts package](../../packages/contracts/src/index.ts). Negotiate each message kind independently. The rollback reader accepts the original unopened account sample. A paused window or an attempt-aware status query requires `pilot-2`. No endpoint is provisioned.
