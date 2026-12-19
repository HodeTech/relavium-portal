# The Relavium provider in Catalog

```mermaid
flowchart TD
    Def["Catalog · official Relavium profile and model candidates"]
    Def -->|"Relavium only"| Sync["Portal · classify changes"]
    Sync -->|"New model or technical change"| Review["Portal admin · approval and plan rules"]
    Sync -->|"Display only"| Release
    Review --> Release["One published Relavium inventory"]
    Release --> Public["Public view"]
    Release --> Account["Account view"]
    Public --> Card["Catalog · Relavium provider page"]
    Account --> Portal["Customer portal"]
    Account --> CLI["CLI · Relavium models"]
    CLI -->|"Explicit selection"| Gateway["Managed gateway · authorize and meter"]
    Release --> Gateway
    Gateway --> Upstream["Approved upstream deployment"]
```

**Product Phase 2 · Build Phase 5 · 2026-12-19.** [Decision 90](../analysis/private/product-decisions.md#90-managing-the-relavium-provider)
confirms who manages the provider and its models. The diagram shows a
proposed way to publish one approved list across all surfaces.
The confirmed [synchronization requirement](../analysis/private/product-decisions.md#89-adding-new-managed-models)
applies only to the official **Relavium** entry. Other providers keep their
existing setup, public listings, accounts and release cycles. The portal
does not import their inventories.

Use the [publication plan](../roadmap/p03-model-publication.md) and
[cross-repository handoffs](../roadmap/handoffs.md) to sequence the
reader, publisher and service work. Track acceptance in the
[Portal register](../roadmap/tracking.md).

The [publication contract](../reference/publication.md) owns revision checks and the [official provider decision](../decisions/0002-official-provider.md) records the ownership boundary.

## What the user sees

Offer **Relavium** in the Catalog browser and in the CLI's provider list.
Use **Managed inference** as its description. The provider is Relavium,
the portal is where users manage their account, and the gateway handles
model requests.

1. The user chooses **Relavium** under **Add from catalog**. A compatible
   CLI offers **Sign in to Relavium** using the [same device approval](../analysis/private/product-decisions.md#84-connecting-the-cli)
   as `relavium login`. The user never needs an upstream API key.
2. After approval the CLI shows the connected account and plan. It offers
   the [optional model picker](../analysis/private/product-decisions.md#85-first-managed-model-selection)
   with the [three recommendations](../analysis/private/product-decisions.md#87-recommendations-across-individual-plans).
   Signing in preserves the user's existing BYOK choices.
3. The picker identifies the selected connection, underlying model and
   applicable usage path. A model available through both Relavium and a
   user's own account has two distinct choices. Selecting one never
   authorizes the other. A disconnected session offers sign-in again.

## Where the team makes changes

Edit technical definitions in Catalog. The portal imports them automatically
and keeps them read-only. Administrators approve new offers and manage
commercial terms in the portal. Under [decision 91](../analysis/private/product-decisions.md#91-updates-to-published-relavium-models),
display-only edits publish automatically. Technical changes require approval.

| Owner | What it controls | What crosses the boundary |
| --- | --- | --- |
| `relavium-catalog` | Official name, description, public links and Relavium-specific model identifiers, display names, capabilities, technical limits and lifecycle. | A versioned, verified publication scoped to Relavium. No other provider's change creates a Relavium candidate. |
| `relavium-portal` admin | Review status, effective dates, commercial permission, private upstream mapping, approved rates, Free inclusion, recommendations and suspension. | One immutable release of approved offers derived from the referenced definitions and policy revision. |
| Catalog browser | The public **Relavium** card, model count, list and details. | The public view of that release. Keep drafts, provider costs, routing configuration and user data private. |
| Account API, portal and CLI | Display the same offers with the current user's plan, available allowance and Extra Usage labels. | The release identity plus account-specific access. No per-user data goes to the public Catalog host. |
| Gateway | Resolve an approved offer to a permitted upstream deployment and enforce limits, billing, current authorization and withdrawals. | Usage and settlement records reference the actual offer, release, upstream route and rate. Only the gateway handles upstream credentials. |

Use a stable Relavium offer identity independent of an upstream display
name. The public entry may credit the model developer. The private mapping
retains the exact provider, route, account and upstream model for the
[pricing and execution checks](https://github.com/HodeTech/Relavium/blob/24d8616163df55b98674edd6ec3799467df3ea9a/docs/reference/shared-core/provider-and-model-resolution.md#identity-and-lookup).
An optional technical reference to an upstream record grants no publication
rights. A change to an unrelated listing cannot silently change a user's
model or charges.

## One release for all readers

**Detect and classify.** The Catalog publisher produces a versioned set of
Relavium candidates. Trigger a refresh on publication and check the latest
revision periodically to recover missed notifications. Validate the source,
identity and content before comparing versions. Retrying an identical
revision must not create another review. Publish a display-only correction
against the approved technical settings. If an edit also changes a technical
field, send the revision for review. Keep technical claims in the published
description consistent with the approved settings.

**Review.** Show administrators the current and proposed values for the
specific model and revision, including missing evidence. Recheck the
revision before approval. If the existing limit becomes invalid, enforce
the verified restriction or suspend the affected operation while review
is pending.

**Publish once.** Build the next release from approved definitions and
policy. Check rates, operations, recommendation eligibility and commercial
approval before enabling an offer. Stage it and switch the active revision
in one operation. The public Relavium page and the portal read the same
approved list. A public release never feeds
back into candidate discovery. No second manual Catalog update is required
to publish approved offers.

**Read consistently.** Expose a public, account-free view and a separate
authenticated view against the same active revision. The static Catalog
browser can load the public view from a dedicated same-origin path backed
by the release service. Use it for provider counts, search and detail pages.
Refresh the portal and CLI on sign-in, picker open, plan change and stale
revision responses. While connected, invalidate old views on publication
and periodically recheck the revision. Cached pages may be stale offline.
Show their age and withhold unverified availability claims.

**Check before spending.** The gateway compares the selected offer, active
revision, account permissions and approved rate before each new dispatch.
A stale choice that would change model, cost or payment path requires a
refresh before sending. Respect the [existing fallback controls](../analysis/private/product-decisions.md#37-paid-fallback-for-free-accounts).
A request already admitted settles once against its recorded terms under
[ADR-0188](https://github.com/HodeTech/Relavium/blob/24d8616163df55b98674edd6ec3799467df3ea9a/docs/decisions/0188-model-spend-uses-the-approved-route-and-records-its-basis.md).
A revoked offer stops accepting new requests even if an old screen still
shows it. Keep past charges explainable.

**Operate and recover.** Show the latest source revision, pending candidates,
active release, public and authenticated release IDs, gateway readiness and
last successful comparison in admin. Reconcile the public offer IDs and
technical fields against the active release. Compare plan labels separately.
Alert on unexplained differences. Retain the last verified release through
a failed candidate import. If the gateway cannot confirm current permission
or pricing, pause affected new Managed work and preserve BYOK and account
access. Restore with a newer corrective release that honors all withdrawals.

### Example

Suppose release 12 lists eight Relavium models. A ninth definition is added
under Relavium in Catalog. The portal shows one pending candidate. The
public card and current portal still list eight. After approval, release 13
lists nine in both places. If the ninth model is outside the Free list,
Free users see the [Extra Usage label](../analysis/private/product-decisions.md#36-confirmation-for-models-outside-the-free-list).
A different provider adding a tenth model to its own list changes nothing
in Relavium's release.

## Compatibility and rollout

The [compatibility review](../catalog-audit-2026-12-19.md) found that
`relavium` and the `relavium-` prefix are reserved. Use the proposed
`relavium` identity only in a trusted first-party path. Retain the existing
restrictions on custom definitions, operator files and generic v1 feeds.

| Repository | Future work before launch |
| --- | --- |
| Relavium | Define the official entry contract and fixtures. Recognize it in the provider picker, route sign-in through device approval, and use the planned [ManagedGatewayProvider](https://github.com/HodeTech/Relavium/blob/24d8616163df55b98674edd6ec3799467df3ea9a/docs/reference/shared-core/llm-provider-seam.md). Keep the gateway destination and account flow under client control. Preserve the local engine and provider interface. |
| relavium-catalog | Add the official profile and technical candidates under a compatible, versioned publication. Keep the existing v1 directory and signed setup valid for older readers. Display the approved public view in the browser. |
| relavium-portal | Import only Relavium candidates, manage review and entitlements, publish the shared inventory and enforce the same revision at the gateway. Keep upstream credentials and private tariffs out of Catalog. |

Use `portal.relavium.ai` for account and device approval,
`api.relavium.ai` for account data and `gateway.relavium.ai` for inference.
Public Catalog reads must never receive a device token. Only compatible
clients can activate the first-party connection. Review how the selection
is saved and resumed before introducing any new workflow syntax.

## Pilot acceptance scenarios

- Add a Relavium candidate twice. Verify one pending review, no public
  exposure and no change to the active count until approval.
- Change another provider. Verify no change to the Relavium review queue,
  public model list, effective prices or customer settings.
- Approve a new model. Compare public count, search, detail, portal and
  CLI offers against the same revision. Confirm plan labels against the
  signed-in account and test the gateway's decision.
- Lose a notification or interrupt publication. Recover automatically
  without a partial list or a duplicate approval. Detect an older view.
- Withdraw a model with an open CLI picker and an in-flight stream.
  Block new dispatches, retain the original settlement and remove stale
  recommendations without triggering unauthorized paid fallback.
- Open the previous v1 directory and setup in an older client. Verify
  existing providers still load. Sign in and out with a compatible client
  and verify that direct BYOK connections and keys remain unchanged.

These are proposed acceptance checks. The [compatibility review](../catalog-audit-2026-12-19.md)
covers the current schemas only. No product changes have been deployed.
