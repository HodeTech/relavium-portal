# Publish or withdraw an offer

**Product Phase 2 · Build Phase 5 · 2026-12-19 · Design baseline**

Scope this procedure to a permitted environment. For pre-development review use isolated examples. Publication requires the actual publisher and release owners.

1. Record current technical revision, approved release, active policy, compatible reader and observed public and account versions. Inspect the [integration evidence](../reference/integration-evidence.md) for the exact deployment.
2. Compare the candidate to the last approved version using [classification rules](../reference/publication.md). If delivery was missed, read the verified source. Do not import public browser results. Ignore unrelated providers.
3. Resolve the technical diff in Catalog. Collect commercial approval in Portal. Confirm current reviewer authority and revision at promotion. Send a mixed change for full review. A newer revision invalidates the old approval attempt.
4. Stage and compare public metadata, account labels, available recommendations and gateway admission for the intended audience. Verify a legacy client can still read its existing distribution.
5. Under release authority promote the complete reviewed revision. Recheck card count, search, detail, CLI choices, customer eligibility and gateway decisions. Record the joint release identifiers.

## Stop or withdraw

Stop promotion on missing permission, material drift, partial build or reader mismatch. A verified withdrawal blocks new work even if notification delivery fails. Remove unsafe recommendations. Preserve the effective terms of admitted work. Reissue a known compatible configuration as a newer release with all withdrawals applied. Recheck the four views and compare [handoff evidence](../roadmap/handoffs.md) before re-enabling.

For drill F06 send the same revision twice, interrupt delivery, submit a stale review and withdraw a model during a stream. Expect one pending item, no stale approval, no new dispatch and one final settlement.

## Rehearse locally

Follow the [isolation procedure](development-environment.md#reproduce-locally). Run `pnpm run ci` from Portal and compare the [pinned reader outputs](../roadmap/p03-evidence.md#releases-and-readback). The tests keep the private entries in memory. There is no live endpoint to visit.

1. Load the technical feed and separately supply the synthetic policy. Verify the recorded source, time, missed notifications, eligibility and decision under the dedicated catalog scope. Recheck if either permissions or the policy changes.
2. Compare each deployment, Free list and the two suggestion sets. Stage the intended selection and inspect current and proposed IDs. Require a fresh successful staged comparison. On mismatch identify the reader and repair it. Rebuild the stage after a version or evidence change.
3. Under the same authorization check, activate the complete private revision. Verify the [eight-snapshot matrix](../../tests/releases.ts), the [PostgreSQL transaction and stream](../../tests/catalog.ts) and the [browser journeys](../../tools/accounts.mjs). Check age, English and Turkish controls, search, details, skip and refusal of stale inventory.
4. To recover prior choices, stage them under the latest definitions, rights and restrictions. Confirm a higher release ID. Never rewind database history. For active disagreement, hold new admissions, compare again and verify the deferred display correction if still applicable. No private comparison authorizes a live release.

### Initialize a fresh rehearsal

After migrations 001–009 on a disposable writer, the custodian creates a dedicated owner with reference `catalog`, a labeled workforce resource for that scope and the singleton `catalog_scope` entry in one transaction. Use the [tested provisioning statement](../../tests/catalog.ts) before granting roles. Check the provisioner, time, resource label and absence of members. Never reuse a customer resource. Load the pinned source before configuring policy. The [browser harness](../../tools/accounts.mjs) supplies the private observations and invalidations. After restoring, compare the history digest first, poll the pinned revision and repeat the active comparison. A missing, expired or failed result requires a new comparison. If the stage is still present and unchanged, repeat the comparison. Restage after any change that clears the stage, including a new version or evidence, even if the choices are identical. Discard an obsolete stage before preparing a different combination.

An optional inventory read times out after 500 ms. A reader must stop and settle on cancellation. Three unresolved reads exhaust that reader’s capacity so further requests can still load the account without piling up work. A late completion frees a slot on the original reader only and its result cannot replace a newer response. If the reader ignores cancellation, replace the faulty reader and check inventory again. Do not keep recreating readers to evade the limit.
