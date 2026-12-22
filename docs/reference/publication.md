# Offer revision and route contract

**Product Phase 2 · Build Phase 5 · 2026-12-19 · Design baseline**

[Catalog](../../../relavium-catalog/docs/roadmap/phase-5-managed-inference.md) owns technical publication. [Relavium](../../../Relavium/docs/roadmap/phases/phase-5-managed-inference.md) owns the trusted reader. Portal owns approval, private policy and the active release. The official identifier and delivery protocol still require P01-03 and cross-reader review.

| Identity | Authority and lifetime |
| --- | --- |
| Source revision | Verified immutable technical input limited to the official profile. Reject inconsistent content under the same identity. |
| Offer | Stable Relavium selection. Preserve identity across spelling changes. A new identity requires review. |
| Private deployment | Host, account class, region, supported operations, source evidence, pricing basis and restrictions. No private binding in public output. |
| Approval | Authorized reviewer, exact technical revision and diff, policy revision, evidence references and effective time. |
| Release | Approved offer set plus bound commercial revision. Switch atomically after validation. An old version cannot cancel a withdrawal. |
| Admission | Actual operation and attempt, observed release, effective rate, allowed data context and deployment reference. Preserve for settlement. |

## Classification and promotion

- Recover missed notifications by periodic readback. Repeated revision and content produce one review. Hold malformed input. An unrelated provider edit changes no Relavium state.
- Permit automatic display corrections only against unchanged approved behavior. Any mixed change, altered identity, routing, limit, tool, reasoning or cache behavior requires review. A description cannot claim an unapproved capability.
- Immediately before promotion compare the reviewed source and policy with current revisions. A stale approval cannot authorize the old or new proposal. Refresh the diff. Validate published eligibility and both recommendation sets. A revocation applies independently even if it leaves fewer valid suggestions.
- Apply verified stricter restrictions immediately. Deny a route unless the service tier has evidence for the permitted use, no-training terms and DPA. Apply [Product ADR-0015](../../../Relavium/docs/decisions/0015-managed-mode-data-handling-and-compliance.md) to EU and regulated data including DeepSeek. An unknown data classification cannot authorize a restricted deployment. Repeat these checks for alternatives.
- Apply a corrected prior configuration as a new release with current restrictions. Reconcile the four readers by release, counts, identities and technical properties. Track age, comparison time and missed updates.

## Projection checks

The anonymous projection contains approved public metadata only. Account views derive from the same release with scoped access and recommendation labels. A listed offer can be unavailable to a particular account. Explain unavailability without exposing private provider terms. No device session goes to Catalog.

Gateways revalidate before each new dispatch. If freshness or permission cannot be confirmed, hold affected work. A stale cached screen cannot restore access. An admitted operation retains its historical settlement basis. See [F02 and F06](../roadmap/review-actions.md).

## Private intake and review

[ADR-0014](../decisions/0014-isolated-catalog.md) applies only to the compatible [offline rows](../roadmap/p03-evidence.md). In the local harness call `ingest` with the staff writer and a notification, or pass the selected bytes from the worker's minute check. The same pin, strict schema and revision order apply. Do no external I/O while holding the policy lock. A failed or stale comparison cannot refresh the timestamp. Only a successful readback of the same revision can refresh it. Replayed notifications never extend freshness or create another source or review. Count missing intervening revisions and the revision recovered by a poll. Withhold responses from a reader that cannot interpret the current contract.

[Migration 007](../../packages/database/migrations/007-catalog.sql) expands the private writer after 006. No backfill. Only the custodian provisions a distinct catalog resource with no member. The private staff service serializes intake, review, role changes and suspension on the policy row. Preserve the original bytes and decision history, including reason, actor, effective time, expectation and result. The current comparison is disposable telemetry. Verify it and all journals before reopening a restored writer. Keep this history on reader rollback. Deploy the matching private server and browser together or withhold the desk.

Require an active owner or explicit catalog review permission on that resource. Customer assignments cannot qualify. A receipt replays a prior result only. Apply a decision to its exact actor, resource, policy, catalog version and source. Review against the last approved technical candidate. Only a case adjustment to a display name with identical other fields can be automatic. Preserve explicit suspensions and cumulative withdrawals. Carry tighter limits through unapproved increases. A review decision cannot itself open a new route.

## Private publication

The isolated custodian supplies a monotonic [deployment policy](../../apps/api/src/publication/qualification.ts). Keep even the test bindings out of both the technical feed and the browser projection. Each entry identifies a model definition, deployment, host, account, region, evidence, dates, owner and versions of the rates. The exercise uses an EU baseline. Require every check, an unambiguous primary and one current regional rate. No automatic fallback. Refuse unknown data classes. Show unqualified families for retest.

With a current technical decision, require both desk access and separate publish authority. Stage the complete eligible paid list and Free membership with two sets of three choices. Rebuild under the policy lock at activation. Match the reviewed combination byte for byte. Any error rolls back the write. Only a case change with the identical active commercial basis may issue an automatic correction. Restore prior choices through a new stage and current qualification. Independent suspension, withdrawal, evidence expiry and lower limits constrain the active release before any correction. A release identifies a promotion. A separate high-water version also detects intervening restrictions. Supply both on new work.

Use a five-minute freshness window in the private exercise only. The [account view](../../apps/api/src/publication/release.ts) derives its labels from trusted membership. P02 provisions Free only. Check the five paid plans separately in the isolated profile. [Migration 008](../../packages/database/migrations/008-readback.sql) adds an append-only comparison journal. It stores only a version, UTC time and mismatch categories. A missing observation is never a match. Keep the service endpoints and readback callbacks in process only.

[Migration 009](../../packages/database/migrations/009-preflight.sql) separates proposed-release comparison from active readback. Check the proposed release, both audiences and the private admission probe outside the transaction. The writer reconstructs the exact candidate under lock, records only the version, effective boundary, time and mismatch classes, then checks a matching fresh result at promotion. A pre-publication read has no active inventory to compare. A recorded active discrepancy holds new calls and prevents promotion until a valid comparison. A deferred display correction may proceed after repair if its reviewed commercial basis is still identical. Expiring a route invalidates its card by the advertised validity boundary. A withdrawn deployment that later returns in policy still needs review and promotion.

Apply the migrations in order to a fresh disposable writer. Keep the private clients and writer together. Withhold the private feature on rollback to an earlier reader. Check both journals and the memberless owner alongside the original restore digest. Only the in-process fixture can supply observations. The public UptimeFinch example exposes reachability and freshness as separate booleans.
