# Contributing to Relavium Portal

Begin with the [current milestone](docs/roadmap/current.md) and the [standards index](docs/standards/README.md). State the customer outcome, task ID, affected repositories and the earliest point at which the change can have a financial or privacy effect.

For a new checkout see [environment preparation](docs/runbooks/development-environment.md). Use the [entry checklist](docs/roadmap/entry-review.md) to distinguish P00-08 isolated work from P00-07 real integration. Declare the environment, simulated services and remaining checks in the change description.

## Before opening a change

- Read the current branch and working tree. Preserve parallel edits. The owner has deferred branch protection. Check repository visibility before any Helsinki dispatch. The delivery workflow requires a private repository. Work on `development` and review a PR into `Master`. A merge runs checks only. Follow [ADR-0011](docs/decisions/0011-portal-test-delivery.md) and the [owner dispatch procedure](docs/runbooks/helsinki-preview.md#publish-to-helsinki-test) for a test publication.
- Scope a review to a coherent behavior. Include necessary consumer fixtures, references, rollout and reversal. Avoid unrelated file regeneration, dependency updates or workbook edits.
- For documentation, check links from the containing document, examples and dependency reachability. For code after authorization, include actual build and test results under the [verification standard](docs/standards/testing.md).
- Use a descriptive Conventional Commit subject scoped to the affected area, such as `docs(billing): clarify refund eligibility`. Include task and decision IDs in the change description. Use [the review template](docs/templates/change-review.md).
- Keep secrets and personal evidence private. See [security reporting](SECURITY.md). Explicit approval for a repository change does not authorize operating a live merchant or publishing a release.

## Review outcome

Report concrete defects with a location, triggering conditions, impact and a way to verify a correction. Attach the result to the register. A change may be ready for review while its release remains blocked. Preserve both facts.
