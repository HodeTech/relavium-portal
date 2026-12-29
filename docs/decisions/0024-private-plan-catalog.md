# Portal ADR-0024 — Bind private checkout to approved plan terms

**2026-12-29 · Accepted for the isolated individual pilot · Portal engineering under delegated implementation authority**

## Context

[ADR-0021](0021-isolated-operations.md) specifies owner approval, a UTC boundary, paid rights and fresh renewal consent. Its controlled exercise and the private checkout used separate price sources. An editable annual price makes a fixed multiplier incorrect. A display-only feed would leave the order, renewal, transfer and usage limits inconsistent. Commercial pricing and real processor binding remain outside [isolated authority](0007-isolated-development.md).

## Decision

Extend the isolated exercise in ADR-0021 to the matched private customer, staff, checkout, ledger and gateway builds. Retain the [checkout lifecycle](0020-isolated-lifecycle.md) and [campaign](0022-isolated-campaigns.md) rules. Approved paid plan releases are immutable. The initial five tiers use revision zero. Free remains account access. Authorized staff can prepare a new revision. Only the owner can approve. Read the latest effective release under serialization with publication, including the effective instant. Expose only its customer terms and a refresh boundary. Preserve the tier order even if prices cross.

Compare twelve monthly list prices to the annual pre-tax price in integer USD cents. Local estimates, percentages and monthly equivalents are display values. Keep introductory campaigns separate. Never disclose internal provider budgets. Reject an inapplicable discount.

Validate the revision at customer selection, confirmation and unsubmitted handoff. A legacy command without a revision can select only revision zero. Retain the purchased release with the submitted quote, service term and renewal authority. A later price or capacity change requires fresh renewal consent even for the same total. Preserve historical receipts, actual purchase credit, existing service clocks and exact remaining fractions. Queue admission uses trusted term concurrency. Keep unresolved submission outcomes in status lookup.

### Implementation amendment on 29 December 2026

Keep [campaign contribution reviews](../reference/commerce.md#approved-private-prices) bound to the approved monthly amount of each relevant plan. An annual price or limit revision on its own does not change first-month economics. A changed monthly amount blocks the affected discount for new uses until the reviewed amount applies again or an updated offer is published. Preserve half-cent precision when comparing expected cost to revenue. A five-hour allowance must yield at least one whole micro-unit after both percentage windows.

## Alternatives and consequences

Reading the current price at capture would change a submitted agreement. Copying staff drafts to a browser cache would expose unpublished terms and require invalidation across accounts. Transactional reads add a bounded lookup and publication coordination but allow one comparison of price and rights across views.

Deploy the additive database reader first and upgrade all private readers together before accepting new revisions. Prior rows retain their original baseline meaning. Strict older readers refuse new fields. Stop writers and renewal workers before rollback. Retain new rows and use compatible readers for reconciliation. Restore an earlier commercial offer using a subsequent approval. No schema rollback may erase submissions. Review merchant mappings and notice rules before lifting isolation.

See the [implementation and evidence record](../roadmap/ux-2026-12-29/plan-catalog.md).
