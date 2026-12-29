# P10 — Public individual pilot and M6

**Product Phase 2 · Build Phase 5 · Individual pilot · 2026-12-19**

[Roadmap](README.md) · [Status and evidence](tracking.md#p10) · [Verification](verification.md) · [Input review after PR 10](p09-evidence.md#p10-input-review)

Coordinate the release in Portal. The three Managed repositories and the independent [UptimeFinch integration](handoffs.md#uptimefinch-in-parallel) must supply compatible evidence for the same candidate. The internal Free demonstration in P05 never substitutes for an open, paid pilot.

**Product decisions** [1–6](../analysis/private/product-decisions.md#16-product-customers-and-revenue), [73](../analysis/private/product-decisions.md#73-managed-inference-gateway-availability-target), [74](../analysis/private/product-decisions.md#74-model-provider-outages), [78](../analysis/private/product-decisions.md#78-first-pilot-scope), [79](../analysis/private/product-decisions.md#79-first-pilot-access), [80](../analysis/private/product-decisions.md#80-pilot-inference-budget), [81](../analysis/private/product-decisions.md#81-paid-plans-in-the-public-pilot), [82](../analysis/private/product-decisions.md#82-monthly-free-budget-target), [88](../analysis/private/product-decisions.md#88-pilot-managed-model-catalog), [92](../analysis/private/product-decisions.md#92-pilot-admin-portal-scope), [111](../analysis/private/product-decisions.md#111-customer-portal-and-email-languages), [124](../analysis/private/product-decisions.md#124-pilot-promotions).

**For this phase** [Release checklist](../runbooks/release.md) · [Recovery rehearsal](../runbooks/recovery.md) · [Review actions](review-actions.md) · [Decision record](../templates/release.md)

## Work and acceptance

Under [P00-08](entry-review.md#isolated-development), prepare scripts, synthetic load, failure drills and a mock candidate review only. Before any real qualification, including P10-01 and P10-02, verify [P00-07](entry-review.md#real-integration). Collect fresh observations on approved routes, environments and the independent status path. Keep fixture measurements out of capacity, cost and release conclusions.

### P10-01 Qualify model recommendations

**Depends on** [P05-07](p05-inference-gateway.md#p05-07-prove-the-first-managed-run), [C5-10](../../../relavium-catalog/docs/roadmap/phase-5-managed-inference.md#c5-10-return-catalog-release-evidence).

Run the proposed bilingual evaluation on permitted deployments. Compare first-token time, completed task cost including retries, tool correctness and task success. Check permissions and denominators again. Confirm the Free set, all paid offers and two recommendation sets.

**Acceptance.** Attach the per-family results and all dispositions. Cover at least three distinct eligible Free offers from multiple providers and three common paid recommendations. Never release an unauthorized route to fill a slot.

### P10-02 Measure capacity and cost

**Depends on** [P05-07](p05-inference-gateway.md#p05-07-prove-the-first-managed-run), [P08-03](p08-operations.md#p08-03-build-operational-views).

Test concurrent streams at 50, 150 and 300 and repeat with one gateway unavailable. Compare provider token and request quotas, queues, latency, saturation, cost drift and failover. Reprice the approved topology against current stock, including every load balancer, backup and external service. Compare [ADR-0010 options](../architecture/production.md#monthly-model) with the original nine-machine estimate and repeat [reduced-capacity tests](../runbooks/production-readiness.md#qualification-thresholds).

**Acceptance.** Record sustainable capacity and tested stop conditions. Compare both normal and peak plan mixes. Distinguish the €275 planning envelope from the $500 Free alert and from paid usage. A monthly 99.9% gateway objective remains internal. Record the approved measurement method and separate provider outages. Verify decision 74 with 10 gateway minutes, 40 provider minutes and a five-minute overlap. Count 10 against the gateway and 45 against that route.

**UptimeFinch check.** Run [attribution checks](verification.md#uptimefinch-acceptance) against the matching isolated consumer. Compare export overhead, sample coverage and current and delayed buckets. Reprice shared operations, independent checks and notifications once. Identify separately capped synthetic inference costs.

### P10-03 Prove recovery and operating readiness

**Depends on** [P10-02](p10-pilot-release.md#p10-02-measure-capacity-and-cost), [P07-07](p07-subscription-lifecycle.md#p07-07-reconcile-the-customer-lifecycle).

Exercise backups and point-in-time restore from an independent encrypted copy, primary loss, cache rebuild, vault rotation, provider withdrawal, queues, duplicate payment events and rollback. Assign operators, escalation contacts and manual reconciliation steps.

**Acceptance.** Record recovery time, loss interval, last verified financial position, restore comparison and residual risks. Evaluate the proposed 15-minute single-host recovery, five-minute site-loss data window and two-hour full recovery in isolated drills. Compare monthly restore evidence against approved operating objectives. Document and review any variance before proceeding. These targets establish no customer SLA. Reconcile missing settlements before resuming charges.

**UptimeFinch check.** Rehearse [independent publication](../runbooks/incident-response.md#public-status-during-an-incident) with Portal identity and Hetzner unavailable together. Prove detection, outside read, delivery, fallback and recovery separately. Reverse the fault and verify Portal with UptimeFinch offline.

### P10-04 Verify the full candidate

**Depends on** [P00-07](p00-entry-conditions.md#p00-07-check-product-phase-1-and-r1), [P10-01](p10-pilot-release.md#p10-01-qualify-model-recommendations), [P10-03](p10-pilot-release.md#p10-03-prove-recovery-and-operating-readiness), [P08-05](p08-operations.md#p08-05-validate-language-accessibility-and-privacy), [P09-05](p09-campaigns.md#p09-05-warn-and-report-contribution), [R5-14](../../../Relavium/docs/roadmap/phases/phase-5-managed-inference.md#r5-14-prepare-release-and-rollback), [C5-10](../../../relavium-catalog/docs/roadmap/phase-5-managed-inference.md#c5-10-return-catalog-release-evidence).

Freeze compatible client, publisher, service and rate versions. Run all 48 [pilot scenarios](verification.md), all supplemental checks and the [review regressions](review-actions.md) due for the pilot on the same configuration. Compare a real test-account correction from P07-06 with P08-02 history. Run the [F14 and F17 checks](verification.md#approved-product-amendments) through support, payment history, Portal and CLI as applicable. Verify a restored paid interval after separate Free use during review. Collect separate review results on privacy, consent, authorization, operational controls, usage and money.

**Acceptance.** Approval requires traceable results, safe rollback and no unresolved release-blocking finding. Separate simulated payment evidence from the authorized production confirmation. Repeat invalidated checks after any material change.

**UptimeFinch check.** Attach [supplement H](verification.md#uptimefinch-acceptance) to the candidate with both teams' revisions. Recheck the final published families, access boundary and EN/TR experience against P08 fixtures. A simulator alone cannot pass.

Require the [HodeConnect checks](verification.md#hodeconnect-acceptance) for required pilot email, including inbound support and independently authorized promotional mail. Keep the mail service rollout distinct from Portal release approval.

Before closing P10-04, trace every open simulation to its required integrated result. Recheck seller, agreements, permitted routes, exact revisions and all mandatory verdicts. Hold the candidate on missing evidence.

### P10-05 Authorize and verify live checkout

**Depends on** [P10-04](p10-pilot-release.md#p10-04-verify-the-full-candidate).

Reconfirm R1, commercial scope, legal notices, approved markets, bank settlement, operator readiness and explicit go-live authority. Only under that authority enable the selected live merchant configuration for controlled verification of a genuine purchase and its accounting.

**Acceptance.** Compare processor, invoice, account, gateway, dashboard and CLI entitlement. A retry grants no second allowance. Record signed go or hold with redacted evidence, outstanding exposure and who can disable new transactions.

### P10-06 Open the public pilot

**Depends on** [P10-05](p10-pilot-release.md#p10-05-authorize-and-verify-live-checkout).

Publish mutually compatible versions and read back the production release. Open immediate registration with Free, all five paid monthly and annual plans, live purchases, admin, support, promotions and both customer languages. No invite, waitlist or spend-triggered enrollment gate.

**Acceptance.** From a fresh public session repeat sign-in, device approval, Free stream, purchase and updated entitlement. Verify joint release IDs, unchanged BYOK and operator coverage. On mismatch stop the unsafe path and reconcile affected accounts before marking M6 shipped.

**UptimeFinch check.** Verify an independent public read of `status.relavium.ai` and the published fallback, current component mapping and freshness against the approved release. No public test incident or real subscriber notification is implied.

### P10-07 Review the first operating period

**Depends on** [P10-06](p10-pilot-release.md#p10-06-open-the-public-pilot).

Reconcile the first provider export, merchant settlement and grant movements. Review actual mix, paid utilization, promotion cost, Free spending, cost per successful task, disputes, alerts and support backlog.

**Acceptance.** Publish a dated review with variance owners, no private data and unresolved release risks. Compare against the [planning workbook](../analysis/private/relavium-karlilik.xlsx) without treating forecast inputs as observed results.

**UptimeFinch check.** Compare UptimeFinch gaps, false alerts, delivery delays and actual cost allocation with P10-02 estimates. Review the need for public performance graphs or organization-specific channels separately.

## Phase exit

P10-06 is the joint M6 decision. P10-07 supplies operating evidence for the next commercial scope. Record incidents and reopen affected tasks explicitly.
