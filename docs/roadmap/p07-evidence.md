# P07 isolated lifecycle evidence

**2026-12-27 · Portal · Codex · Master `9a42318`** · [Plan](p07-subscription-lifecycle.md) · [Register](tracking.md#p07) · [Decision](../decisions/0020-isolated-lifecycle.md)

[Option A](../decisions/0007-isolated-development.md) covers controlled individual purchases only. The exercised customer, staff, timer, captured notices, processor and bank are local. This change does not enroll an issuer, move funds, contact a mailbox or change public preview. [Connected acceptance](#connected-acceptance) is still open.

## PR 8 merge verification

**2026-12-27 · Codex · isolated pilot.** [PR 8](https://github.com/HodeTech/relavium-portal/pull/8) merged at 10:52:04 Istanbul time. [Master `9a42318`](https://github.com/HodeTech/relavium-portal/commit/9a42318ba764e10dae372408fd4149e5fbbc2080) has parents `f313196` and `9626768`. Its Git tree `7e378994cff56c818ead11e69aa79cceff9d8aa3` matches the reviewed head. All three review threads were resolved. [P07-01 through P07-07](tracking.md#p07) are complete in isolation. Retain the [connected checks](#connected-acceptance) for full acceptance.

| Check and environment | Observation | Verdict |
| --- | --- | --- |
| [PR validation](https://github.com/HodeTech/relavium-portal/actions/runs/52076403479) and [quality gate](https://github.com/HodeTech/relavium-portal/actions/runs/52076403478) | At `9626768` Sonar reported 91.5% new coverage, 0.0% duplication and 12 PostgreSQL suggestions after the [67-finding review](#sonar-review-at-743e900). | PASS |
| Clean merge · Darwin arm64 | `pnpm run coverage` measured 19,077 of 19,847 workspace lines (96.12%) and 3,696 of 3,928 Node tool lines. Private checkout and documents passed in EN/TR at 320 and 1180 px. `pnpm run check:preview` passed. Receiver tests ran 55 cases with two platform skips. | PASS |
| HodeConnect · loopback | [Three paired suites](hodeconnect-delivery.md#verification) passed against `7937775` in disposable clean copies. | PASS |
| Independent calculation | The five [transfer examples](../analysis/private/product-decisions.md#25-value-transferred-at-an-immediate-upgrade) give $40, $46, $50, $30 and $396.67 due. [F14](verification.md#f14-refund-withdrawal) restores $16 of $20 after six of 30 days, leaving $34 due. On a $200 annual term, eleven future months plus 24 of 30 days in the current month restore ($200 ÷ 12) × (11 + 24/30) = $196.67 after rounding once and the new $500 term costs $303.33. A $75 collection less $5 returned and four $0.10 fees pays out $69.60. | PASS |
| [Master validation](https://github.com/HodeTech/relavium-portal/actions/runs/52077600356) · Ubuntu | Five builds and isolated suites passed. Receiver tests ran 55 cases with one skip. All six [static preview digests](p02-evidence.md#pr-2-preview-digests) match the PR, local merge and Master packages. | PASS |
| [Master quality gate](https://github.com/HodeTech/relavium-portal/actions/runs/52077600412/job/161026488864) · Ubuntu | Sonar imported LCOV at `9a42318`. New code measured 86.7% coverage (22,775 of 26,263 lines), 0.3% duplication and 100% hotspot review. Reliability, security and maintainability each rated A. | PASS |
| [Master issue comparison](https://sonarcloud.io/dashboard?id=HodeTech_relavium-platform&branch=Master) | Of the [169 previous issues](p06-evidence.md#master-maintenance-after-pr-7), 145 were no longer open, including four security findings and one bug. All 36 open issues matched by rule, file and text range. They comprise 24 historical and 12 [PR 8](#sonar-review-at-743e900) S1192 suggestions. | PASS |
| Roadmap verification | Checked 116 tasks, 34 cross-project handoffs, 136 product questions, 48 scenarios, links, anchors and changed tables. Both dependency graphs were acyclic. | PASS |
| Helsinki dispatch · P01-05 | GitHub still reports a public repository. [ADR-0011](../decisions/0011-portal-test-delivery.md#decision) and the [workflow](../../.github/workflows/helsinki-test.yml) require private visibility. The owner must reconcile visibility and delivery policy before dispatch. | BLOCKED |
| Host readback, publication and real services | No deployment, connected payment, external message or installed client qualification was attempted. | NOT RUN |

## P08 input review

**2026-12-27 · Codex · Portal `9a42318`.** Apply the [isolated input rule](entry-review.md#isolated-development) to each consumer. Repeat the corresponding checks on the implementation revision.

- **[P08-01](p08-operations.md#p08-01-complete-the-customer-dashboard).** Local inputs passed for [onboarding](p02-evidence.md#account-and-onboarding), [limits](p04-evidence.md#controls-and-operator-views), [subscriptions](p06-evidence.md#terms-and-funds) and [payment controls](p06-evidence.md#consent-and-documents). The Relavium account reader at `89a99c12a` covers a short-window example. The [R5-11 handoff](handoffs.md#direct-dependencies-across-repositories) still needs reviewed CLI output for the same account and term. Compare absent, unopened and active limits, 80% and 100% warnings, pending spend and reset times. A successful first call funded from purchased credit can open the dashboard while the short window stays idle. An included send at 13:55 starts the [five-hour window](verification.md#f17-included-dispatch) until 18:55 even if onboarding has yet to succeed.
- **[P08-03](p08-operations.md#p08-03-build-operational-views).** The [staff checks](p02-evidence.md#device-and-staff-inputs), [model readback](p03-evidence.md#releases-and-readback) and [period comparison](#period-comparison) provide independent local inputs. Verify the staff view against the original plan, payment and refund. Keep [P08-02](p08-operations.md#p08-02-explain-historical-usage) open for the [installed client journey](p05-evidence.md#client-handoff).

## Paid value and changes

- **P07-01.** [Rational calculations](../../packages/contracts/src/transfer.ts) reproduce $40, $46 and $396.67. A discounted $16 basis with half left yields $42. Reusing the full $50 basis leaves $50 to pay on a $100 upgrade. Compare the entire book before and after preview. Discount inputs are fixtures. The private checkout sells only at the full untaxed price. Transferred value plus the new consideration funds the whole replacement term. Preserve the signed rounding residual and divisor on the order for settlement. Applying that residual again to the replacement term would change the basis. Campaign redemption and a verified discounted basis belong to P09.
- **P07-02.** [Controlled changes](../../tests/subscriptions.ts) check a competing reservation, changed tax, declined charge, independent balance, second upgrade, annual switch, scheduled change, cancellation and withdrawal. A duplicate capture applies once. [Browser checks](../../tools/accounts.mjs) cover EN and TR, keyboard and touch. Unsupported simultaneous changes and nonpositive charges stay unavailable.

## Renewals

- **P07-03.** The [per-payer tick](../../apps/worker/src/subscriptions.ts) checks expiry without a customer page. Annual offsets are 30 and seven days. Monthly reminders use three days. Verify expected USD, scheduled plan, date and scoped management link. Stop at cancellation. Keep unknown results lookup-only. Verify a later authorized backup, successful recovery, exhausted retries and a cancellation during a late lookup. A delayed success anchors the next interval at capture.
- **First step review.** `5cb72a9` added the private calculation, contract, history and screens. The first independent review led to `a6d60ee` and `499f0c6` covering mandate drift, recovery clocks and revocation. A fresh review found the missing cancellation after the automatic retry cutoff and the missing unattended check. `4d822e2` covers both. Repeat cancellation on day four before delivering the day-two capture. The collected interval is paid and the next renewal stays cancelled.

## Refunds and restoration

- **P07-04.** [Case tests](../../tests/returns.ts) compare history with the response used by the support link, verify read-only preview and replay the two entry points. Six days into April the frozen return is $16. Approval leaves Free and a separate $50 Pro order. Denial and withdrawal restore the two remaining short-window hours and one weekly day. A new upgrade costs $34, $36 when usage binds, or $34.67 after a further day. The annual case costs $303.33. Preserve Free use, independent purchases and current revocations. A failed upgrade retains Plus. A late collection conflict remains under review.
- **P07-05.** Only an owner or a resource with an explicit refund assignment may decide. Revoke the assignment before approval. Protect a $20 purchase across an unresolved dispatch of approximately $8 (3,333,333 provider micro-USD at 2.4×). Verified release permits the full amount even after day seven. A settled use prevents approval. Returning an automatic purchase turns recharge off. A lost acknowledgement permits only status retrieval for the original instruction. Exercise unknown, failed, mismatched and repeated responses. Preserve [separate external disputes](../reference/commerce.md#claims-and-decisions).

## Adjustments

- **P07-06.** Apply a $2 verified correction twice. Restore exactly $2 to the same non-expiring purchased lot. A $5 goodwill credit retains independent identity. A second credit issued a day later for seven days expires before the default 30-day credit. Check the remaining purchase for refund eligibility. A refund grant alone cannot create either adjustment.

## Period comparison

- **P07-07.** [Controlled period](../../tests/returns.ts) replays initial purchase, denial, failed renewal and later success, duplicate notification, upgrade, top-up and return. The bank receives $69.60 after $75 gross, $5 returned and four ten-cent fees. Count $20 of transferred value once outside cash. Repeat the comparison and inspect a neighboring interval. Missing or duplicate payment, document, funding, bank or dispute evidence prevents clean close. The [queue](../runbooks/reconciliation.md#private-lifecycle-comparison) carries no spending authority. A reviewed manual billing disruption changes only the synthetic public signal.

## Review and reproduction

`8bf66bf` added the private claim, staff and statement paths. The first review led to `f7fcec5`. It preserved filing through races and expiry, held both staff outcomes during uncertain use, bound staff decisions across journals, added a verified posting time, retained conflicting remedies and exercised the staff forms. Check the first filing one second before expiry and the final amount after seven days.

A second independent review found that an on-time renewal can retain the original service identifier. File while an included reservation on that history remains open. Resolve it first and confirm the new amount. Compare the same cutoff before and after later collection and return events. A later receipt cannot make the earlier open period pass. Cross a recharge threshold with independent use during the pause. Restoration alone must never trigger collection. Check a 24-unit correction, repeat the original staff decision after an unrelated policy revision and recheck a current grant. Treat upper- and lower-case UUIDs as the same payout reference.

[Money review](../../.agents/skills/portal-review-money/SKILL.md) now includes the missed renewal and cutoff cases. Both skill entry points still route to [implement-task](../../.agents/skills/implement-task/SKILL.md). Use the local scripts for controlled events. An otherwise identical run against merchant test credentials still stops at P00-07.

## PR 8 review

**2026-12-27 · Portal engineering · Darwin arm64 · development.** Reproduce with [the isolated suite](../runbooks/development-environment.md#reproduce-locally). The two general reports started from `3f0c3e5`. Recheck against `c1a5db5`, including the earlier launcher and receipt corrections. `9a74247` contains the lifecycle, access and mail changes. `4bad070` distinguishes an unsent renewal from a processor cancellation. `9af6551` also verifies the corresponding failure notice.

| Path | Reproduction and expected result | Verdict |
| --- | --- | --- |
| Filing versus plan change | [Interrupt an upgrade](../../tests/subscriptions.ts) before handoff, then file during an uncertain handoff. Preserve the timely filing and quarantine late success. Check the same payment after denial or withdrawal. Expire only unclaimed protection. | PASS |
| Term and job recovery | Exercise [the private timer](../../apps/worker/src/subscriptions.ts) with a scoped registry, abandoned lease, stage failure, unknown outcome and recovery. Check expiry, mandate and price drift, reminders, three-day stop and backup. Skip only provably unsent cancellations when applying the 24-hour wait. | PASS |
| Refunds and decisions | [Repeat the decision](../../tests/returns.ts), change the assignment, test concurrent withdrawal and approval, exact deadline, top-up use, restoration and a deactivated member. Settled use already consumes the lot claim. The regression checks the resulting balance. Denial or restoration must not arm an unintended automatic charge. | PASS |
| Close and replay | Compare adjacent intervals and replay the original cutoff after late proof. Only the period that first observes settlement takes the movement. Require independent proof for a non-effective external signal. Retain unresolved competing evidence and unmatched legacy returns for investigation. | PASS |
| Customer and staff | [Exercise both languages](../../tools/accounts.mjs) at 320 and 1180 pixels. Check account, consequences, read-only estimates, re-confirmation after changed use and explicit staff reasons. In a separate English desktop rehearsal a profile edit in another tab invalidated the open preview and a staff denial appeared in about 15 seconds. | PASS |
| Restore and mail | Exercise pre-019 access fencing, restricted roles, family separation, interrupted receipts, complaint joins, cursor progress and renewal authority. See the [delivery form](hodeconnect-delivery.md#verification) for the independent producer check. | PASS |
| Real merchant, installed workers, delivery and support inbox | No operator registry, release barrier, production credentials or live evidence. See [connected acceptance](#connected-acceptance). | BLOCKED |

The [Linux package check](https://github.com/HodeTech/relavium-portal/actions/runs/52070600695) and [quality gate](https://github.com/HodeTech/relavium-portal/actions/runs/52070600699) passed at `47a400e`. The local Redis 7.2.17 replay also passed at that revision with a disposable Unix socket, restore and 2,500 synthetic accounts. The portfolio read took 21 ms in one sample.

`fe6db6c` separates usage and balance comparison, order finalization, staff decisions and status announcements. See [the repeated checks](hodeconnect-delivery.md#verification) and verify the current PR head separately. The migration and recovery scripts keep literal JSON paths, role names and status values in independent PostgreSQL definitions. There is no shared local constant across these constraints, indexes and functions. Avoid generating DDL or introducing a runtime dependency to hide the repetitions.

At `ca8b7a8` repeat [the staff review](../../tests/returns.ts) after changing the tax rate on an active recharge. A stale decision fails. A decision on the inspected revision can proceed after rechecking current exposure and amount, even when the same transaction retires an old tax approval. The [browser](../../tools/accounts.mjs) rejects an unsupported correction, retires that decision ID and permits a new review. Preserve the same ID on an uncertain result. See [the delivery form](hodeconnect-delivery.md#verification) for the repeated checks.

### Sonar review at `743e900`

All 67 open PR findings were maintainability suggestions. At `33b215e` the TypeScript changes cover 27 nested conditionals, 16 complex functions, eight optional access checks and one state setter. Check the [refund decision](../../apps/api/src/checkout/finance.ts) against the revision locked before maintenance. The [staff desk](../../apps/admin/src/finance.tsx) must distinguish a definite refusal from an uncertain result. Both review regressions passed again in the local ledger and browser suites.

The 15 PL/SQL S1192 findings concern PostgreSQL. Scope matters when replacing literals.

| Source | Findings | Decision |
| --- | ---: | --- |
| [017](../../packages/database/migrations/017-subscriptions.sql) | 2 | Keep the cycle kind and source paths visible in the check, indexes and trigger. |
| [018](../../packages/database/migrations/018-finance.sql) | 4 | Classify inspection and dismissal once for the account writer and refund permission. The task path, dismissal predicates and refund task also occur in independent indexes, checks or functions. |
| [019](../../packages/database/migrations/019-hodeconnect.sql) | 8 | Share the billing family and renewal purpose inside the recheck trigger. Keep the three family names, role prefix, verification state, receipt purpose and recharge purpose explicit across the seed, policies, triggers and recipient checks. |
| [Restore](../../packages/database/restore-access.sql) | 1 | Use the same local identity family constant to check stream completeness, stop proof delivery and clear sealed proofs. |

These edits apply to fresh isolated databases. Do not replay migrations against an existing writer. No Sonar status, rule, scope or gate was changed. At `33b215e` the [paired rehearsal and coverage checks](hodeconnect-delivery.md#verification) passed. The Redis 7.2.17 exercise passed seed, restore and the 2,500-account check.

The [workflow](../../.agents/skills/implement-task/SKILL.md) and its [alternate entry](../../.agents/skills/portal-implement-task/SKILL.md) still separate connected evidence from local checks. The [money](../../.agents/skills/portal-review-money/SKILL.md) and [access](../../.agents/skills/portal-review-access/SKILL.md) review checks now cover a filing during handoff and a cancellation refused before a retry. Use synthetic events under P00-08. A real mail route still stops at P00-07. For future lifecycle reviews, compare the first and last eligible instants, repeat a prior close after later evidence, and test both sides of a handoff interruption. A line coverage report does not measure branch coverage, SQL permissions or delivery.

## Connected acceptance

[Entry conditions](tracking.md#p00) and [merchant qualification](../runbooks/merchant-qualification.md) govern the remaining work. Verify written K1–K5 terms, processor consent, capture and settlement time, original-method returns, disputes, credit notes, tax and bank exports. Repeat live assignment and revocation, backup recovery, cache failover and operating-owner reconciliation with protected evidence. Qualify transactional delivery, recipient revocation and the [REST v2 reminder](hodeconnect-delivery.md) carrying the expected charge. Repeat the support link through P08-04 and compare the installed client separately. Neither an isolated PASS nor an approved PR supplies any of these permissions.

## Local checks

The original second review fixes are in `134ae11`. For [PR 8](#pr-8-review) repeat the local checks at `33b215e`. The Redis portfolio timing below belongs to the earlier exercise. Run in the [private environment](../runbooks/development-environment.md#reproduce-locally) on a clean, stable checkout. Stop on an unexplained difference. No test approves a live order.

| Evidence | Local result |
| --- | --- |
| `pnpm lint` and `pnpm typecheck` | PASS · application, tests, browser scope, source fingerprint and coverage mapping |
| `pnpm test:ledger` | PASS · private PostgreSQL, memory mirror, duplicate receipt, cutoff replay, journal and restore |
| `pnpm test:ledger -- <Redis 7.2.17 src> --portfolio` | PASS · private Unix socket, seed, encrypted restore and 2,500 Free accounts. The last local portfolio read took 22 ms. This is a single sample. |
| `pnpm build` and `pnpm test:accounts` | PASS · migrations including interruption and lock contention, protected documents, EN/TR at 320 and 1180 pixels. At 320 open both refund entry points and withdraw. At 1180 exercise the authorized staff desk against a controlled payer. |

**Regression review.** Use `7372739` as the pre-implementation baseline. Review the [Sonar maintenance](p06-evidence.md#master-maintenance-after-pr-7) separately from the [P07 changes](p07-subscription-lifecycle.md). Check an on-time renewal with unknown included use. Then replay one staff decision and one prior reporting cutoff after a new event. Confirm that neither timing nor replay can create another charge, an unearned refund or an extra day of service.
