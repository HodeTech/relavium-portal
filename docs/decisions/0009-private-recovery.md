# Portal ADR-0009 — Isolated storage and recovery

**2026-12-19 · Accepted for P01 local rehearsal only** · Codex, delegated Portal technical decision. [Scope](0007-isolated-development.md) and [qualified stack](0008-isolated-toolchain.md). Inputs from [P01-02 and P01-03](../roadmap/p01-evidence.md#applications-and-offline-examples) at `f53de87`.

## Context

Independent releases need stable ownership, auditable corrections and safe redelivery. Testing only mocked storage misses database privileges, concurrent conflicts, pooled identity and restart behavior. A two-site reservation or production policy would exceed this rehearsal.

## Decision

Use one disposable PostgreSQL writer, a tenant plus billing-owner scope, explicit service roles and transactionally committed delivery intent. A private login maps to exactly one authorized scope and purpose. Check current authorization again inside every transaction. Keep application roles outside table ownership. Isolate automatic effects from privileged corrections. Reject application-supplied tenant settings as an authority mechanism. Keep event IDs distinct from economic intent and account projections reconstructible from immutable records. The local USD scale exercises precision only.

Use a cleanly stopped writer copy for the restore test. Fence the old writer before recovery and retain the expanded schema for a reader rollback. A hot file copy could silently mix log and table revisions. A second writer would require fencing and replication evidence. Keep the [deployment proposals](0005-release-isolation.md) and [financial proposal](0004-durable-usage.md) open beyond this test.

## Consequences

A separate login per synthetic scope avoids session residue. This small fixture does not select a scalable identity infrastructure. Real processing needs audited provisioning, retention decisions, pooled identity qualification, independent encrypted recovery and integrated reconciliation. No connection string, delegated credential or commercial grant is delivered. Revert the reader, stop affected writes or discard the named disposable cluster on disagreement. Never reverse a posted effect by deleting history. Reopen on custody, contract, restore or writer changes.
