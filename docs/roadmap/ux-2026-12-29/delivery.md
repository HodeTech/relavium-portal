# Delivery and verification

**2026-12-29 · Codex · development · P08-01 through P08-06 with P02, P03, P04, P06, P07 and P09 owners in the [action matrix](actions.md)**

The [review](README.md) and its original source locations describe c46f205. Preserve this baseline and the [UAT follow-up](../uat-2026-12-28/follow-up.md). Findings are tracked by the original IDs. [P00-08](../tracking.md#p00) permits local work with the reviewed isolated inputs only. No external identity, merchant, delivery, installed client, public release or connected candidate.

## Master before implementation

On 2026-12-29 the [Master analysis](https://sonarcloud.io/dashboard?id=HodeTech_relavium-platform&branch=Master) still identified b11b56115811bb2d42953b893af45624a9a6da8d. Gate OK, 89.1% new coverage and no hotspots awaiting review. The open issue API returned 69 distinct records, all critical maintainability findings for plsql:S1192, zero bugs and zero vulnerabilities. Checked 278 primary and related locations and compared all affected files byte for byte to the analyzed revision.

| Migration | 005 | 010 | 011 | 012 | 013 | 017 | 018 | 019 | 022 | 026 | 027 | 028 | 029 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Open | 1 | 2 | 12 | 4 | 5 | 2 | 3 | 7 | 10 | 7 | 1 | 14 | 1 |

The [prior disposition](../p09-evidence.md#master-review) holds. These literals occur in applied PostgreSQL constraints, predicates, paths and functions. A new migration cannot remove historic lines. Avoid modifying installed history, adding indirection across independent statements or excluding SQL from analysis. Leave all findings visible and compare new issues separately at PR and merge.

## Design review and plan

Reviewed the [task exits](../p08-operations.md), [current inputs](../current.md), [entry evidence](../entry-review.md), [mapping](../decisions.md), [presentation rules](../../standards/frontend-and-localization.md), [authority](../../reference/access-control.md), [checkout](../../reference/commerce.md), [original design](design.md) and three domain inventories against private browser and writer paths. Existing rules govern F14, F17, country and currency, CLI choices, scope and visibility. Training remains an audit reason. A permission exercise cannot change a grant. The design cannot invent an aggregate queue, missing device facts, pricing, collection dates or client capabilities.

Reviewed [ADR-0023](../../decisions/0023-private-decision-recovery.md) against migration 018 and the staff service. The existing actor and operation check cannot identify the right resource or grant. A scoped read can use the existing account reader without running settlement, changing a journal or returning the original payload. Recheck the locked policy, resource and specific capability before returning a positive or negative receipt. Failed, absent and mismatched reads must stay unresolved. Compare pre-write loss with post-commit loss. This additive private protocol has no sibling dependency.

1. **A1–A6**. Change the spending, term, recovery, support, financial and access decisions before moving their controls. Verify in both languages with authority changes, time boundaries, interrupted writes, keyboard focus and database readback. The first material effect is submitting an authorized command to a disposable writer. A back action, view read or menu change must never submit it.
2. **B1–B9 and C1**. Organize both workspaces around authorized destinations. Improve setup, reports, conversations, plans, forms, operations, campaigns, responsive layout and localized feedback. Check Back, Forward, reload, scope and locale changes, stale replies, long values and small viewports. Keep private builds isolated. No extra runtime dependencies.

Each step has an implementation commit, independent review, verified fixes, a fresh independent review and verification of remaining fixes before moving on. [C2–C4](actions.md#3-finish-the-visual-system-and-verify) distinguish executable browser and engineering checks from hardware, moderated participant and connected release evidence. Use the [runbook](../../runbooks/development-environment.md) on matching inputs. Keep integrated statuses unchanged.

## Step 1 · Decision safety

- 0f9f7bf implemented A1–A6. Initial focused customer checks passed. The restored browser sequence failed when a hosted return test reloaded the default workspace instead of Billing after checking Plans. The test now explicitly follows the billing entry.
- Round 1 reviewed the six packages independently across three scopes after commit. Confirmed and changed outstanding read invalidation, open checkout review and held renewal projections, recovery acknowledgment, membership conflicts, revoked inbox visibility, access edits, terminal refusals, decision replay across revisions and post-refusal inspection. The opt-in inspection uses the existing locked order and audit, with no new writer or database change. See [commerce](../../reference/commerce.md).
- PASS on the combined fixes for lint, type and input checks, plus focused restored-database Chromium journeys for staff and customers (English 1180 and Turkish 320). These diagnostic runs selected cases in disposable local checkouts. They do not substitute for full CI. Assertions cover a delayed read after withdrawal of consent, held or missing replies and reauthentication, permission removal and restoration, retaining an original ID across retries and the effect on the isolated writer.
