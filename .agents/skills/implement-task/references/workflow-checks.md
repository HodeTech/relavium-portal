# Maintaining the Portal implementation workflow

Use these checks when a completed task, a reproducible failure, an accepted decision or reviewer feedback shows that future implementations need different guidance. Keep the change proportional to the observation.

## Choose the right place

| What changed | Where to update it |
| --- | --- |
| A workspace script or CI check has become reliable | Verify the command in the intended environment. Update the [development runbook](../../../../docs/runbooks/development-environment.md) and its source configuration when appropriate. Change the [main skill](../SKILL.md) only if the way to select or run checks changed. |
| A service, package or contract moved | Confirm ownership in the checkout, [workspace map](../../../../docs/project-structure.md) and [handoffs](../../../../docs/roadmap/handoffs.md). Update the affected reference and routing links. Remove superseded directions. |
| A review caught an implementation defect | Add the regression at the owning boundary. Record a reusable domain check in the relevant [specialist workflow](../../../README.md). Change the main procedure when the omission affects how tasks are selected, implemented or verified across domains. |
| The same manual check is repeatedly error-prone | Prefer an existing test or CI check. Introduce a helper only when its inputs and outcomes are stable. Verify both a passing and a failing case before relying on it. |
| A temporary workaround, unapproved proposal or local machine difference appears | Keep that observation with the task evidence. Avoid turning it into a general requirement. |

An improvement cannot grant new authority, change an accepted product rule, approve a dependency or convert missing evidence into a pass. Resolve policy changes through the [decision process](../../../../docs/decisions/README.md). Respect read-only requests and report a suggested improvement without editing in that scope.

## Check the revision

1. Revisit the triggering task. Identify what the old procedure missed and what the revised procedure changes. Verify the affected command, link or decision against current evidence.
2. Walk through one permitted task and one nearby case that must stop. Use the [scope cases](../../../../docs/roadmap/verification.md#development-scope-checks) and the examples below. Treat hypothetical inputs as examples only. Leave actual task states unchanged during a walkthrough.
3. Check the [skill index](../../../README.md), folder and frontmatter names, relative links, anchors and the [compatibility entry](../../portal-implement-task/SKILL.md). Both entry names should resolve to a single procedure. If the skill metadata changes, align the index and any affected UI metadata.
4. Record the reason and verification alongside the task's existing [review evidence](../../../../docs/templates/change-review.md). Keep the procedure concise by replacing obsolete instructions. Avoid keeping a second implementation history here.

## Example walkthroughs

- **Workspace transition.** With P00-08 accepted and no manifests, P01-01 can evaluate candidates privately. Once a real check exists, verify it on the owning workspace. A missing build command remains unexecuted. A successful compatibility experiment alone cannot approve the stack.
- **Checkout simulation.** For P06-01, inspect P01-06 and P04-02. If either required input lacks matching evidence, hold the dependent work. With both inputs verified for isolated use, local event replay can proceed. A provider sandbox still requires P00-02, P00-07 and the full [integration review](../../../../docs/roadmap/entry-review.md#real-integration). A passing replay cannot close the sandbox criterion.
- **Fresh checkout.** A missing private pricing workbook need not block an unrelated layout fix. A disputed financial rule with no authoritative resolution stays pending. Never copy private materials into the skill to make a test pass.
- **Review request.** A request to assess a proposed migration should produce findings and verification gaps without applying the migration, marking a task started or rewriting the skill.
