# Portal ADR-0006 — Use UptimeFinch for independent public status

**Accepted scope** Product choice and ownership · **Date** 2026-12-19

**Decision owner** Relavium product owner · **Recorded by** Portal planning

**Authority** [Owner's selection of option D](../analysis/private/product-decisions.md#public-service-status)

**Naming amendment · 2026-12-20.** The owner renamed the selected product and repository to UptimeFinch. This record uses the current name throughout. The original decision date, responsibilities, public address and approval scope are unchanged.

## Context

A person unable to sign in must still be able to check an interruption at `status.relavium.ai`. A healthy gateway can coexist with failed streams on one model family. The public explanation must distinguish these cases without revealing private deployments. HodeTech also wants to reuse the service across products.

## Decision

Use the separately developed [HodeTech/UptimeFinch](https://github.com/HodeTech/UptimeFinch) product. Portal supplies Relavium-specific evidence and owns the public meaning of its component labels. UptimeFinch supplies independent observation, the branded page, incident publication and subscriber delivery. Relavium's designated communications owner authorizes incident text. Keep product access and financial decisions independent of status delivery.

This resolves the external service candidate in the [domain plan](../analysis/private/product-decisions.md#deployment-and-architecture-context). It leaves [ADR-0005](0005-release-isolation.md) proposed. The [integration profile](../reference/uptimefinch.md) is a plan for review with UptimeFinch. It establishes no live endpoint, infrastructure purchase, accepted protocol or SLA.

## Alternatives considered

| Option from the supplied study | Operational and cost trade-off | Integration and privacy |
| --- | --- | --- |
| Managed public page, including the earlier OpenStatus recommendation | Faster initial setup. Subscriber, component, branding and monitoring constraints vary by plan. | Still needs a Relavium adapter, an independent failure path and review of data sent to suppliers. |
| Single self-hosted monitoring instance | Low starting host cost. Patching, backups and another independent observer remain our responsibility. | Direct control of data, with additional work for subscriptions, isolation and multi-site checks. |
| Shared UptimeFinch service | Higher initial engineering effort. HodeTech can reuse operations across products. | One reviewed interface for Relavium. Requires product separation, independently usable publishing and evidence that shared failures are contained. |

The owner chose reuse and control over the earlier managed-service recommendation. The [cost study](../pilot-launch-review.md#uptimefinch) separates previous estimates from the current allowance.

## Consequences

The teams can verify synthetic examples separately. [P10](../roadmap/handoffs.md#uptimefinch-in-parallel) must compare real candidate revisions and continuity evidence. An automation failure can leave stale status or delay notifications. Pause the affected export, mark lost coverage, use the rehearsed independent bulletin and restore a compatible mapping before replay. Never reverse a customer transaction or switch a route in response to a status report.

Reopen the integration design if the team cannot communicate during a shared outage, isolate products or operate within a reviewed budget. A replacement service requires an explicit owner decision.
