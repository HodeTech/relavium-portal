# Development and integration decisions

**Product Phase 2 · Build Phase 5 · 2026-12-19 · Design baseline**

Read the [register](tracking.md#p00) for status. Match the requested work to its environment and effects before starting. Record evidence for each environment separately.

## Isolated development

[P00-08](p00-entry-conditions.md#p00-08-authorize-isolated-development) records the owner's [Option A](../decisions/0007-isolated-development.md) dated 2026-12-19. It covers the individual pilot, private contract examples and tests across the three repositories. It allows the work to begin. It supplies no test result.

1. Check the Accepted P00-08 record, the task and its technical inputs. Work locally or in controlled CI. Use synthetic accounts, disposable stores, a test clock, fake credentials and local mail, identity, inference, checkout and status services. Block outbound service paths and external callbacks. Keep test artifacts private.
2. For each direct dependency require acceptance or a reviewed, reproducible `PASS` for the exact isolated inputs consumed. Record scope, revision, reviewer, expected and observed behavior, remaining evidence, owner and repeat point on the producing row. A partial result can feed only matching isolated work. Keep the row open if any full criterion is missing. Hold a missing technical input.
3. Keep disputed commercial rules behind explicit test cases. A fixture cannot settle a rate or change customer rights. Before building a binding rule require its decision, including P00-05/R5-00 for shared conflicts and P00-06 for financial cases.
4. Stop before adding real service bindings, importing real data, using external credentials or publishing anything. A vendor sandbox, a private staging deployment connected to a real service and a Free request using a provider key all cross this boundary. If isolation fails, stop and review any exposure before rerunning.

## Owner checkpoints

Start all three workstreams now. The targets below are scheduling recommendations. Use the **earliest** affected integration as the deadline when streams overlap. The owner can obtain terms and identify gaps while engineering works on local examples.

| Project owner delivery | Target for planning | First dependency and effect of a delay |
| --- | --- | --- |
| Company and seller scope · P00-01 | Aim for the end of P01 or earlier if an agreement needs the entity first. | Confirm the signing entity and markets before relying on either agreement. Missing scope holds P00-04 data controls and P00-06 financial sign-off. P06-02 billing profiles and P06-07 documents stay synthetic. |
| Written permissions for initial model routes · P00-03 | Seek terms in P01. Have the initial provider, model, region and fallback list ready before real P03-03 qualification. | Holds P00-04 and actual P03-03 to P03-06 offers, P05-01 through P05-07 dispatch and reconciliation, P10-01 recommendations and P10-02 measurements. Exclude every unapproved route, including fallback. Prioritize the [P10-01 minimum](p10-pilot-release.md#p10-01-qualify-model-recommendations) of three distinct eligible Free offers from multiple providers and three common paid recommendations. Other candidates can qualify later. |
| Signed merchant agreement and capability matrix · P00-02 | Resolve terms while P02 and P03 proceed, before P00-06 and the first binding P04-01 pricing decision. P06 can overlap P05. | Holds P00-06, actual P06-01 sandbox binding, P06-03 to P06-07 transactions, P07 lifecycle validation and the P10-05 controlled purchase. A local event replay can proceed. |

**Suggested schedule.** Review progress at the end of P01. If P02 uses only local identity and mail, aim to have the initial commercial package ready by the end of P02 so that reviewers can resolve discrepancies before real P03-03 work or binding P04-01 pricing. Keep signed documents outside Git and link only restricted references.

**Shared deadline.** All three workstreams converge at P00-07. Whichever real integration comes first requires all three inputs and the remaining checks below. For example, an external identity integration during P02 brings the review forward. Retaining the local substitute allows P02 development to continue. A delay holds real integration, P10-04, P10-05, P10-06 and downstream releases.

## Real integration

Use the following checklist for [P00-07](p00-entry-conditions.md#p00-07-check-product-phase-1-and-r1). Evaluate every prerequisite in full before implementing a real integration. Recheck actual scope and validity at each use.

| Review input | Evidence to inspect | Hold condition |
| --- | --- | --- |
| [P00-01](p00-entry-conditions.md#p00-01-confirm-seller-and-territory-coverage) · seller | Responsible entity and market-specific contracting, invoicing, payout, refund and support responsibilities | Unknown seller, unresolved market or incompatible agreement |
| [P00-02](p00-entry-conditions.md#p00-02-secure-one-payment-agreement) · merchant | Signed agreement reference, charge and dispute ownership, explicit capability dispositions for every pilot benefit | Unconfirmed commercial scope, renewal, recharge, refund, non-expiring balance or grant |
| [P00-03](p00-entry-conditions.md#p00-03-qualify-provider-rights) · inference rights | [Deployment records](../reference/integration-evidence.md) covering the initial intended routes, limits, regions and fallback | Missing evidence on a proposed active route. Keep other unqualified candidates outside the active set. |
| [P00-04](p00-entry-conditions.md#p00-04-document-data-and-operating-controls) · processing | DPA, public sub-processor list, purpose, transfer and retention decisions, notices, abuse and incident contacts, [SOC 2 Type II controls plan](../reference/integration-evidence.md#enterprise-release-evidence) | Unknown data path, prohibited use or inaccurate disclosure |
| [P00-05](p00-entry-conditions.md#p00-05-reconcile-existing-contracts-and-decisions) and [R5-00](../../../Relavium/docs/roadmap/phases/phase-5-managed-inference.md#r5-00-reconcile-product-decisions) · shared contracts | Dated resolution of legacy clauses, named contract owners, accepted amendments, [K6 operating limits](p00-reconciliation.md#owner-direction-for-r5-00) and client impact | An unresolved conflict, missing owner or proposed ADR used as an exception |
| [P00-06](p00-entry-conditions.md#p00-06-settle-financial-edge-cases) · money | Signed [checkout comparisons](verification.md#checkout-financial-checks) and [K1–K5 examples](verification.md#individual-pilot-policy-checks) covering [first included dispatch](../reference/money-and-entitlements.md#five-hour-boundary), [refund withdrawal and restoration](../reference/commerce.md#subscription-refund-review), timestamps, month-end, partial use, annual and discounted upgrades, fractional values, concurrent reservations and processor terms | Missing calculation evidence, unresolved financial rules or disagreement with the approved F14 or F17 cases |
| Product Phase 1 | [Relavium milestones](../../../Relavium/docs/roadmap/README.md), released versions and field evidence for phases 0–4 | A roadmap target, package build or single host result presented as full delivery |
| Real integration authority | Dated owner decision naming the allowed integrations, environment, data and residual restrictions | Missing approval or only P00-08 supplied |

## Walkthrough for the decision owner

- Check the same entity, market and deployment across agreements. A supported payment feature alone establishes no product approval.
- Link approved commercial terms to [product decisions](../analysis/private/product-decisions.md). Keep examples, supplier estimates and the open SLA credit question distinct. A missing decision on a deferred feature does not block the individual pilot.
- Record a separate [verdict](../templates/evidence.md#verdicts) on each mandatory input, revision, reviewer, date and permitted scope using the [evidence template](../templates/evidence.md). Preserve the reason for every hold and the exact evidence needed to resolve it.
- Require `PASS` on every mandatory input and an **Accepted** P00-07 row with the dated decision. Missing or stale evidence holds the affected real work. Recheck changed routes, terms and dependent results. Continue properly isolated work under P00-08.
- Repeat integration checks with approved services and controlled data before [P10-04](p10-pilot-release.md#p10-04-verify-the-full-candidate). Keep live funds disabled until the separately authorized P10-05 purchase. P10-06 decides public access after reconciliation. No checkpoint implies a service guarantee.
