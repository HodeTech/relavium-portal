---
name: implement-task
description: Implement or resume a Relavium Portal task, feature, fix or refactor. Verify the result, update the relevant documentation and hand off for review. Excludes planning, documentation-only and review-only requests.
---

# Implement a Relavium Portal task

Use this repository's [agent guide](../../../AGENTS.md) and [contribution guidance](../../../CONTRIBUTING.md). Follow the user's requested scope throughout. A task ID identifies work. It does not authorize every effect in its acceptance criteria.

For a plan use [portal-plan-task](../portal-plan-task/SKILL.md). For a review use [portal-review-change](../portal-review-change/SKILL.md). For documentation or skill maintenance follow the [documentation standard](../../../docs/standards/documentation.md). Leave application code and task progress untouched on a read-only request.

## 1. Locate the work and its owner

- Match the request to [current work](../../../docs/roadmap/current.md), the [register](../../../docs/roadmap/tracking.md) and the linked task's acceptance criteria. For a fix without an ID, trace the failing behavior to its owner. Avoid inventing an ID or taking an entire phase for a single fix.
- Inspect the working tree, including untracked files, and the last evidence before resuming. Recheck the current manifests, package boundaries and CI against prior assumptions. Preserve unrelated changes. If there is no first commit, identify the starting files explicitly. Do not rely on a diff against a nonexistent revision.
- Follow [decision coverage](../../../docs/roadmap/decisions.md) to the applicable product rule, [ADR](../../../docs/decisions/README.md) and [contract](../../../docs/reference/README.md). A fresh checkout may lack `docs/analysis/private/`. Use available authoritative records for independent work. If a needed ruling is missing, identify the exact question and hold the dependent behavior. Keep private files out of commits, reports and fixtures.
- Portal owns P tasks. Relavium owns R5, Catalog owns C5 and StatusTide owns its product. Use [handoffs](../../../docs/roadmap/handoffs.md) to locate the producer, consumer, compatible revisions and evidence. Keep edits within the requested repositories. Respect each repository's instructions.

## 2. Check permissions and prerequisites

Read the current [authorization rows](../../../docs/roadmap/tracking.md#p00), their dated decisions, the task's direct inputs and [additional prerequisites](../../../docs/roadmap/tracking.md#additional-prerequisites). Apply the [scope checks](../../../docs/roadmap/verification.md#development-scope-checks) again if the environment or requested effect changes.

| Work | Evidence and limits |
| --- | --- |
| Isolated individual pilot | Require Accepted P00-08. Each input must be accepted or have a reviewed, reproducible isolated `PASS` covering the exact revision and behavior consumed. Run the [isolation check](../../../docs/runbooks/development-environment.md#isolation-check) before starting services. Use synthetic data, private builds and local substitutes. Disable external callbacks, customer access and publication. |
| Real integration, including vendor sandboxes and connected staging | Before building a real binding or making a call, require Accepted P00-07, the [full review](../../../docs/roadmap/entry-review.md#real-integration), complete task prerequisites and explicit authority for that scope. Check each route, including fallback. A free call still uses a real service. |
| Operational action or release | Check separate authority for infrastructure, publication and live funds. Follow the [release procedure](../../../docs/runbooks/release.md) for candidate review, controlled purchase and public opening. Development alone grants none of these actions. |

Require P00-03 for actual routes, P00-06 for binding financial rules and P00-02 for merchant integration. For missing, stale or contradictory evidence, stop just the affected path. Name the dependency, owner and condition to resume. Continue independent work within scope. Never substitute a fake success for a missing integration.

## 3. Define and implement the smallest complete change

State the outcome, invariant, affected files and consumers, first irreversible effect, failure case and verification plan. When taking a roadmap task, record its assignee and start date under [register rules](../../../docs/roadmap/tracking.md#maintaining-the-register). Proceed with authorized work after the plan.

Inspect the nearest implementation, caller, downstream reader and test. Reproduce a defect before fixing it when possible. For new behavior define an observable example and a refusal or recovery case. Use the [workspace map](../../../docs/project-structure.md) as a proposal until the checkout confirms it.

**When the workspace is still being established.** For [P01-01](../../../docs/roadmap/p01-foundation.md#p01-01-test-the-stack-and-record-the-choices), evaluate the requested [technology candidates](../../../docs/tech-stack.md) in isolation. Record compatibility, failure cases, alternatives and decisions before adoption. Avoid scaffolding unrelated applications. As the workspace becomes operational, use its verified scripts and [environment runbook](../../../docs/runbooks/development-environment.md).

Follow the applicable [standards](../../../docs/standards/README.md). Keep domain logic deterministic, validate unknown inputs, isolate vendor types and enforce ownership on the server. Trace a state change from authorization through durable writes to the result the user sees. Test interruption at the point where a retry could duplicate an effect. Keep test substitutes out of production paths.

Use only the rows relevant to the change. Combine them when one action crosses boundaries.

| Change | Focused check |
| --- | --- |
| New runtime dependency, architecture or policy | Apply [engineering boundaries](../../../docs/standards/engineering.md) and [record the decision](../portal-write-decision/SKILL.md) before adoption. Keep proposals and disputed defaults out of binding behavior. |
| Interface, event or migration | Use [contract change](../portal-contract-change/SKILL.md). Check old and current readers. For persistence, test write order, restart and rollback on the selected storage in isolation. |
| Account, device, staff or tenant | Check [access](../portal-review-access/SKILL.md) at the service boundary, including revocation, an unrelated owner and redacted audit evidence. |
| Catalog or model publication | Check [Catalog](../portal-review-catalog/SKILL.md) revisions, stale approvals, withdrawal and agreement between Portal, CLI and gateway. Preserve unrelated providers. |
| Inference or spending | Check [gateway](../portal-review-gateway/SKILL.md) admission, cancellation and settlement. Keep logical operations separate from attempts. While execution is uncertain, allow status lookup only. Require [replacement evidence and renewed admission](../../../docs/reference/inference.md#identifiers-and-states) for a new attempt. |
| Subscription, funding or metering | Check [money](../portal-review-money/SKILL.md) with independent amounts, a controlled clock, duplicate delivery and concurrent reservations. Apply [F14 and F17](../../../docs/roadmap/verification.md#approved-product-amendments) where relevant. |
| Portal or admin interface | Check [UI](../portal-review-ui/SKILL.md) in English and Turkish, including keyboard use, narrow layouts, pending states and consent. Verify the server result after reload. |

## 4. Prove the result and update the record

1. Select checks from the [test matrix](../../../docs/standards/testing.md). Use actual repository commands for formatting, lint, types, tests and builds as applicable. Exercise affected consumers, including older supported revisions. Correct regressions and rerun affected checks. Explain any unavailable check and its impact.
2. Inspect the final changes, including new files, against the task and [review standard](../../../docs/standards/review-and-delivery.md). Check failure and recovery, privacy, migration order and unintended edits. Distinguish self-review from required independent review.
3. Update the canonical contract, examples, runbook or decision alongside changed behavior. For changed dependencies update the owning plan, register and handoffs together. Use [portal-verify](../portal-verify/SKILL.md) for the applicable checks.
4. Link dated, redacted [evidence](../../../docs/templates/evidence.md) from the task. Give each check and environment one verdict of `PASS`, `FAIL`, `BLOCKED` or `NOT RUN`. Separate isolated results from staged and live outcomes. Keep a partial task **In progress** or **Blocked**. Use **Review** for work awaiting review. Mark **Accepted** only with all prerequisites and acceptance evidence satisfied. Update current work only when the operating phase changes.

## 5. Improve this workflow as Portal evolves

Before handing off each implementation, compare these instructions with what actually worked. Check for newly established tooling, changed ownership, stale guidance or a review finding that exposed a missing check.

When verified evidence changes how future tasks should run, make the smallest relevant improvement in the same change. Follow the [maintenance and regression checks](references/workflow-checks.md). Replace obsolete instructions, keep project facts in their authoritative homes and preserve the original approval boundaries. If the evidence is inconclusive, record the open question with the task. Leave the skill unchanged when the procedure still fits.

## 6. Hand off for review

Report the observable result, touched areas, actual checks, gaps and next safe action in the user's language. If the workflow changed, mention the observed problem, correction and check. For a non-trivial handoff, adapt the [change review template](../../../docs/templates/change-review.md) into a short prompt identifying the task, diff or files, critical invariant, failure to reproduce and evidence to inspect. Keep it local unless sharing was requested. Follow the requested Git scope. This workflow supplies no permission to commit, push, open a pull request or deploy.
