# Planning recheck for F14–F23

**Product Phase 2 · Build Phase 5 · 2026-12-19 · Documentation and workbook review**

Codex reviewed the local working copies against the [product decisions](../analysis/private/product-decisions.md), [review actions](review-actions.md) and [task register](tracking.md). The new entries cover F14–F23. The original F01–F13 checks remain due at their own milestones. No task was accepted during this review.

> **Subsequent owner decision · 2026-12-19.** The owner approved [F14 · B](../analysis/private/product-decisions.md#refund-withdrawal-and-plan-changes) and [F17 · B](../analysis/private/product-decisions.md#five-hour-window-start) after this snapshot. The original product hold below applied only at review time. The [updated acceptance variants](verification.md#approved-product-amendments) govern future checks. P00-06 and P00-07 remain separate tasks.

## Isolated development amendment · 2026-12-19

[Option A](../decisions/0007-isolated-development.md) added P00-08 and refined [F22 and F23](review-actions.md). The later sections preserve the earlier review and its historical counts. Use the [register](tracking.md) for current status.

Codex checked the three local working trees against the [development scope cases](verification.md#development-scope-checks). The revised plans matched 116 task definitions, 226 direct prerequisites and 34 cross-repository dependencies. The dependency graph was acyclic. M6 included 96 tasks and the first commercial release included 111.

- P01-01, R5-01 and C5-01 had only P00-08 as a direct input. Local work through the P10 rehearsals remained reachable without commercial clearance.
- Adding the [conditional inputs](tracking.md#additional-prerequisites) preserved an acyclic order. Withholding P00-07 or any one of its seven prerequisites in turn held real route qualification, merchant integration and the release decisions.
- Checks covered relative links, task references, the 12 skill definitions, all 136 product questions, the 48 journey identifiers and H1–H7. The accepted ADR bodies retained their original wording. ADR-0251 remained proposed.

This was a documentation review. No application, isolation test, commercial approval, provider session or payment was verified.

## Follow-up after owner approval

| Check · 2026-12-19 | Result in the revised planning documents | Verdict |
| --- | --- | --- |
| Product decision record | Both Option B decisions are recorded. Scenarios 3 and 26–28 retain their numbers. The decision queue now separates the remaining P00-06 work. | `PASS` |
| [F14 arithmetic](../reference/commerce.md#f14-acceptance-examples) | Independently recomputed $34 immediately, $36 at 70% usage remaining, $34.67 after one more service day and $303.33 for the annual case. Withdrawal and payment have separate confirmations. | `PASS` |
| [F17 boundaries](../reference/money-and-entitlements.md#five-hour-boundary) | Checked the included start at 13:55 UTC and reset at 18:55. A new included send exactly at expiry ends at 23:55. Waiting until 21:10 instead moves the next reset to 02:10 the next day. | `PASS` |
| Documentation checks | Confirmed 136 product questions and 48 pilot scenarios, validated all 12 skill definitions and compared the three roadmaps. The same 115 tasks and 227 direct dependencies remain, including 34 between repositories. All local links and anchors resolved. | `PASS` |
| Runtime evidence | No application, payment or gateway execution was requested. Use the [updated cases](verification.md#approved-product-amendments) at their assigned milestones. | `NOT RUN` |

## Original scope and results

| Check | Method and observation | [Verdict](../templates/evidence.md#verdicts) |
| --- | --- | --- |
| Task order and ownership · F16 | Extracted headings and direct dependencies from the three roadmaps. Compared titles, owners, edges and [handoffs](handoffs.md). Found 87 Portal, 18 Relavium and 10 Catalog tasks, 227 direct dependencies and 34 cross-repository dependencies. Topological ordering succeeded. The 95 pilot tasks are included in the 110 commercial release tasks. | `PASS` |
| Decision and scenario coverage | Expanded grouped [decision numbers](decisions.md) to 1–136. Question 25 also has a detailed calculation. Compared all 48 [scenario numbers](verification.md) to the product walkthrough and checked F01–F23 for gaps. | `PASS` |
| Financial examples · F14, F17 | Recomputed scenario 27 and compared the clock examples below. At that point both proposals were awaiting a ruling. | `PASS` |
| Spending and dispatch contracts · F15, F18 | Traced each [spending control](../reference/service-contracts.md#spending-permissions) to a write, readback, enforcement and revocation case. Compared reconnect, uncertain execution and safe replacement against the [attempt states](../reference/inference.md). | `PASS` |
| Commercial scope · F19, F20 | Traced decision 58 to P12-08 and P12-07. Checked that the controls plan is due at entry and [Enterprise coverage](../reference/integration-evidence.md#enterprise-release-evidence) is assessed separately per deployment. Neither P12-08 nor P12-01 is a pilot prerequisite. | `PASS` |
| Enterprise workbook · F21 | Reopened the saved file, recalculated synthetic cases and compared workbook structure and default outputs with the prior file. See the figures below. | `PASS` |
| Agent guidance · F22, F23 | Validated the 12 skill files and matched names, descriptions and paths to the [skill index](../../.agents/README.md). Compared the implementation rules with the actual Planned P00-07 row and the four evidence verdicts with the templates. | `PASS` |
| Product rulings · F14, F17 · historical | Owner approval was outstanding at the initial review. The subsequent decision above resolves this specific hold. | `BLOCKED` |
| Product execution | This was a planning review. Application scenarios, provider calls, real charges, deployment and Enterprise qualification remain at their assigned milestones. | `NOT RUN` |

## Original worked checks

- **Refund collision.** With 24 of 30 days and 90% of Plus remaining, the lesser of $16 and $18 is $16. In the initial example, approval returns $16 and a separate new Pro order costs $50. Denial restores the original service time. An immediate upgrade costs $34. Adding two review days to the denominator would yield $15 of credit and lose $1. A single original payment cannot fund both outcomes.
- **Five-hour interval.** The original proposal started the window on a prepaid dispatch. The owner superseded that assumption with [F17](../reference/money-and-entitlements.md#five-hour-boundary). In the original timeline the prepaid send at 09:02 UTC leaves the window unopened. The included send at 09:05 starts it and the reset is 14:05.
- **Procedure checks.** Followed the revised guidance for a duplicate Catalog candidate, an old permission revision, a revoked payer with a pending hold, a delayed receipt and a missing deployment report. The instructions require separate evidence at the consuming task, fresh authority before a new effect and a hold for uncovered Enterprise deployment. A planned task, an unlinked approval or expired authority cannot start implementation. A simulated result leaves the unexecuted live check at `NOT RUN`.

## Enterprise fixture

In the [Enterprise workbook](../analysis/private/enterprise-ekonomi.xlsx) use 250 total members at $10 published monthly reference spend per active Managed member. Expected monthly totals are the platform fee plus $12.40 per active Managed member. Compared both offers after changing the input headcount, and the participation and volume views at matching inputs.

| Managed members | Self-Service | Assisted |
| ---: | ---: | ---: |
| 0 | $99.00 | $399.00 |
| 1 | $111.40 | $411.40 |
| 2 | $123.80 | $423.80 |
| 3 | $136.20 | $436.20 |
| 50 | $719.00 | $1,019.00 |

Also checked a mixed two-member cohort, the 300/301 quote boundary, blank, fractional, negative and excessive counts. Only the historical Team comparisons and dependent differences become unavailable at one or two members. The saved default remains 250 members with 50 active. All five worksheets, 598 formula cells, 53 validations, 59 conditional formatting groups, styles and default cached values were preserved. The saved workbook was checked with the spreadsheet calculation engine and file-level validation. Native desktop Excel was not run.

## Original reviewed working copies

SHA-256 prefixes identify the uncommitted input files for comparison. Portal tracking `faa49af281d0`, product decisions `171b6ced677d`, Enterprise workbook `047cb1e76123`, [Relavium phase 5](../../../Relavium/docs/roadmap/phases/phase-5-managed-inference.md) `e08c609c8789` and [Catalog phase 5](../../../relavium-catalog/docs/roadmap/phase-5-managed-inference.md) `707f78031adb`. This record is a self-check. Separate approval and release evidence remain outstanding.
