# Portal ADR-0015 — Rehearse spending against a single personal journal

**2026-12-22 · Accepted for isolated P04 only** · Codex, delegated Portal technical decision under [ADR-0007](0007-isolated-development.md). [P04](../roadmap/p04-usage-ledger.md) consumes the [private account](0012-isolated-accounts.md), [recovery](0009-private-recovery.md) and [synthetic price](../roadmap/p03-evidence.md#intake-and-authority) inputs.

**2026-12-23 amendment.** [ADR-0016](0016-individual-pilot-policy.md#isolated-implementation-scope) updates the clock, rate conversion, funding order, cadence and safety comparisons for tagged entries. Retain this record for original replay. Follow the [writer transition](../reference/usage-ledger.md#policy-transition) for compatibility and recovery.

**2026-12-23 amendment for P05.** [ADR-0017](0017-isolated-gateway.md) changes replacement authority for paired gateway attempts. Earlier entries retain the same-route rule.

## Context

A plan ceiling measures provider cost. Purchased or granted USD measures customer spending. A reported price, an old reservation or a cached permission could let an interrupted call spend the wrong balance. The [durability proposal](0004-durable-usage.md) still needs operational evidence. The shared [metering decision](../../../Relavium/docs/decisions/0014-managed-metering-quota-and-billing.md) requires Redis coordination.

## Decision

Use one append-only PostgreSQL journal per personal scope. Serialize commands on the member, replay in sequence and verify each recorded decision before making another. Pin the term, policy revision, deployment, tariff, maximum units, sources and actual send evidence. Admission and submission are separate. Re-evaluate before send and refuse a change of payer. Only a new committed submission can authorize a simulated send. An uncertain send protects its candidate clock and funds until reconciled. Time alone cannot release a possible submission.

Mirror held exposure in a private Redis key per scope. Compare the complete expected projection under the same writer lock before authorizing new work. Stop on absence or disagreement until a deliberate rebuild from verified records. Cache loss must still permit status, revocation and reconciliation. A PostgreSQL rollback after a cache write may require repair. Never use a cache hit to establish a balance. A disposable memory-only Redis 7.2.17 server and CLI (BSD terms in the pinned source, local test tools only) use a private Unix socket, with persistence and TCP disabled. Exercise the same interface with an in-process substitute in ordinary CI. Portal owns the pin for this rehearsal only. Requalify support, licensing, client, persistence, replication, timeout and failover before any deployment.

Use [the approved basis and order](../reference/money-and-entitlements.md). Count integer micro-USD of provider cost and tenths of a micro-USD of customer funds so the 12/5 conversion loses no fraction. Use an explicitly identified synthetic UTC calendar with the supplied Free anchor, clamped monthly anniversaries and original day restored in longer months. Preserve independent seven-day and F17 clocks. Simulate paused paid time separately from Free activity. Block unresolved included shortfalls and exact source ties. Do not adopt the P03 illustrative deduction multiplier. Require P00-06 before relying on any financial examples.

Keep the [spending controls](0003-spend-authority.md) independent. The private customer projection omits procurement amounts. Payment controls remain examples. A Free portfolio alert has no admission effect. Exercise daily containment only through an explicit fixture with corroborating evidence and staff review. [R5-00](../roadmap/p00-reconciliation.md) still owns the safety policy.

## Consequences

Redis-only accounting would lose pending exposure on restart. Independent counter updates could overspend across devices. A local map alone cannot exercise database serialization or process loss. Replaying a personal journal trades throughput for reproducibility. Measure and qualify bounded projections before production. Store opaque references and units only. No model content, payment credentials or external actions.

Expand the disposable writer before enabling the new readers and writers. Preserve old messages and refuse unsupported versions. Compare the pre-copy journal digest before recovery. On mismatch stop writes and retain evidence. **Amendment · 2026-12-23.** Restore previous readers only if no incompatible entry was committed. After the first tagged write [roll forward](../reference/usage-ledger.md#policy-transition) with a compatible reader. Reconcile all pending operations before resuming. Reopen this decision on changes to identity, precision, journal format, calendar, route authority or recovery topology.
