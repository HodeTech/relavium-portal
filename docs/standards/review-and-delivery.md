# Review and delivery

**Product Phase 2 · Build Phase 5 · 2026-12-19 · Design baseline**

## Before implementation

Confirm [scope authorization](../roadmap/entry-review.md), prerequisite evidence and the owning repository. State which inputs are synthetic, where external effects are prevented and which checks need repetition. State the behavior change, protected invariant, applicable contracts, migration or release order and stop condition. A decision about the stack, cost policy or shared trust boundary deserves an ADR before consumers rely on it. Keep the technical scope proportional to the task.

## Review sequence

1. Compare the diff with the product rule and the task exit. Identify unrelated changes and hidden changes to behavior.
2. Trace the normal path and one interrupted path end to end. Check identities, financial effects, data exposure, retry ownership and restoration.
3. Review the tests independently. Look for assertions that can pass when the effect is missing, duplicated or assigned to the wrong owner. Verify supported older consumers and rollback.
4. For sensitive changes apply the [private data and authority review](security-and-privacy.md). Separate the implementer's evidence from the independent review result. Record unresolved exposure, owner and next decision.
5. Attach findings by severity, location and impact. A blocking defect prevents the relevant acceptance until resolved or explicitly reconsidered by the responsible authority within applicable constraints.

## Delivery

Scope commits and proposed pull requests by [contribution guidance](../../CONTRIBUTING.md). Use the existing branch strategy of each repository. Record matching revisions when a change crosses repositories. A merge alone cannot certify a release. Follow the [release runbook](../runbooks/release.md) for compatibility and rollback. Keep [task tracking](../roadmap/tracking.md) current without altering another contributor's unrelated work.
