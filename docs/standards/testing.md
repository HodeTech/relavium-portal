# Verification standard

**Product Phase 2 · Build Phase 5 · 2026-12-19 · Design baseline**

Start from a task's acceptance statement. Identify a concrete input, expected customer outcome, protected invariant, failure case and source of evidence. Use synthetic records and a controlled clock. Keep test accounts and vendors isolated from live spending.

| Change | Minimum relevant proof |
| --- | --- |
| Rule or calculation | Worked examples, zero, exact limit and one unit either side. Compare independent expected amounts, rounding, dates and repeated changes. |
| State transition | Valid transition, refusal, duplicate, late result and restart after each durable write. |
| Cross-service contract | Producer and consumer examples, old and current versions, unsupported fields, empty result, stale source and corrective release. |
| Storage | Real selected storage in an isolated environment, scoped tenants, concurrent requests, partial completion and recovery. A mock alone cannot show transaction isolation. |
| Account or staff action | Allowed owner, unrelated tenant, revoked role, direct API call, audit entry and absence of private data in errors. |
| Gateway | Ordered stream, queue cancellation, unknown result, cache basis, provider rejection, reconnect without replay, status only while uncertain and fresh authorization for a distinct [safe replacement](../reference/inference.md). |
| Browser or mail | EN/TR, keyboard, touch, responsive rendering, pending and stale state, revoked deep link and deduplicated delivery. |
| Release | Complete matching versions, recovery rehearsal, release evidence and separate authorization for any live check. |

## Financial invariants

Reconcile original funding plus confirmed additions and corrections with deductions, refunds, expiration, protected amounts and remaining spendable value per source. Do not subtract the same hold twice when it settles. Compare totals by owner, currency, rate and period. Test two gateways racing a final unit and independent retries for the same business effect.

For billing or dispatch changes, run the relevant [F14 and F17 variants](../roadmap/verification.md#approved-product-amendments). Compare before and after using separate paid, Free and independently funded histories. Verify the source of each clock change as well as every deduction.

## Reporting

For measured code coverage, follow the [coverage runbook](../runbooks/development-environment.md#coverage-and-sonar). Match the scanner revision to the PR head or merged commit, confirm LCOV import and report the Sonar new-code period separately from local line hits. A passing PR gate leaves the merged baseline to verify.

Record fixture revision, command or procedure, environment, actual result, timestamp, reviewer and missing coverage in [evidence](../templates/evidence.md). Use one [verdict](../templates/evidence.md#verdicts) per check and environment. Record simulated and live results independently. Use [48 journeys and supplemental checks](../roadmap/verification.md) at the candidate milestone and the [review actions](../roadmap/review-actions.md) at their respective stages. Do not substitute documentation validation for runtime evidence.
