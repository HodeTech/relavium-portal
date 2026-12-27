# Restore and failover rehearsal

**Product Phase 2 · Build Phase 5 · 2026-12-21 · Design baseline**

Perform rehearsals on isolated destinations with synthetic or explicitly authorized protected data. Disable live delivery and merchant effects. Production recovery requires a designated operator and incident authority.

## Disposable storage check

Run [`pnpm test:storage`](development-environment.md#reproduce-locally) in isolation. The [launcher](../../tools/isolated.mjs) requires a clean writer exit before [cold recovery](../../tools/restore.mjs). A [forced immediate shutdown](https://www.postgresql.org/docs/16/server-shutdown.html) disqualifies the copy even if the process exits successfully and removes its PID file. An existing writer marker, unexpected owner, loose directory permissions or existing output path stops recovery. Verify the private archive (0600), rejection of a wrong key, damaged or truncated bytes, and a new restore directory (0700) without writer state before restart. The key and archive are disposable. This local check provides no evidence of production fencing or off-site recovery.

The [storage suite](../../tests/storage.ts) checks transactional rollback and lock timeout, authority revocation during writes, scoped audit access, pending delivery and the prior reader. Compare receipts, invoices, outbox contracts, active bindings, [binding history and correction evidence](../reference/data-ownership.md#isolated-storage-profile) before and after restart. Repeat the constraint and append-only checks on the restored writer. After restart a third synthetic owner receives 100 micro-USD. For each of 100 single-unit debits the suite submits eight identical corrections in parallel. A lock barrier verifies all eight sessions overlap in the first batch. Require 100 distinct correction IDs, 100 micro-USD restored and 199 refusals with SQLSTATE `P0001` and reason `conflict`. These comprise 100 second corrections with a different key for an already corrected debit and 99 attempts to reuse the preceding debit’s key on another debit. Neither case matches the stored correction. A missing or ineligible original still returns `P0002`.

The effect role owns the definer functions. Grant it to no login or group. The [membership checks](https://www.postgresql.org/docs/16/role-membership.html) matter even when RLS blocks direct writes. A login able to assume the owner role can change function definitions. Stop recovery on unexpected membership and review DDL against the approved migrations. Keep audit access limited to the scoped correction columns. Compare the signed original debit with the credit. Use the separate account login to cross-check the posting link.

## Private usage recovery

For the [policy transition](../reference/usage-ledger.md#policy-transition) fence all writers, including reads that can open or adopt a term. Confirm untagged receipts still replay and the first tagged entry advances the sequence. Compare pending fractional clocks before and after resolution. Keep pre-transition readers stopped after the first tagged entry. Compare access history, intervention decisions, function permissions and active triggers. Rebuild the mirror from the verified writer under lock. Check that expired unsent reservations were cancelled and pending dispatches were retained. Follow the [local cleanup procedure](development-environment.md#isolation-check) after the rehearsal.

Run [the ledger suite](development-environment.md#reproduce-locally) on an unchanged checkout. A stopped writer is copied with an unresolved send and a separate account under review. The [custodian](../../tools/fence.mjs) compares owners and the full private snapshot, including journal entries, cost attribution and intervention decisions. It then invalidates sessions and device access. Stop on mismatched bytes, unexpected owner or missing history. Retain the failed scratch directory privately until the writer has exited cleanly and the failure has been examined.

[Reconcile each attempt](../reference/usage-ledger.md#held-and-uncertain-work) from its original scope. Confirm a late receipt can close prior exposure without allowing a new dispatch from an old device. The recovered Redis mirror starts empty. Require a deliberate scoped rebuild and verify a live incident still blocks new work. Check the previous alert month against the original dispatch, including settlements received later. Repeat on a fresh disposable writer after any failure. Never use these local repair fixtures on a connected target.

## Private checkout recovery

Keep the original backup and freeze writers, payment timers and all outbox workers. Compare the source and destination under the same revision before expansion. The [access fence](../../packages/database/restore-access.sql) can retire sessions on a 016–018 backup without a mail schema. A partial mail schema, missing family or custodian restricted by row policies blocks recovery. Only the isolated custodian can fence the entire writer. Require proof that no old worker can still send.

1. On a new disposable destination apply missing migrations in order. 017 adds renewal uniqueness, transfer protection and scoped timer leases. 018 adds staff receipts, returns and order observation times. 019 installs all three mail families and the challenge hooks. Use the matched application only after 019, even with delivery disabled. For an older rehearsal using an earlier draft of those migrations, recreate the isolated writer from the pre-expansion backup. Never mark an older draft compatible by number alone.
2. Recheck the [subscription snapshot](../reference/data-ownership.md#subscription-recovery). Fence access after expansion, verify code invalidation and disconnects, and compare assignments again. Restore unresolved orders, renewals, disputed captures, submitted refunds and original payment identities. Obtain independent status before any new collection. Do not retry an unknown payment.
3. Keep all mail writers disabled. Restore clears stale leases only on a quiescent copy, erases identity envelopes and resets feed generations, retry clocks and views. Scan all attempted keys and accepted messages, join earlier complaints, process stops and overlap retained events. Resolve gaps and missing evidence under operator review before authorizing a new stream. Keep the compatible 019 reader while any routed event exists. Do not send a capture copy.

With migrations 014 through 019 applied, follow the [checkout comparison](../reference/data-ownership.md#private-checkout-recovery). Check recipient preferences, pending orders, disputes and merchant links against the source snapshot. Invalidate restored sessions. Reconcile each open payment with the [original merchant](merchant-qualification.md#incident-handling-and-switching-mor) before resuming collection. Keep independent evidence of cold restore separate from service restarts on the same database.

## Account restore

Run `pnpm build` and `pnpm test:accounts` from the same checkout. The launcher retains the stopped source, encrypted archive and recovered directory on a restore or validation failure. Keep that directory private. Do not start either application, publish the copy or reuse its sessions. Check shutdown, directory identity and the last successful comparison. Investigate the mismatch before removing the disposable evidence under the [local cleanup procedure](development-environment.md#reproduce-locally).

1. Before any application connections, the [custodian](../../tools/fence.mjs) verifies PostgreSQL's data directory against the independent restore destination. Compare the [private digests](../../tests/fixtures/owners.ts) including member state, retained links, history, claims, challenges, device state, allowances, notices, policy and assignments. Only the custodian may inspect transient state at this point.
2. Apply the [access fence](../../packages/database/restore-access.sql) under exclusive locks. Expire all browser and staff sessions, verification rows and device challenges. Session deletion must retire each connection and queue one disconnect. Leave the cooldown timestamps and durable ownership records intact. Stop on lock timeout, any remaining proof or digest mismatch. Do not allow concurrent application writers during recovery.
3. Verify idempotence, delivery order and fresh sign-in. The [built API check](../../tools/account-service.mjs) repeats invalidation on this isolated writer with fresh in-memory proofs and unchanged signing keys. Reject both cookies, the email code, device credential, pending request and unconsumed approval. No code or credential crosses the cold restart in a test report or fixture file.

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
