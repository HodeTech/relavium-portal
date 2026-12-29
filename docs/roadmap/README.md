# Relavium Portal development roadmap

**Product Phase 2 · Build Phase 5 · Planning baseline 2026-12-19**

[Task register](tracking.md) · [Decision coverage](decisions.md) · [Cross-repository handoffs](handoffs.md) · [Pilot verification](verification.md) · [Isolated UAT · 2026-12-28](uat-2026-12-28/report.md) · [Portal UX review · 2026-12-29](ux-2026-12-29/README.md)

This is the coordination point for Managed inference. The first public milestone is an individual connecting the CLI to `portal.relavium.ai`, choosing a model, running locally and seeing the same usage and purchase rights on every device. Local BYOK works without a Relavium account. The first commercial release adds Team and Enterprise.

**Current boundary.** [Option A](../decisions/0007-isolated-development.md) authorizes isolated development of the individual pilot. The [P09 merge](p09-evidence.md#pr-10-merge-verification) completes the five isolated campaign deliveries. Use the [P10 input review](p09-evidence.md#p10-input-review) to prepare model comparisons and load simulations. [Real qualification](p10-pilot-release.md#work-and-acceptance) requires P00-07 and the applicable technical inputs. Earlier phase evidence is in the [documentation index](../README.md). Track the [R5-00 handoff](p00-reconciliation.md) and [remaining P01 inputs](p01-evidence.md#remaining-p01-acceptance) in parallel. The project owner handles [company formation, merchant agreement and provider permissions](entry-review.md#owner-checkpoints) in parallel. [UptimeFinch](handoffs.md#uptimefinch-in-parallel) follows its own HodeTech roadmap. No actual integration, purchase, deployment or launch follows from this authorization.

[Current work](current.md) · [Review actions](review-actions.md) · [Technical references](../reference/README.md) · [Development standards](../standards/README.md)

## How to use this plan

1. Read the [product decisions](../analysis/private/product-decisions.md) for the rules and [pilot review](../pilot-launch-review.md) for proposed implementation choices. [Decision coverage](decisions.md) locates work for questions 1–136, including open items.
2. Find the task in the [register](tracking.md). Follow its link to the owning repository for scope and required evidence. Record status, blockers and acceptance once, here in Portal. Use the same IDs in reviews in every repository.
3. Check [handoffs](handoffs.md) when a change crosses a repository boundary. Use [verification](verification.md) to assess a particular release candidate. Passing a local phase alone cannot authorize release.

## Release boundaries

| Checkpoint | Evidence required to proceed |
| --- | --- |
| Isolated development · [P00-08](p00-entry-conditions.md#p00-08-authorize-isolated-development) | Dated [scope decision](../decisions/0007-isolated-development.md), technical inputs and [isolation checks](entry-review.md#isolated-development). Use private examples and local service substitutes only. |
| Real integration · [P00-07](p00-entry-conditions.md#p00-07-check-product-phase-1-and-r1) | Product Phase 1 shipped and field-tested, R1 satisfied, unresolved contract conflicts addressed and explicit authority for the intended real integration. Applies before the first real binding, including external sandboxes. |
| First integrated run · [P05-07](p05-inference-gateway.md#p05-07-prove-the-first-managed-run) | The [Portal substitute](p05-evidence.md#client-handoff) passed. Obtain the installed CLI under R5-13. For full acceptance after P00-07 a real client can select a permitted Free model, finish or interrupt a request, reconcile usage and continue locally. This is an internal demonstration. |
| Candidate review · [P10-04](p10-pilot-release.md#p10-04-verify-the-full-candidate) | Match the client, Catalog, gateway, account, payments, published terms and [UptimeFinch evidence](verification.md#uptimefinch-acceptance). Require all 48 walkthrough results, failure tests, recovery evidence and review sign-offs. |
| Live verification · [P10-05](p10-pilot-release.md#p10-05-authorize-and-verify-live-checkout) | Obtain separate authority and reconcile a controlled purchase before opening sales. |
| M6 · [P10-06](p10-pilot-release.md#p10-06-open-the-public-pilot) | Public, immediate registration with Free, One, Plus, Pro, Ultra and Max. Include real subscriptions, prepaid usage, customer and admin tools, promotions, support and EN/TR. The $500 monthly Free target triggers review while access stays open. |
| Operating review · [P10-07](p10-pilot-release.md#p10-07-review-the-first-operating-period) | Compare actual provider, settlement, campaign, support and incident records before starting organization work. |
| First commercial release · [P12-07](p12-enterprise.md#p12-07-accept-the-first-commercial-release) | Accept individual, mixed-seat Team and Enterprise workflows, including separate billing owners and the 200–300 member exercise. |

The register contains **116 tasks** across the three Managed repositories. UptimeFinch product work stays in its own project. Its integration is covered by the existing Portal tasks. M6 depends on **96** including the release decision itself. The first commercial release adds 15 including the operating review and organization support in Relavium. Desktop and VS Code qualification have their own release decisions. The remaining three tasks are deferred reviews. These counts describe scope, not effort.

## Phase map

| Scope | Owning plan | Outcome | Tasks |
| --- | --- | --- | ---: |
| P00 | [Scope and entry conditions](p00-entry-conditions.md) | Open isolated development and collect separate evidence for real integration. | [8](tracking.md#p00) |
| P01 | [Portal foundation and shared contracts](p01-foundation.md) | Test the stack, version contracts, prepare UptimeFinch fixtures and separate releases. | [6](tracking.md#p01) |
| P02 | [Accounts, devices and staff access](p02-accounts.md) | Connect an account, authorize a device and separate staff privileges. | [5](tracking.md#p02) |
| P03 | [Managed model publication](p03-model-publication.md) | Review only Relavium candidates and publish one approved inventory. | [6](tracking.md#p03) |
| P04 | [Money, usage and entitlements](p04-usage-ledger.md) | Reserve usage once, settle actual cost and explain every balance change. | [8](tracking.md#p04) |
| P05 | [Inference gateway and request safety](p05-inference-gateway.md) | Deliver a Managed stream while the engine continues to run locally. | [7](tracking.md#p05) |
| P06 | [Checkout, payment events and purchases](p06-checkout.md) | Activate plans and prepaid purchases from verified payment events. | [7](tracking.md#p06) |
| P07 | [Plan changes, renewals and refunds](p07-subscription-lifecycle.md) | Transfer value safely and reconcile retries, refunds and corrections. | [7](tracking.md#p07) |
| P08 | [Customer experience, operations and support](p08-operations.md) | Deliver reporting, staff tools, support and accessible EN/TR status links. | [6](tracking.md#p08) |
| P09 | [Promotions and contribution reporting](p09-campaigns.md) | Apply campaign limits and report contribution after attributable costs. | [5](tracking.md#p09) |
| P10 | [Public individual pilot and M6](p10-pilot-release.md) | Verify three Managed releases and the independent UptimeFinch integration, open the paid pilot and review operation. | [7](tracking.md#p10) |
| P11 | [Organizations and Team Managed](p11-teams.md) | Assign mixed seats and enforce organization spending authority. | [5](tracking.md#p11) |
| P12 | [Enterprise and first commercial release](p12-enterprise.md) | Prove licensing, prepaid funding, credit, support and the full commercial experience. | [8](tracking.md#p12) |
| P13 | [Deferred decisions and future boundaries](p13-deferred.md) | Keep unresolved guarantees, integrations and future execution separate. | [3](tracking.md#p13) |
| R5 | [Managed inference in Relavium](../../../Relavium/docs/roadmap/phases/phase-5-managed-inference.md) | Connect local hosts, select a model and prove safe return to BYOK. | [18](tracking.md#r5) |
| C5 | [The official Relavium provider](../../../relavium-catalog/docs/roadmap/phase-5-managed-inference.md) | Publish the official provider compatibly and display the approved view. | [10](tracking.md#c5) |

## Sequencing

The numbers group related work. Schedule against **task dependencies**. Waiting for entire phases in numerical order would stall publication and gateway testing.

The diagram summarizes the [register](tracking.md). Technical tasks can consume isolated inputs. Apply [the real integration conditions](tracking.md#additional-prerequisites) before the first external connection, even when the branches meet later at candidate review.

```mermaid
flowchart TD
    Owner["P00-01 to 03 · Company, merchant, providers"] --> Controls["P00-04 and 06 · Processing and finance"]
    Legacy["P00-05 · Contract review"] --> Controls
    Legacy --> Alignment["R5-00 · Resolve product conflicts"]
    Controls --> Entry["P00-07 · Real integration approval"]
    Alignment --> Entry
    Product["Product Phase 1 · Shipped and field-tested"] --> Entry
    Isolated["P00-08 · Isolated work"] --> Foundations["P01 · Portal contracts and foundations"]
    Isolated --> ClientBase["R5-01 · Client examples"]
    ClientBase --> Reader["R5-02 · Official reader"]
    Isolated --> Baseline["C5-01 · Existing readers"]
    Baseline --> Candidates["C5-06 · Technical candidates"]
    Reader --> Candidates
    Foundations --> Candidates
    Foundations --> Account["P02 and P04 · Accounts and usage"]
    Candidates --> Offers["P03-05 · Approved offers"]
    Account --> Offers
    Account --> Payments["P06 and P07 · Payments and reconciliation"]
    Offers --> Gateway["P05-03 · Gateway streaming"]
    Gateway --> Usage["P05-06 · Measured costs"]
    Usage --> Payments
    Gateway --> Client["R5-13 · Integrated CLI tests"]
    Client --> Run["P05-07 · First Managed run"]
    Usage --> Run
    Offers --> Catalog["C5-10 · Catalog evidence"]
    Run --> Review["P10-04 · Joint candidate review"]
    Entry --> Review
    Catalog --> Review
    Client --> CLI["R5-14 · CLI evidence"]
    CLI --> Review
    Payments --> Operations["P08 and P09 · Operations and campaigns"]
    Operations --> Review
    Foundations --> Signals["Portal status fixtures and signals"]
    Gateway --> Signals
    Signals --> Joint["P10-02/03 · Measurement and outage drills"]
    External["UptimeFinch · Parallel product"] -.->|Candidate evidence| Joint
    Joint --> Review
    Review --> Live["P10-05 · Authorized live check"]
    Live --> Pilot["P10-06 · Public pilot"]
    Pilot --> Results["P10-07 · Operating review"]
    Results --> Orgs["P11, R5-17 and P12 · Commercial release"]
```

- **In parallel with development**, gather seller, payment and upstream evidence. Review the old [Phase 5 responsibilities](handoffs.md#previous-phase-5-work) and resolve material differences before implementing disputed defaults.
- **Under P00-08**, Portal can qualify its stack, Relavium can document the client boundary and Catalog can freeze compatibility examples in parallel. Agree on the reader and service examples before relying on a live service.
- **Build one complete path first.** Start accounts, price rules and candidate review as soon as their inputs exist. [P04-01](p04-usage-ledger.md#p04-01-version-the-price-basis) supplies prices to [P03-03](p03-model-publication.md#p03-03-qualify-deployments-across-families). Publish eligible offers at [P03-05](p03-model-publication.md#p03-05-apply-eligibility-and-recommendations) to unblock the CLI and gateway. Only then compare all readers and admission at [P03-06](p03-model-publication.md#p03-06-compare-public-and-account-results).
- **In parallel**, checkout can begin from account and ledger primitives. Simulate the event history first. Repeat against approved integrations after P00-07. Support, reporting and promotions converge at the full candidate review.
- **After operating review**, organization contexts unblock separate Team and Enterprise work. Evaluate [later UptimeFinch options](../reference/uptimefinch.md#pilot-experience) with the organization owners, including public charts and scoped notifications. Do not make unresolved gateway service credits, advertising imports or cloud execution prerequisites for the individual pilot.

## Repository boundaries

[HodeTech/UptimeFinch](https://github.com/HodeTech/UptimeFinch) owns the independent public page, checks and notification infrastructure. For the [integration brief](../../../UptimeFinch/docs/integrations/relavium.md), use a sibling checkout named `UptimeFinch`. Test both sides independently through P08. P10 brings the evidence together. A failed public status check requires a release decision and has no runtime authority over Portal.

Portal owns the customer application, admin, API, gateway, workers and commercial records under the [domain and deployment plan](../analysis/private/product-decisions.md#deployment-and-architecture-context). Validate technology candidates and the proposed Hetzner layout through P01 and P10. Model family breadth is agreed under [question 88](../analysis/private/product-decisions.md#88-pilot-managed-model-catalog). Each version and route still needs permission, a known price and qualification.

Links to [Relavium](../../../Relavium/docs/roadmap/phases/phase-5-managed-inference.md) and [Catalog](../../../relavium-catalog/docs/roadmap/phase-5-managed-inference.md) assume sibling checkouts named `Relavium`, `relavium-catalog` and `relavium-portal`. For web review after publication, open the [Relavium plan on development](https://github.com/HodeTech/Relavium/blob/development/docs/roadmap/phases/phase-5-managed-inference.md) or the [Catalog plan on development](https://github.com/HodeTech/relavium-catalog/blob/development/docs/roadmap/phase-5-managed-inference.md) and search for the task ID. Use immutable revision links for actual acceptance evidence.
