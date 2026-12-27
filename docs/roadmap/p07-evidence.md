# P07 isolated lifecycle evidence

**2026-12-27 · Portal · Codex · development** · [Plan](p07-subscription-lifecycle.md) · [Register](tracking.md#p07) · [Decision](../decisions/0020-isolated-lifecycle.md)

[Option A](../decisions/0007-isolated-development.md) covers controlled individual purchases only. The exercised customer, staff, timer, captured notices, processor and bank are local. This change does not enroll an issuer, move funds, contact a mailbox or change public preview. [Connected acceptance](#connected-acceptance) is still open.

## Paid value and changes

- **P07-01.** [Rational calculations](../../packages/contracts/src/transfer.ts) reproduce $40, $46 and $396.67. A discounted $16 basis with half left yields $42. Reusing the full $50 basis leaves $50 to pay on a $100 upgrade. Compare the entire book before and after preview. Discount inputs are fixtures. Campaign redemption belongs to P09.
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

## Connected acceptance

[Entry conditions](tracking.md#p00) and [merchant qualification](../runbooks/merchant-qualification.md) govern the remaining work. Verify written K1–K5 terms, processor consent, capture and settlement time, original-method returns, disputes, credit notes, tax and bank exports. Repeat live assignment and revocation, backup recovery, cache failover and operating-owner reconciliation with protected evidence. Qualify transactional delivery, recipient revocation and the [REST v2 reminder](hodeconnect-delivery.md) carrying the expected charge. Repeat the support link through P08-04 and compare the installed client separately. Neither an isolated PASS nor an approved PR supplies any of these permissions.

## Local checks

The second review fixes are in `134ae11`. Run in the [private environment](../runbooks/development-environment.md#reproduce-locally) on a clean, stable checkout. Stop on an unexplained difference. No test approves a live order.

| Evidence | Local result |
| --- | --- |
| `pnpm lint` and `pnpm typecheck` | PASS · application, tests, browser scope, source fingerprint and coverage mapping |
| `pnpm test:ledger` | PASS · private PostgreSQL, memory mirror, duplicate receipt, cutoff replay, journal and restore |
| `pnpm test:ledger -- <Redis 7.2.17 src> --portfolio` | PASS · private Unix socket, seed, encrypted restore and 2,500 Free accounts. The last local portfolio read took 22 ms. This is a single sample. |
| `pnpm build` and `pnpm test:accounts` | PASS · migrations including interruption and lock contention, protected documents, EN/TR at 320 and 1180 pixels. At 320 open both refund entry points and withdraw. At 1180 exercise the authorized staff desk against a controlled payer. |

**PR review prompt.** Start at `7372739`. Review the [Sonar maintenance](p06-evidence.md#master-maintenance-after-pr-7) separately from the [P07 changes](p07-subscription-lifecycle.md). Check an on-time renewal with unknown included use. Then replay one staff decision and one prior reporting cutoff after a new event. Confirm that neither timing nor replay can create another charge, an unearned refund or an extra day of service.
