# P03 — Managed model publication

**Product Phase 2 · Build Phase 5 · Individual pilot · 2026-12-19**

[Roadmap](README.md) · [Status and evidence](tracking.md#p03) · [Verification](verification.md)

Follow the [ownership and synchronization design](../architecture/catalog-portal-sync.md) and [v1 compatibility findings](../catalog-audit-2026-12-19.md). The technical input is scoped to the official Relavium provider. The single approved release feeds all readers.

**Product decisions** [1–6](../analysis/private/product-decisions.md#16-product-customers-and-revenue), [35](../analysis/private/product-decisions.md#35-model-access-for-included-free-usage), [36](../analysis/private/product-decisions.md#36-confirmation-for-models-outside-the-free-list), [85](../analysis/private/product-decisions.md#85-first-managed-model-selection), [86](../analysis/private/product-decisions.md#86-model-recommendations-at-first-sign-in), [87](../analysis/private/product-decisions.md#87-recommendations-across-individual-plans), [88](../analysis/private/product-decisions.md#88-pilot-managed-model-catalog), [89](../analysis/private/product-decisions.md#89-adding-new-managed-models), [90](../analysis/private/product-decisions.md#90-managing-the-relavium-provider), [91](../analysis/private/product-decisions.md#91-updates-to-published-relavium-models), [92](../analysis/private/product-decisions.md#92-pilot-admin-portal-scope).

**For this phase** [Revision rules](../reference/publication.md) · [Release procedure](../runbooks/model-publication.md) · [Deployment evidence](../reference/integration-evidence.md)

**[Isolated development](entry-review.md#isolated-development).** Use synthetic deployment records, fixed rate examples and a private copy of the official feed. Exercise denial when rights are missing. Require P00-03 and P00-07 before qualifying real routes at P03-03. Keep publication, external readback and unqualified alternatives disabled.

## Work and acceptance

Follow [ADR-0014](../decisions/0014-isolated-catalog.md) for the private exercise. See the [isolated results, reader pins and remaining qualification](p03-evidence.md) before repeating any stage.

### P03-01 Ingest verified candidates

**Depends on** [P01-04](p01-foundation.md#p01-04-establish-tenant-and-financial-boundaries), [R5-02](../../../Relavium/docs/roadmap/phases/phase-5-managed-inference.md#r5-02-define-the-official-provider-reader).

Implement the import boundary against versioned client and publisher fixtures. Verify source and revision, scope to Relavium, store the original technical evidence read-only, classify additions and detect missed notifications by periodic checks. Track last successful comparison.

**Acceptance.** Repeated input creates one pending change. Broken, obsolete or unrelated input changes no offer. A missed delivery is recovered without a manual second entry.

### P03-02 Separate editing from approval

**Depends on** [P03-01](p03-model-publication.md#p03-01-ingest-verified-candidates), [P02-05](p02-accounts.md#p02-05-separate-staff-privileges), [C5-06](../../../relavium-catalog/docs/roadmap/phase-5-managed-inference.md#c5-06-deliver-candidates-to-portal).

Show a technical diff in admin. Automate only a narrowly defined display correction. Require explicit authorized review for new identities, routes, context, output, tools, reasoning, caching or behavior. Record effective dates, decisions and suspensions.

**Acceptance.** Use C5-06 candidates to prove that only a display correction qualifies for automatic approval. Reject a stale approval of revision 12 after 13 arrives. A mixed spelling and capability change needs review as a whole. A proposed 128K to 256K change retains the last valid limit pending review. Verify an immediate restriction decision for a stricter valid ceiling or withdrawal even during review. Use fixtures for downstream enforcement until P03-06.

### P03-03 Qualify deployments across families

**Depends on** [P03-02](p03-model-publication.md#p03-02-separate-editing-from-approval), [P04-01](p04-usage-ledger.md#p04-01-version-the-price-basis).

Open a qualification entry for GPT, Claude, Gemini, DeepSeek, Kimi, GLM, Qwen, Grok, MiniMax, Muse, Nemotron, SubQ and future popular families. Check each deployment separately for commercial scope, locality, disclosure, provider quotas, feature and pricing evidence and verified usage accounting.

**Acceptance.** Each entry has a disposition, reason, evidence date and review owner. Distinguish host from developer. A listing or a cheaper alternate host grants no Managed access. Record exclusions and planned retests without limiting the catalog to the sample benchmark. Test data restrictions at listing, recommendation, routing and fallback, including the ADR-0015 exclusions.

### P03-04 Publish one immutable inventory

**Depends on** [P03-03](p03-model-publication.md#p03-03-qualify-deployments-across-families).

Stage approved definitions with versioned private bindings, entitlements and rates. Build and test atomic promotion with fixtures. Stage real revisions here. Final promotion requires P03-05 validation, including the active policy revision. Derive anonymous and authenticated views from that release, then expose the active revision to the gateway. Enforce independent withdrawals and retain previous terms for settlement.

**Acceptance.** A failed build leaves a complete safe release. Public responses contain no account data, costs, upstream secrets or unpublished offers. Restoring a prior configuration produces a new release with withdrawals intact.

### P03-05 Apply eligibility and recommendations

**Depends on** [P03-04](p03-model-publication.md#p03-04-publish-one-immutable-inventory), [P02-01](p02-accounts.md#p02-01-create-and-recover-an-account).

Include every cleared offer in the common paid inventory. Manage a separate economical Free list across providers. Support three distinct eligible picks for speed, everyday work and complex tasks for each of two audiences. Use one shared paid set. Label off-list Free selections and allow skipping. Recheck source, policy, pricing, audience and withdrawals at the instant of promotion. Only promote the reviewed combination.

**Acceptance.** Test the [sample recommendations](../pilot-launch-review.md#ilk-girişte-gösterilecek-iki-grup) as candidates. Invalid, withdrawn or duplicate picks block an incomplete configuration from being promoted. Revocation always takes priority. Browsing or skipping consumes nothing.

### P03-06 Compare public and account results

**Depends on** [P03-05](p03-model-publication.md#p03-05-apply-eligibility-and-recommendations), [C5-08](../../../relavium-catalog/docs/roadmap/phase-5-managed-inference.md#c5-08-handle-stale-views-and-corrections), [R5-07](../../../Relavium/docs/roadmap/phases/phase-5-managed-inference.md#r5-07-read-the-account-catalog), [P05-03](p05-inference-gateway.md#p05-03-stream-and-finish-requests).

Compare release IDs, offer IDs, capabilities, limits, card count, detail, search, account labels and admission. Report mismatches, stale age, missing notifications, review queue and rollback status in admin. Refresh on sign-in, plan change, publication and stale response. Recheck periodically and show the age of offline data. A failed update must not postpone a withdrawal.

**Acceptance.** Verify propagation of the approved display correction and enforcement of a tighter limit while another review is pending. Withdraw an offer mid-stream. New calls fail immediately while the admitted call settles under its recorded revision. No older cached client can restore it. Publish a corrected revision and compare the four views again.

**UptimeFinch check.** For [public health](../reference/uptimefinch.md), distinguish a reachable catalog from a stale release. Test an obsolete family mapping after withdrawal without revealing the private deployment.

## Phase exit

The same approved inventory is visible in the public Catalog, Portal, CLI and gateway. A stale or unauthorized offer cannot create a charge.
