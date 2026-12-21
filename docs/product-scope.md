# Product boundaries and journeys

**Product Phase 2 · Build Phase 5 · 2026-12-19 · Design baseline**

The [product record](analysis/private/product-decisions.md) sets commercial scope. [Delivery checkpoints](roadmap/README.md#release-boundaries) identify when each audience may use the product. These journeys identify the observable result and the team that proves it.

## Relavium Access

**Owner decision · 2026-12-21.** Use **Relavium Access** in English and Turkish for the service that lets customers choose a model and send selected calls through Relavium. Keep **Relavium** as the official provider name and **Managed inference** as the engineering term. Portal and Admin remain distinct workspaces. The development previews display the product name in the header and localized page title. Preserve the static HTML origin titles used by the [receiver](../infra/hetzner/test-deploy/receive.py). The name grants no access, changes no identifier or price and implies no automatic switch from a personal key. Workflows and history remain local. See the [CLI handoff](roadmap/handoffs.md#cli-contract-ownership).

## Journeys

| Journey | Starting condition | Outcome and recovery | Verification |
| --- | --- | --- | --- |
| Check service health | A visitor cannot sign in or a Managed call is slow | Open `status.relavium.ai` independently. Check affected components, freshness and updates. A public notice cannot confirm the outcome of a personal request. | [UptimeFinch checks](roadmap/verification.md#uptimefinch-acceptance) |
| Keep working locally | A direct connection exists | Account services may be unavailable. The user keeps local files and direct credentials. | [R5-13](../../Relavium/docs/roadmap/phases/phase-5-managed-inference.md#r5-13-qualify-the-integrated-cli) |
| First Managed response | A new customer opens the portal | Offer setup in English or Turkish. Preserve all menus. Approve the CLI separately. A skipped pick spends nothing. Show the dashboard after success. [F17](roadmap/verification.md#f17-included-dispatch) starts the short clock independently on the first included send. | [Cases 1–3](roadmap/verification.md#connection-usage-payment-and-publication) |
| Continue at a limit | A window is exhausted | Explain reset and eligible funding. Stop safely when no source covers the call. Respect explicit return from BYOK. | [Cases 13–17](roadmap/verification.md#access-corrections-and-spending) |
| Pay or change plan | Customer confirms a dated quote | Show pending, confirmed or failed state. Match plan and usage in the CLI. Use one economic transfer on upgrade. | [Lifecycle plan](roadmap/p07-subscription-lifecycle.md) |
| Reconsider a refund | A voluntary subscription refund is pending | Keep the request open or withdraw it to restore the original paid plan. Require separate consent to purchase a new plan. | [F14](roadmap/verification.md#f14-refund-withdrawal) |
| Seek help | Customer has a payment or usage question | Link only owned records. Support may share a preview. Confirmation and refund authorization are separate. | [Operations](roadmap/p08-operations.md) |
| Publish a model | Catalog delivers a candidate | Customer visibility follows approval and qualification. Technical withdrawal prevents new spend. | [Publication](roadmap/p03-model-publication.md) |
| Manage a team | Organization administrator assigns seats | Use shared funds within the administrator's limits. Preserve personal accounts on removal. | [Team](roadmap/p11-teams.md) |
| Operate Enterprise | Contract and service level exist | Enforce membership, billing context, support scope and approved credit. Preserve independent BYOK. | [Enterprise](roadmap/p12-enterprise.md) |

The public pilot includes real payments. Organization sales follow separate acceptance. Self-hosting, execution of customer agents in Portal, automatic advertising imports and unconditional uptime guarantees are outside the pilot. See [deferred decisions](roadmap/p13-deferred.md).
