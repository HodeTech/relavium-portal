# Portal ADR-0011 — Approve a specific Master revision for the Helsinki test

**Accepted for Portal test delivery · 2026-12-21 · Author Codex · Owner HodeTech**

The owner requested a single maintainer, explicit approval for each deployment and a PR from development. The owner delegated the choice of branch model. This decision replaces the earlier test-only independent reviewer and development dispatch policy recorded in [P01 evidence](../roadmap/p01-evidence.md#private-preview-and-cli-follow-up). It leaves [production placement](0010-pilot-production.md), other repositories and release authority unchanged.

## Context

One writer maintains the private repository. The two web clients use synthetic data and share a reversible test release. The owner reviews the source before merge and the running test after publication. A second required person would prevent this workflow. [GitHub dispatch](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/manually-run-a-workflow) requires the workflow to be present on the default branch.

## Decision

1. Develop on `development`. Open a same-repository PR into `Master`. Run CI on PRs and on every push to Master. Review the PR checks, including SonarCloud, and the workflow itself before merging. A merge only creates a candidate.
2. For a test publication, `cemililik` must dispatch on `Master` with the exact current 40-character commit. This is the approval. Require a new dispatch for every attempt. Verify a merged development PR for that commit and successful validation on Master. Reject tags, direct pushes, stale revisions, forks, public visibility and reruns. Restrict the [GitHub environment](https://docs.github.com/en/actions/reference/workflows-and-actions/deployments-and-environments) to the one named branch. Keep the credentials out of builds and PRs.
3. Verify the archive and current revision again before use. Publish just the six checked files under the test identity. Require the [Helsinki checks and recovery procedure](../runbooks/helsinki-preview.md#publish-to-helsinki-test). Never replay a submission to learn its outcome.
4. Record test results against the exact revision and file digests. A later production candidate needs an independent [release decision](../runbooks/release.md), matching verified artifacts and its own environment and identity. Changing the candidate invalidates the earlier test approval. There is no production action in this workflow.

## Test network

[GitHub-hosted runners use changing source addresses](https://docs.github.com/en/actions/reference/runners/github-hosted-runners#ip-addresses). Use [one WireGuard peer](https://docs.github.com/en/actions/how-tos/manage-runners/github-hosted-runners/connect-to-a-private-network/connect-with-wireguard) for the credentialed job. Permit only the private Portal SSH destination. Require a separate restricted SSH key and pinned host key inside the tunnel. Keep builds off the shared production host. Do not grant the public test listener access to Portal. See the [operator procedure](../../infra/hetzner/test-deploy/README.md#portal-private-transport) for cutover, checks and reversal. A tunnel failure stops delivery. There is no direct fallback.

## Alternatives and consequences

| Model | Benefit | Limitation |
| --- | --- | --- |
| Publish directly from development | Fast preview during active work | Can publish code before the PR review and the branch changes while testing. |
| Development PR to test, test PR to Master | Useful when several release lines need a shared staging queue | Adds another merge and drift checks. A changed tree needs retesting. Reconsider if teams need parallel candidates or Master must contain only released code. |
| Development PR to Master with explicit test promotion | One reviewed commit can be tested, reverted and later identified for release without another branch merge | Master can be ahead of the deployed version. Track the active release separately. |

The owner deferred branch protection. The workflow can reject an ineligible release, but a writer can change the workflow itself. Review every change to the workflow and deployment settings. Reassess this trust model before adding writers, changing visibility or authorizing production. Suspend test publication on drift. Revert a policy failure by disabling dispatch and correcting the workflow through a PR. Reverting code does not switch a running release.
