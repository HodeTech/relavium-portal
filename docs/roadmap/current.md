# Current development position

**Product Phase 2 · Build Phase 5 · 2026-12-22**

[Option A](../decisions/0007-isolated-development.md) authorizes isolated development of the individual pilot. The [workspace](../project-structure.md) now supports private builds and local rehearsals. Commercial permissions, real integrations and release remain separate.

## Where to resume

Start with the [PR 2 merge verification](p02-evidence.md#pr-2-merge-verification) and [remaining integration checks](tracking.md#p02). The account, onboarding, device, session and staff journeys use synthetic inputs. [Team and Enterprise examples](p02-evidence.md#personal-context-and-organization-design-review) remain design studies for P11 and P12.

1. **[P00-05](p00-reconciliation.md) is accepted as a reviewed change list.** Relavium owns the shared R5-00 amendments. Preserve the historical ADRs until their owner accepts the changes.
2. **[P03 private publication](p03-evidence.md) covers the six isolated paths.** Use the same offline feeds for regression. The official client and publisher deployments and external routes remain open. The static previews do not serve the private workspaces.
3. **Continue [P04-01](p04-usage-ledger.md#p04-01-version-the-price-basis) in isolation.** Extend the versioned synthetic examples to the full ledger and window cases. Keep binding prices behind P00-06. Follow the [register](tracking.md#p04) for the funding and window prerequisites.

## Operational and client follow-up

- **Relavium compatibility.** When the MVP ships, [qualify the released client](handoffs.md#resume-after-the-relavium-mvp) for R5-01 and P01-03. Repeat the P01-04 review and storage checks immediately after P01-03 acceptance. Reassess P01-06 when P01-04 and P01-05 are accepted.
- **Helsinki test · P01-05.** Master `cfd2c51` produced a [verified static pair](p02-evidence.md#pr-2-preview-digests). The [last host check](p01-evidence.md#helsinki-receiver-and-owner-probe) recorded `1143552`. Keep readiness at `probe`. Check the served files and follow the [owner dispatch procedure](../runbooks/helsinki-preview.md#publish-to-helsinki-test) for any publication. The private account flows remain local.

The owner can pursue company formation, merchant acceptance and written provider rights in parallel using the [owner checkpoints](entry-review.md#owner-checkpoints). Verify [F14 and F17](verification.md#approved-product-amendments) and resolve the remaining financial cases at P00-06. Leave [open decisions](../decisions/README.md) open until reviewed.

Apply the [real integration checklist](entry-review.md#real-integration) before building any real binding. [P00-07](p00-entry-conditions.md#p00-07-check-product-phase-1-and-r1) requires its own evidence and decision. Follow P10-04, P10-05 and P10-06 for candidate review, controlled purchase and public release.

## Parallel HodeMail work

[ADR-0013](../decisions/0013-hodemail.md) selects HodeMail for all email. Keep [P02 capture](p02-evidence.md#hodemail-preparation) local. Review the [proposed templates](handoffs.md#hodemail-in-parallel) for sign-in, recovery, device notices and renewal amounts before qualification. Inbound support and campaigns require separate capabilities.

## Parallel UptimeFinch work

The owner selected [UptimeFinch](../decisions/0006-uptimefinch.md) for `status.relavium.ai`. Compare the [handoff](handoffs.md#uptimefinch-in-parallel) and use a local receiver during isolated development. No UptimeFinch release is required for P00-07 or P05-07. Collect paired evidence in P10 before relying on the public status path.

## Handoff after a session

Keep task state in the [register](tracking.md) alone. Link the last checked revision, unfinished steps, open questions, outcome and next safe action. Read the [review checks](review-actions.md) and the [candidate plan](verification.md) when assessing delivery. Update this page when the operating phase changes, without duplicating task status.
