# Restore and failover rehearsal

**Product Phase 2 · Build Phase 5 · 2026-12-19 · Design baseline**

Perform rehearsals on isolated destinations with synthetic or explicitly authorized protected data. Disable live delivery and merchant effects. Production recovery requires a designated operator and incident authority.

## Baseline

Record the latest verified backup, log coverage, key custodian, last committed financial checkpoint, active writer, event cursors and deployment revisions. Confirm that recovery does not rely entirely on the lost site. Include attached storage and the independent encrypted copy in the test.

## Rehearse

1. Remove one application or gateway instance. Observe traffic removal, existing stream handling, queue delay and status lookup. Record the service restoration interval.
2. Simulate writer or site loss. Isolate the previous writer. Until single-writer authority is established, pause financial changes. Restore the approved baseline and replay logs to a recorded point in isolation.
3. Rebuild short-lived counters from authoritative postings, live windows, unexpired grants, pending orders, revocations and open reservations. Never assume missing cache entries mean unlimited capacity.
4. Compare [financial evidence](reconciliation.md) with external outcomes after the restore point. Replay authorized pending effects without duplicate charging, notifications or grant issuance. Reapply current suspensions and withdrawals before new dispatch.
5. Verify account and tenant isolation, historical entitlements, stale clients, device revocation, [UptimeFinch continuity](incident-response.md#public-status-during-an-incident), monitoring and last compatible application versions. Reopen incrementally under recorded authority.

## Evidence and refusal

Test the [proposed recovery objectives](../roadmap/p10-pilot-release.md#p10-03-prove-recovery-and-operating-readiness) and monthly isolated restore cadence. Record actual elapsed time, lost interval, discrepancies, recovery cost and reviewer. An unverified writer, missing keys, unresolved financial exposure or revived permissions prevents resumption of the affected path. No target here is an uptime guarantee.
