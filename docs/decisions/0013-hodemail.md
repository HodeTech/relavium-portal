# Portal ADR-0013 — Use HodeConnect for product email

**Historical record.** The original 2026-12-22 sections through Consequences retain the former HodeMail name and template model. The [2026-12-27 amendment](#hodeconnect-rest-v2-amendment) governs current HodeConnect REST v2 behavior. Portal renders direct content for the isolated flows.

**Accepted scope** Service choice and ownership · **Date** 2026-12-22

**Decision owner** HodeTech project owner · **Recorded by** Codex for Relavium Portal

**Authority** The [owner decision](../analysis/private/product-decisions.md#product-email) requires all HodeTech projects to use HodeMail for all email integrations. This record applies that direction to Portal and its handoffs. [ADR-0007](0007-isolated-development.md) and [ADR-0012](0012-isolated-accounts.md) still limit implementation to the private rehearsal.

## Context

Relavium needs account codes, device alerts, customer documents, lifecycle notices, support conversations and permission-based communications. These differ in sensitivity, expiry, urgency and recipient authority. Independent supplier integrations would duplicate sender custody, feedback handling and operational review. The [HodeMail pilot](https://github.com/HodeTech/HodeMail/tree/4e8769e141cc0029605d08d69b1ac1204ecb4c3f) has a limited local contract. A shared transport choice cannot establish coverage for every workflow.

## Decision

Use HodeMail as the sole email integration for Portal, including future inbound mail. Never connect Portal directly to a mail provider, SMTP relay, mailbox or inbound provider callback, including as a fallback. Use independently scoped server applications per product, purpose and environment. The [integration profile](../reference/hodeconnect.md) traces requirements, gaps, operational behavior and evidence to the producer. No application may reuse another product's credentials, recipient list or consent.

Portal owns business intent, eligible recipients, language, access, consent, deadlines and the authoritative support thread. HodeMail owns approved sender profiles, template rendering, queuing, supplier routing, suppression and delivery evidence. Only the originating service can authorize the action mentioned in a message. A failed or delayed message never grants access, alters a payment or justifies a second dispatch.

[UptimeFinch](0006-uptimefinch.md) retains independent observation, publication, subscriptions and communication decisions. Its email uses its own HodeMail scope. Mandatory seller or identity-provider communications outside Portal's control remain with that issuer. Reconcile mandatory notices before enabling overlapping mail. These exceptions grant no direct sender integration to Portal.

## Alternatives considered

| Option | Operation and cost | Privacy and compatibility |
| --- | --- | --- |
| Independent sender per project | Duplicates supplier work, incident handling and quota management | More credential holders and inconsistent suppression or template handling. Conflicts with the owner decision. |
| Shared HodeMail with isolated applications | Reuses delivery operations with per-application cost and capacity review. Adds a shared failure domain. | Enforces explicit scopes and template releases. Requires separate evidence per message family and environment. |
| Second direct sender during outages | Adds standby cost and a second retry authority | Risks double sends, stale codes and bypassed suppression. Excluded by the owner decision. |

## Consequences

The local account exercise continues to capture synthetic intents only. No new public API, supplier approval, allocation, credential, traffic or launch follows. HodeMail owns provider choices and provider cost. Track Portal's allocation once in [capacity review](../roadmap/p10-pilot-release.md#p10-02-measure-capacity-and-cost). Keep public status and independent non-email incident escalation available during mail outages.

Pause the affected producer on incompatibility, reconcile admitted IDs and preserve suppression, deadlines and pending evidence. Resume only with a qualified compatible HodeMail revision. If no such path exists, keep the affected feature unavailable and hold any release that requires it. Revisit this decision if the owner changes service responsibility. See [delivery checks](../roadmap/verification.md#hodeconnect-acceptance).

## HodeConnect REST v2 amendment

**2026-12-27 · Isolated pilot**

**Owner direction** HodeTech renamed HodeMail to HodeConnect and requested the [application standard](https://github.com/HodeTech/HodeConnect/blob/7937775cd39571388b7abdc15ee44fdae268b1ed/docs/integrations/README.md). This amends the service name, template responsibility and capture-only consequence above for the isolated individual pilot. The sole-provider decision and all approval boundaries stand.

Use REST v2 direct plain text for existing identity, device and billing notices. Portal owns versioned EN/TR copy, amount, recipient, purpose and deadlines. A managed template would add a publication dependency and a second release schedule. Reconsider it when separate editorial control is needed. HodeConnect still owns routing, suppression, sender grants and delivery evidence. No automatic substitution between content modes or senders.

Keep the existing local capture path for disabled families. Pin each new intent once in PostgreSQL. For codes, seal the request with the challenge. For existing durable device and commerce records, reserve a key with the event and freeze the authorized rendering before first dispatch. Retry only the same bytes. Resolve uncertainty by key and consume scoped, versioned events. Credentials, production addresses and external transports are outside this rehearsal. The first irreversible effect would be releasing a message to a provider. Invalidate stale proofs in Portal regardless of the cancellation outcome.

The cost is a new migration, a bounded worker per scope and restore reconciliation. A synchronous sender inside the request risks both duplicate sends and lock contention. Roll back by stopping new selections, retaining the v2 reader and resolving outstanding keys before an older writer can run. Never replay a v2 intent through capture. See the [consumer profile](../reference/hodeconnect.md) and [qualification](../roadmap/verification.md#hodeconnect-acceptance).

## M4f scope amendment

**2026-12-27 · Accepted for the isolated pilot** by Portal engineering under the owner's delegated [isolated implementation authority](../roadmap/entry-review.md#isolated-development) for P08 and M4f. This qualifies the REST v2 selection and recovery rules above against the [producer fleet decision](https://github.com/HodeTech/HodeConnect/blob/3d318314961e6823193362546b8082c391443c13/docs/decisions/0020-product-fleet.md). The sole service, direct rendering and real integration gate are unchanged.

Keep one application and one checkpoint per family and environment. Match the approved profile, address and class within a catalog. Changing array order or adding another profile cannot change a sender. Freeze any approved classification with the rendered request. Reject cross-family or cross-environment bindings before reading an event. A policy revision change requires a new approval even when the quota revision is unchanged.

A single application would reduce the number of keys and polling loops. It would also give readers and cancellers visibility across unrelated messages. A profile is a sending choice, not an access boundary. The existing family roles cannot checkpoint that stream safely. Reject consolidation until equal access and retention are approved, a single reader can route early and delayed events by durable scope and message identity, and independent recovery is demonstrated. Drain historical applications with their own credentials and cursors. Never re-key an uncertain submission to move it.

Treat provider acceptance and delivery as independent evidence. Neither a new status revision nor an operator acknowledging a review proves delivery. Preserve pending and completed business effects separately across restore. A failure in one reader must leave independent cancellations and other families available. On rollback pause new selection, keep the [current readers](../reference/hodeconnect.md#failure-and-recovery) for old work and reconcile before reopening. The isolated socket may reach only its local lab. A private network assignment remains offline until [real integration](../roadmap/entry-review.md#real-integration) is approved.

**2026-12-27 · Contract maintenance accepted for isolated tests by Portal engineering.** Keep the original fleet decision as historical evidence. The [delivery matrix](../roadmap/hodeconnect-delivery.md#m4f-delivery-matrix) identifies the currently selected product revision and both digests. Requalify a changed merge commit before adopting it. This changes no scope, supported channel or release authority.
