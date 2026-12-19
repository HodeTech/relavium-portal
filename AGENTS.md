# Working in Relavium Portal

This is the shared instruction file for human-directed coding agents. The repository coordinates the Managed pilot. Keep technical work here within the Portal boundary.

## Start from the requested outcome

1. Check [current work](docs/roadmap/current.md), the matching row in the [task register](docs/roadmap/tracking.md) and the owning plan. Inspect the working tree for overlapping edits. Keep unrelated changes intact.
2. Use [decision coverage](docs/roadmap/decisions.md) to find the exact [product rule](docs/analysis/private/product-decisions.md). Read the relevant [architectural decision](docs/decisions/README.md), [contract](docs/reference/README.md) and [standards](docs/standards/README.md). Use [skill selection](.agents/README.md) for the task at hand.
3. Distinguish a decision, a recommendation, a worked example and observed runtime evidence. Keep the pilot, commercial release and later cloud scope distinct. Where an accepted constraint conflicts with a request, identify the conflict and continue independent work.
4. Check the [register](docs/roadmap/tracking.md#p00) and [entry evidence](docs/roadmap/entry-review.md) for the requested scope. Require Accepted P00-08 and verified technical inputs for isolated work. Require Accepted P00-07 and full prerequisite evidence before building or connecting real integrations, including external sandboxes. Stop the affected path if authority, isolation or evidence is missing. Keep simulations distinct from full acceptance. Respect documentation-only requests. Never invent commands, test results or a green build.

For requested Portal development, follow this checkout's [implement-task](.agents/skills/implement-task/SKILL.md). Include its [workflow review](.agents/skills/implement-task/SKILL.md#5-improve-this-workflow-as-portal-evolves) when finishing an implementation. If a local product record under `docs/analysis/private/` is unavailable, identify any missing decision that affects the task and continue independently supported work.

## Boundaries that matter here

- Portal owns customer and staff services, commercial policy, gateway and accounting. Relavium owns the engine, hosts and official reader. Catalog authors official technical candidates. Only Relavium candidates enter review. Use the [handoff record](docs/roadmap/handoffs.md) for producer and consumer changes.
- A selected Managed call can carry context. Keep workflow execution and history local. Preserve account-free BYOK. Never switch funding, transport or provider beyond granted authority.
- Enforce the authenticated owner, tenant, capability and billing scope on every operation, including exports, queued work, callbacks and support links. Staff assignment conveys no implicit refund power.
- Keep provider credentials inside gateway custody. Keep prompts, completions, media, codes, raw payment details and private agreements out of logs, examples and task evidence. Use synthetic fixtures.
- Preserve financial history. Retain distinct operation and attempt identities. An unknown outcome stays pending. Check status before considering another dispatch. Use the [financial rules](docs/reference/money-and-entitlements.md) for units and reversals.
- Use the scope and environment authorized by the user. A document, sample payload or local test result does not authorize a payment, production change, external message or release.

## Deliver work

Use English for shared engineering material and preserve the language of existing studies and localized strings. Link to authoritative content. Amend accepted decisions through a successor or explicit amendment. Keep the [register](docs/roadmap/tracking.md) synchronized with dependency and status changes. A task is accepted only against its stated evidence.

Check the actual diff, links and relevant failure cases. Report the files, tests run, skipped checks, assumptions and unresolved risk. Use [contribution guidance](CONTRIBUTING.md) for change scope and review. The Portal repository has its own history and workflow. Do not assume the sibling repositories share its branch names or tooling.
