# Data integrity and migrations

**Product Phase 2 · Build Phase 5 · 2026-12-19 · Design baseline**

## Before changing a record

Identify the writer, reader scopes, baseline population, uniqueness boundary, lifecycle, retention and durable authority in [data ownership](../reference/data-ownership.md). Document whether a change affects current permissions or historical evidence. Derive every tenant filter and relationship from a validated owner. A scoped cache key or row-level control supplements application authorization.

For financial records preserve the original economic intent and exact basis. Apply each effect once even when two processors or workers observe the same business outcome. A correction is a linked movement. A stored balance projection must be reproducible from authoritative postings, allocations and pending exposure. Never rebuild spendability from a stale cache alone.

## Migration sequence

| Stage | Required evidence |
| --- | --- |
| Expand | Old and new readers accept the expanded form. Bound lock duration and establish stop conditions using representative data. |
| Backfill | Process bounded, restartable units. Record progress by safe scope. Running a unit twice produces one result. |
| Compare | Reconcile counts, financial totals, outstanding reservations and tenant separation. Examine rejected rows explicitly. |
| Switch | Enable the new writer under version control. Observe errors and retain a compatible recovery path. |
| Retire | Confirm no supported release, pending event, restore path or active job requires the previous form. Review irreversible deletion separately. |

Exercise two tenants with identical external references, a pooled connection changing scope, concurrent updates at the balance limit, late delivery, interrupted migration and restore. If the database writer is uncertain, pause affected mutations. Use [recovery](../runbooks/recovery.md) before resuming.
