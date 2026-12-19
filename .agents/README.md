# Portal workflows

Start with [AGENTS.md](../AGENTS.md). Select the workflow matching the requested outcome. Open its instructions from this index if automatic discovery is unavailable. Read additional workflows only when their subject applies.

| Workflow | When to use it |
| --- | --- |
| [portal-plan-task](skills/portal-plan-task/SKILL.md) | Plan a Relavium Portal task across the Portal, Relavium and Catalog roadmaps, including prerequisite, scope and handoff review. |
| [implement-task](skills/implement-task/SKILL.md) | Implement or resume a Relavium Portal task, feature, fix or refactor. Verify the result, update the relevant documentation and hand off for review. Excludes planning, documentation-only and review-only requests. |
| [portal-implement-task](skills/portal-implement-task/SKILL.md) | Compatibility entry for existing Relavium Portal requests that name portal-implement-task. Follow the local implement-task workflow. |
| [portal-contract-change](skills/portal-contract-change/SKILL.md) | Review or plan a change to Portal APIs, streams, event delivery, persisted records or cross-repository contract compatibility. |
| [portal-review-money](skills/portal-review-money/SKILL.md) | Trace Portal billing, metering, refunds, plan transfers, campaign limits or organization exposure through financial examples and concurrent outcomes. |
| [portal-review-catalog](skills/portal-review-catalog/SKILL.md) | Check Relavium-only model intake, route qualification, Catalog publication, approval races and consistency across public and signed-in readers. |
| [portal-review-gateway](skills/portal-review-gateway/SKILL.md) | Review Portal model admission, streaming, queued work, cache pricing, interrupted dispatch, media and fallback outcomes. |
| [portal-review-access](skills/portal-review-access/SKILL.md) | Review Portal tenant isolation, device authority, staff actions, privacy, revocation and audit evidence in design or authorized changes. |
| [portal-review-ui](skills/portal-review-ui/SKILL.md) | Evaluate a Portal or admin journey for customer comprehension, English and Turkish localization, accessibility and financial consent. |
| [portal-write-decision](skills/portal-write-decision/SKILL.md) | Record a Portal architecture decision or proposed amendment with scope, alternatives, evidence, consequences and index updates. |
| [portal-review-change](skills/portal-review-change/SKILL.md) | Review a Portal change against product decisions, contracts and acceptance evidence, reporting concrete regressions and missing coverage. |
| [portal-verify](skills/portal-verify/SKILL.md) | Verify a Portal task, roadmap or candidate against matching repository revisions, acceptance scenarios and evidence quality. |
| [portal-release-review](skills/portal-release-review/SKILL.md) | Prepare a go or hold recommendation for a Portal release using compatibility, recovery, payment and operating evidence. |

For example, use `$implement-task P01-01` to work on the Portal stack evaluation. For an assessment without implementation, use `$portal-plan-task P01-01`. In a session opened from a sibling repository, select the [Portal implementation file](skills/implement-task/SKILL.md) explicitly to avoid a name collision.

## Maintaining the workflows

Keep `implement-task` aligned with the actual Portal workspace. Use the [maintenance checks](skills/implement-task/references/workflow-checks.md) when implementation experience changes the procedure. Keep `portal-implement-task` as a forwarding entry so both names use the same rules.

These repository-local skills are instructions. They grant no deployment, payment or external communication authority. When updating a workflow, preserve its directory and frontmatter name, test links from the skill itself and review it against a realistic task and refusal case.
