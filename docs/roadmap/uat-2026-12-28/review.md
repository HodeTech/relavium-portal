# Plan review and checkpoint log

[Plan](README.md) · [Register](../tracking.md#p10)

| UTC | Owner | Step | Checkpoint |
| --- | --- | --- | --- |
| 2026-12-28T15:13Z | Codex | Intake | Clean development, two commits ahead. Reviewed current position, isolation, P10 and original walkthrough. Separate clean copy at the plan SHA for offline execution. |
| 2026-12-28T15:19Z | Experience, commerce and gateway reviewers | Independent review | Matched assigned journey groups to the walkthrough. Identified missing branch checks for account states, focus, consent, repricing, billing cutoffs, publication, dispatch and capacity. Added [required variants](features.md#branches-added-in-independent-review) before testing. |
| 2026-12-28T15:19Z | Codex | Structural review | 48 original numbers in order, 73 controls, 22 feature groups, 136 questions represented. Matched 116 owner definitions, 226 direct edges and 34 cross-owner handoffs. Resolved descriptive R5 inputs via the handoff map. Two sibling P00 scope headings refer to Portal gates. No dependency cycles. |
| 2026-12-28T15:19Z | Codex | Reachability and entry | The P05-07 dependency chain includes 54 tasks with the target, 62 with real inputs. P10-04/05/06 and P12-07 have 94/95/96/111 respectively in both graphs. Checked F16 ordering and 1,094 local link occurrences in the plan and four roadmap sources. P00-08 permits the local run. P00-07 remains Planned. |
| 2026-12-28T15:25Z | Codex | Execution checkpoint | [Shared runs R01–R12](execution.md), local clock load and ten joined purchase paths complete. Reviewers recorded work in [experience](experience.md), [commerce](commerce.md) and [gateway](gateway.md). Investigate J02 consent copy. Cross-check actual account and device adapters in a fresh store. |
| 2026-12-28T15:27Z | Codex | Service comparison | [T05](execution.md#reproduce-t05) finished all 60 permutations on a fresh store after correcting the test clock and resource labels in earlier attempts. Kept earlier attempts and the manual mirror repair explicit. No installed CLI or live rail. |
| 2026-12-28T15:29Z | Experience reviewer and Codex | UI and recovery | Confirmed [J02](gateway.md#model-consent-copy) and [J27](experience.md#refund-currency-disclosure). Updated the J27 result while preserving the earlier accounting observation. Recorded the historical preview difference, matching Master comparison, cold recovery and six transfer pairs in R15–18. |
| 2026-12-28T15:30Z | Codex | Selected merchant | [T06](execution.md#merchant-boundary) reproduced three refusals between two valid standard selections. No dispatch. Retain the known campaign blocker. |
| 2026-12-28T15:35Z | Commerce reviewer and Codex | Independent reconciliation | Verified 143 unique observations, including two defects shared by four failed rows. Distinguished the earlier withdrawal state test from disclosure. Cross-checked T05, R15 and R17–18. Added the final amount due to the sixth pair. |
| 2026-12-28T15:39Z | Codex | Independent reproduction | [U6](experience.md#refund-scope-cross-check) extended the refund finding to manual top-ups and seven states. [G6](gateway.md#spending-state-cross-check) compared five permission and funding states. These refine the same two defects. |
| 2026-12-28T15:40Z | Codex | Final review | HOLD. Matched all 143 IDs to one domain observation, the result index and report totals. Verified the dependency graph, owner states, 1,571 local links and anchors across the UAT set and five roadmap sources. Rendered all 73 tables in the 15 changed files and checked whitespace. No application edits or release action. |

## Resume

Start with the [report](report.md) and [result index](results.md). Repeat J02 and J27 locally after corrections with the G6 and U6 controls. Keep previous evidence with its original SHA. Reassess inputs and authority before any connected run. On a new candidate create a dated record with matching versions, owners, missing branches and one result per environment. Preserve the separate P10-04, P10-05 and P10-06 decisions.
