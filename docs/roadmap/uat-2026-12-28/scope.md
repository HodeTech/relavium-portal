# Acceptance coverage by task

[Plan](README.md) · [Product coverage](../decisions.md) · [Handoffs](../handoffs.md) · [Register](../tracking.md)

Follow each task link for its full acceptance procedure. Q lists primary product questions from the decision map, including later questions where a group spans milestones. A dash indicates no direct question or numbered walkthrough in that map. Run the linked criteria in addition to the [numbered journeys](journeys.md), [controls](controls.md) and [feature checks](features.md). This is a scope map. It does not change acceptance or dependencies.

## P00

| Owner and acceptance | Q | Journeys | Other checks for this phase |
| --- | --- | --- | --- |
| [P00-01 Confirm seller and territory coverage](../p00-entry-conditions.md#p00-01-confirm-seller-and-territory-coverage) | 1–6 | — | S.1–6, F01, F02, F10, F20, K1–6 |
| [P00-02 Secure one payment agreement](../p00-entry-conditions.md#p00-02-secure-one-payment-agreement) | 1–6 | — | S.1–6, F01, F02, F10, F20, K1–6 |
| [P00-03 Qualify provider rights](../p00-entry-conditions.md#p00-03-qualify-provider-rights) | 86, 87, 88 | — | S.1–6, F01, F02, F10, F20, K1–6 |
| [P00-04 Document data and operating controls](../p00-entry-conditions.md#p00-04-document-data-and-operating-controls) | — | — | S.1–6, F01, F02, F10, F20, K1–6 |
| [P00-05 Reconcile existing contracts and decisions](../p00-entry-conditions.md#p00-05-reconcile-existing-contracts-and-decisions) | — | — | S.1–6, F01, F02, F10, F20, K1–6 |
| [P00-06 Settle financial edge cases](../p00-entry-conditions.md#p00-06-settle-financial-edge-cases) | 7–15, 23, 18–22, 24–27, 25, 114, 115, 116 | — | S.1–6, F01, F02, F10, F20, K1–6 |
| [P00-07 Check Product Phase 1 and R1](../p00-entry-conditions.md#p00-07-check-product-phase-1-and-r1) | — | — | S.1–6, F01, F02, F10, F20, K1–6 |
| [P00-08 Authorize isolated development](../p00-entry-conditions.md#p00-08-authorize-isolated-development) | — | — | S.1–6, F01, F02, F10, F20, K1–6 |

## P01

| Owner and acceptance | Q | Journeys | Other checks for this phase |
| --- | --- | --- | --- |
| [P01-01 Test the stack and record the choices](../p01-foundation.md#p01-01-test-the-stack-and-record-the-choices) | — | — | X01–03, D, G |
| [P01-02 Separate application releases](../p01-foundation.md#p01-02-separate-application-releases) | — | — | X01–03, D, G |
| [P01-03 Publish consumer agreements](../p01-foundation.md#p01-03-publish-consumer-agreements) | 7–15, 23, 18–22, 35, 36, 37, 38, 102, 103, 104, 105, 114, 115, 116, 121, 122, 123 | — | X01–03, D, G |
| [P01-04 Establish tenant and financial boundaries](../p01-foundation.md#p01-04-establish-tenant-and-financial-boundaries) | 1–6 | — | X01–03, D, G |
| [P01-05 Prepare operating environments](../p01-foundation.md#p01-05-prepare-operating-environments) | — | — | X01–03, D, G |
| [P01-06 Establish observability and safeguards](../p01-foundation.md#p01-06-establish-observability-and-safeguards) | 73, 74, 75, 76 | — | X01–03, D, G |

## P02

| Owner and acceptance | Q | Journeys | Other checks for this phase |
| --- | --- | --- | --- |
| [P02-01 Create and recover an account](../p02-accounts.md#p02-01-create-and-recover-an-account) | 79, 80, 81, 82, 83, 84, 85 | J01 | X04–05, E, M1 |
| [P02-02 Build localized onboarding](../p02-accounts.md#p02-02-build-localized-onboarding) | 99, 100, 101 | J01 | X04–05, E, M1 |
| [P02-03 Provide device approval](../p02-accounts.md#p02-03-provide-device-approval) | 83, 84, 85 | J01 | X04–05, E, M1 |
| [P02-04 Manage sessions and sharing signals](../p02-accounts.md#p02-04-manage-sessions-and-sharing-signals) | 106, 107, 108 | J18, J19, J20 | X04–05, E, M1 |
| [P02-05 Separate staff privileges](../p02-accounts.md#p02-05-separate-staff-privileges) | 92, 93, 94, 95, 96 | J09, J22 | X04–05, E, M1 |

## P03

| Owner and acceptance | Q | Journeys | Other checks for this phase |
| --- | --- | --- | --- |
| [P03-01 Ingest verified candidates](../p03-model-publication.md#p03-01-ingest-verified-candidates) | 89, 90, 91 | — | X06, D, F02, F06 |
| [P03-02 Separate editing from approval](../p03-model-publication.md#p03-02-separate-editing-from-approval) | 89, 90, 91 | J07 | X06, D, F02, F06 |
| [P03-03 Qualify deployments across families](../p03-model-publication.md#p03-03-qualify-deployments-across-families) | 86, 87, 88 | — | X06, D, F02, F06 |
| [P03-04 Publish one immutable inventory](../p03-model-publication.md#p03-04-publish-one-immutable-inventory) | 89, 90, 91 | — | X06, D, F02, F06 |
| [P03-05 Apply eligibility and recommendations](../p03-model-publication.md#p03-05-apply-eligibility-and-recommendations) | 1–6, 35, 36, 37, 38, 86, 87, 88, 89, 90, 91 | J02 | X06, D, F02, F06 |
| [P03-06 Compare public and account results](../p03-model-publication.md#p03-06-compare-public-and-account-results) | 89, 90, 91 | J06, J07 | X06, D, F02, F06 |

## P04

| Owner and acceptance | Q | Journeys | Other checks for this phase |
| --- | --- | --- | --- |
| [P04-01 Version the price basis](../p04-usage-ledger.md#p04-01-version-the-price-basis) | 32, 33, 34 | — | X07–08, A, B, F17, K1–6 |
| [P04-02 Create auditable funding records](../p04-usage-ledger.md#p04-02-create-auditable-funding-records) | — | J12 | X07–08, A, B, F17, K1–6 |
| [P04-03 Evaluate applicable windows](../p04-usage-ledger.md#p04-03-evaluate-applicable-windows) | 7–15, 23, 32, 33, 34 | — | X07–08, A, B, F17, K1–6 |
| [P04-04 Select eligible funding in order](../p04-usage-ledger.md#p04-04-select-eligible-funding-in-order) | 18–22, 35, 36, 37, 38, 97, 98, 102, 103, 104, 105, 134, 135, 136 | J13, J14, J17, J47 | X07–08, A, B, F17, K1–6 |
| [P04-05 Reserve and settle once](../p04-usage-ledger.md#p04-05-reserve-and-settle-once) | — | — | X07–08, A, B, F17, K1–6 |
| [P04-06 Expose account limits and warnings](../p04-usage-ledger.md#p04-06-expose-account-limits-and-warnings) | 7–15, 23, 18–22, 35, 36, 37, 38, 102, 103, 104, 105 | J03 | X07–08, A, B, F17, K1–6 |
| [P04-07 Track Free costs and exceptions](../p04-usage-ledger.md#p04-07-track-free-costs-and-exceptions) | 32, 33, 34, 79, 80, 81, 82 | — | X07–08, A, B, F17, K1–6 |
| [P04-08 Contain abnormal daily spending](../p04-usage-ledger.md#p04-08-contain-abnormal-daily-spending) | 32, 33, 34, 102, 103, 104, 105 | — | X07–08, A, B, F17, K1–6 |

## P05

| Owner and acceptance | Q | Journeys | Other checks for this phase |
| --- | --- | --- | --- |
| [P05-01 Isolate provider access](../p05-inference-gateway.md#p05-01-isolate-provider-access) | — | — | X09–11, A, F03, F05, F11, F15, F18 |
| [P05-02 Schedule work fairly](../p05-inference-gateway.md#p05-02-schedule-work-fairly) | 7–15, 23, 16–17, 106, 107, 108 | J19 | X09–11, A, F03, F05, F11, F15, F18 |
| [P05-03 Stream and finish requests](../p05-inference-gateway.md#p05-03-stream-and-finish-requests) | 7–15, 23 | — | X09–11, A, F03, F05, F11, F15, F18 |
| [P05-04 Handle media and long-running jobs](../p05-inference-gateway.md#p05-04-handle-media-and-long-running-jobs) | — | — | X09–11, A, F03, F05, F11, F15, F18 |
| [P05-05 Constrain fallback and abuse response](../p05-inference-gateway.md#p05-05-constrain-fallback-and-abuse-response) | 35, 36, 37, 38, 102, 103, 104, 105 | J13 | X09–11, A, F03, F05, F11, F15, F18 |
| [P05-06 Reconcile actual costs](../p05-inference-gateway.md#p05-06-reconcile-actual-costs) | — | — | X09–11, A, F03, F05, F11, F15, F18 |
| [P05-07 Prove the first Managed run](../p05-inference-gateway.md#p05-07-prove-the-first-managed-run) | 78 | J02 | X09–11, A, F03, F05, F11, F15, F18 |

## P06

| Owner and acceptance | Q | Journeys | Other checks for this phase |
| --- | --- | --- | --- |
| [P06-01 Bind the payment provider](../p06-checkout.md#p06-01-bind-the-payment-provider) | — | — | X12, B.1–4, C, M2 |
| [P06-02 Define the billing profile and prices](../p06-checkout.md#p06-02-define-the-billing-profile-and-prices) | 1–6, 117, 118, 119, 120 | J30, J31, J32 | X12, B.1–4, C, M2 |
| [P06-03 Process payment outcomes once](../p06-checkout.md#p06-03-process-payment-outcomes-once) | — | — | X12, B.1–4, C, M2 |
| [P06-04 Activate individual subscriptions](../p06-checkout.md#p06-04-activate-individual-subscriptions) | 7–15, 23, 79, 80, 81, 82 | J04 | X12, B.1–4, C, M2 |
| [P06-05 Accept manual top-ups](../p06-checkout.md#p06-05-accept-manual-top-ups) | 18–22 | J17 | X12, B.1–4, C, M2 |
| [P06-06 Separate saved methods and automatic purchases](../p06-checkout.md#p06-06-separate-saved-methods-and-automatic-purchases) | 18–22, 121, 122, 123 | J25, J33, J34 | X12, B.1–4, C, M2 |
| [P06-07 Deliver documents and payment history](../p06-checkout.md#p06-07-deliver-documents-and-payment-history) | 117, 118, 119, 120 | J05, J29, J30 | X12, B.1–4, C, M2 |

## P07

| Owner and acceptance | Q | Journeys | Other checks for this phase |
| --- | --- | --- | --- |
| [P07-01 Preview a transfer of paid value](../p07-subscription-lifecycle.md#p07-01-preview-a-transfer-of-paid-value) | 24–27, 25 | — | X13, B, C, F04, F14, M2 |
| [P07-02 Commit or schedule a plan change](../p07-subscription-lifecycle.md#p07-02-commit-or-schedule-a-plan-change) | 24–27, 25, 114, 115, 116 | J05 | X13, B, C, F04, F14, M2 |
| [P07-03 Renew and recover a paid term](../p07-subscription-lifecycle.md#p07-03-renew-and-recover-a-paid-term) | 112, 113, 114, 115, 116, 121, 122, 123 | J05, J24, J25, J34, J35 | X13, B, C, F04, F14, M2 |
| [P07-04 Open a voluntary refund request](../p07-subscription-lifecycle.md#p07-04-open-a-voluntary-refund-request) | 28–31, 114, 115, 116 | J26, J27, J28 | X13, B, C, F04, F14, M2 |
| [P07-05 Settle approved and external refunds](../p07-subscription-lifecycle.md#p07-05-settle-approved-and-external-refunds) | 28–31, 92, 93, 94, 95, 96, 114, 115, 116 | J10, J27 | X13, B, C, F04, F14, M2 |
| [P07-06 Correct usage and issue goodwill](../p07-subscription-lifecycle.md#p07-06-correct-usage-and-issue-goodwill) | 28–31, 92, 93, 94, 95, 96, 134, 135, 136 | J11, J12 | X13, B, C, F04, F14, M2 |
| [P07-07 Reconcile the customer lifecycle](../p07-subscription-lifecycle.md#p07-07-reconcile-the-customer-lifecycle) | 28–31, 114, 115, 116 | J08 | X13, B, C, F04, F14, M2 |

## P08

| Owner and acceptance | Q | Journeys | Other checks for this phase |
| --- | --- | --- | --- |
| [P08-01 Complete the customer dashboard](../p08-operations.md#p08-01-complete-the-customer-dashboard) | 7–15, 23, 18–22, 35, 36, 37, 38, 99, 100, 101, 102, 103, 104, 105, 121, 122, 123 | J03 | X14–16, E, F08, M3 |
| [P08-02 Explain historical usage](../p08-operations.md#p08-02-explain-historical-usage) | 99, 100, 101 | J15, J48 | X14–16, E, F08, M3 |
| [P08-03 Build operational views](../p08-operations.md#p08-03-build-operational-views) | 92, 93, 94, 95, 96 | J08 | X14–16, E, F08, M3 |
| [P08-04 Unify customer support](../p08-operations.md#p08-04-unify-customer-support) | 109, 110, 111, 114, 115, 116 | J21, J22, J28 | X14–16, E, F08, M3 |
| [P08-05 Validate language, accessibility and privacy](../p08-operations.md#p08-05-validate-language-accessibility-and-privacy) | 109, 110, 111, 117, 118, 119, 120 | J23, J31 | X14–16, E, F08, M3 |
| [P08-06 Manage plans and customer changes](../p08-operations.md#p08-06-manage-plans-and-customer-changes) | 92, 93, 94, 95, 96 | — | X14–16, E, F08, M3 |

## P09

| Owner and acceptance | Q | Journeys | Other checks for this phase |
| --- | --- | --- | --- |
| [P09-01 Define campaign terms](../p09-campaigns.md#p09-01-define-campaign-terms) | 92, 93, 94, 95, 96, 124, 125, 126 | J36 | X17, F09, M4 |
| [P09-02 Target and distribute codes](../p09-campaigns.md#p09-02-target-and-distribute-codes) | 127, 128, 129, 130 | J39, J40, J41, J42 | X17, F09, M4 |
| [P09-03 Redeem atomically](../p09-campaigns.md#p09-03-redeem-atomically) | 124, 125, 126, 127, 128, 129, 130 | J37, J38, J39 | X17, F09, M4 |
| [P09-04 Apply credits at the correct rate](../p09-campaigns.md#p09-04-apply-credits-at-the-correct-rate) | 97, 98, 134, 135, 136 | J36, J46, J47, J48 | X17, F09, M4 |
| [P09-05 Warn and report contribution](../p09-campaigns.md#p09-05-warn-and-report-contribution) | 92, 93, 94, 95, 96, 131, 132, 133 | J43, J44, J45 | X17, F09, M4 |

## P10

| Owner and acceptance | Q | Journeys | Other checks for this phase |
| --- | --- | --- | --- |
| [P10-01 Qualify model recommendations](../p10-pilot-release.md#p10-01-qualify-model-recommendations) | 86, 87, 88 | — | X18–22, A–I, H1–7, M1–5 |
| [P10-02 Measure capacity and cost](../p10-pilot-release.md#p10-02-measure-capacity-and-cost) | 16–17, 73, 74, 75, 76 | — | X18–22, A–I, H1–7, M1–5 |
| [P10-03 Prove recovery and operating readiness](../p10-pilot-release.md#p10-03-prove-recovery-and-operating-readiness) | 73, 74, 75, 76 | — | X18–22, A–I, H1–7, M1–5 |
| [P10-04 Verify the full candidate](../p10-pilot-release.md#p10-04-verify-the-full-candidate) | 78, 114, 115, 116 | — | X18–22, A–I, H1–7, M1–5 |
| [P10-05 Authorize and verify live checkout](../p10-pilot-release.md#p10-05-authorize-and-verify-live-checkout) | 78 | — | X18–22, A–I, H1–7, M1–5 |
| [P10-06 Open the public pilot](../p10-pilot-release.md#p10-06-open-the-public-pilot) | 78, 79, 80, 81, 82 | — | X18–22, A–I, H1–7, M1–5 |
| [P10-07 Review the first operating period](../p10-pilot-release.md#p10-07-review-the-first-operating-period) | 32, 33, 34 | — | Later · P10-07 |

## P11

| Owner and acceptance | Q | Journeys | Other checks for this phase |
| --- | --- | --- | --- |
| [P11-01 Separate workspaces and billing owners](../p11-teams.md#p11-01-separate-workspaces-and-billing-owners) | 1–6, 39, 40, 41, 42, 43 | — | Later · Team |
| [P11-02 Assign and bill mixed seats](../p11-teams.md#p11-02-assign-and-bill-mixed-seats) | 39, 40, 41, 42, 43 | — | Later · Team |
| [P11-03 Enforce the shared budget](../p11-teams.md#p11-03-enforce-the-shared-budget) | 44, 45, 46, 47, 48 | — | Later · Team |
| [P11-04 Authorize Team Extra Usage](../p11-teams.md#p11-04-authorize-team-extra-usage) | 49, 50, 51 | — | Later · Team |
| [P11-05 Accept the Team workflow](../p11-teams.md#p11-05-accept-the-team-workflow) | 39, 40, 41, 42, 43, 44, 45, 46, 47, 48, 49, 50, 51 | — | Later · Team |

## P12

| Owner and acceptance | Q | Journeys | Other checks for this phase |
| --- | --- | --- | --- |
| [P12-01 Qualify administration and deployment](../p12-enterprise.md#p12-01-qualify-administration-and-deployment) | 52, 53, 54, 55, 56, 57 | — | Later · Enterprise |
| [P12-02 Price service and contract terms](../p12-enterprise.md#p12-02-price-service-and-contract-terms) | 52, 53, 54, 55, 56, 57, 65, 66, 67, 68 | — | Later · Enterprise |
| [P12-03 Meter the Enterprise rate card](../p12-enterprise.md#p12-03-meter-the-enterprise-rate-card) | 52, 53, 54, 55, 56, 57, 58 | — | Later · Enterprise |
| [P12-08 Fund the Enterprise balance](../p12-enterprise.md#p12-08-fund-the-enterprise-balance) | 58 | — | Later · Enterprise |
| [P12-04 Approve and limit postpayment](../p12-enterprise.md#p12-04-approve-and-limit-postpayment) | 58, 59, 60, 61, 62, 63, 64 | — | Later · Enterprise |
| [P12-05 Invoice and reinstate](../p12-enterprise.md#p12-05-invoice-and-reinstate) | 59, 60, 61, 62, 63, 64 | — | Later · Enterprise |
| [P12-06 Operate support tiers](../p12-enterprise.md#p12-06-operate-support-tiers) | 52, 53, 54, 55, 56, 57, 69, 70, 71, 72 | — | Later · Enterprise |
| [P12-07 Accept the first commercial release](../p12-enterprise.md#p12-07-accept-the-first-commercial-release) | 1–6, 52, 53, 54, 55, 56, 57 | — | Later · Enterprise |

## P13

| Owner and acceptance | Q | Journeys | Other checks for this phase |
| --- | --- | --- | --- |
| [P13-01 Review optional service guarantees](../p13-deferred.md#p13-01-review-optional-service-guarantees) | 69, 70, 71, 72, 73, 74, 75, 76, 77 | — | Deferred |
| [P13-02 Revisit advertising imports](../p13-deferred.md#p13-02-revisit-advertising-imports) | 131, 132, 133 | — | Deferred |
| [P13-03 Scope future cloud execution](../p13-deferred.md#p13-03-scope-future-cloud-execution) | — | — | Deferred |

## R5

| Owner and acceptance | Q | Journeys | Other checks for this phase |
| --- | --- | --- | --- |
| [R5-00 Reconcile product decisions](../../../../Relavium/docs/roadmap/phases/phase-5-managed-inference.md#r5-00-reconcile-product-decisions) | 1–6 | — | X04, X06, X09–11, D, F01, F10 |
| [R5-01 Baseline the client and assign contracts](../../../../Relavium/docs/roadmap/phases/phase-5-managed-inference.md#r5-01-baseline-the-client-and-assign-contracts) | — | — | X04, X06, X09–11, D, F01, F10 |
| [R5-02 Define the official provider reader](../../../../Relavium/docs/roadmap/phases/phase-5-managed-inference.md#r5-02-define-the-official-provider-reader) | 89, 90, 91 | — | X04, X06, X09–11, D, F01, F10 |
| [R5-03 Resolve and persist model choices](../../../../Relavium/docs/roadmap/phases/phase-5-managed-inference.md#r5-03-resolve-and-persist-model-choices) | — | — | X04, X06, X09–11, D, F01, F10 |
| [R5-04 Connect from Home and the CLI](../../../../Relavium/docs/roadmap/phases/phase-5-managed-inference.md#r5-04-connect-from-home-and-the-cli) | 83, 84, 85 | J01 | X04, X06, X09–11, D, F01, F10 |
| [R5-05 Keep sessions in host custody](../../../../Relavium/docs/roadmap/phases/phase-5-managed-inference.md#r5-05-keep-sessions-in-host-custody) | 83, 84, 85 | J18 | X04, X06, X09–11, D, F01, F10 |
| [R5-06 Offer Relavium in the provider picker](../../../../Relavium/docs/roadmap/phases/phase-5-managed-inference.md#r5-06-offer-relavium-in-the-provider-picker) | 83, 84, 85 | J02 | X04, X06, X09–11, D, F01, F10 |
| [R5-07 Read the account catalog](../../../../Relavium/docs/roadmap/phases/phase-5-managed-inference.md#r5-07-read-the-account-catalog) | 86, 87, 88 | J02, J04, J06 | X04, X06, X09–11, D, F01, F10 |
| [R5-08 Add ManagedGatewayProvider](../../../../Relavium/docs/roadmap/phases/phase-5-managed-inference.md#r5-08-add-managedgatewayprovider) | — | — | X04, X06, X09–11, D, F01, F10 |
| [R5-09 Handle interruption and replay](../../../../Relavium/docs/roadmap/phases/phase-5-managed-inference.md#r5-09-handle-interruption-and-replay) | — | — | X04, X06, X09–11, D, F01, F10 |
| [R5-10 Preserve local execution and media](../../../../Relavium/docs/roadmap/phases/phase-5-managed-inference.md#r5-10-preserve-local-execution-and-media) | — | — | X04, X06, X09–11, D, F01, F10 |
| [R5-11 Show limits and actions](../../../../Relavium/docs/roadmap/phases/phase-5-managed-inference.md#r5-11-show-limits-and-actions) | 7–15, 23, 102, 103, 104, 105 | J03 | X04, X06, X09–11, D, F01, F10 |
| [R5-12 Respect paid selection and explicit return](../../../../Relavium/docs/roadmap/phases/phase-5-managed-inference.md#r5-12-respect-paid-selection-and-explicit-return) | 7–15, 23, 35, 36, 37, 38, 102, 103, 104, 105 | J16 | X04, X06, X09–11, D, F01, F10 |
| [R5-13 Qualify the integrated CLI](../../../../Relavium/docs/roadmap/phases/phase-5-managed-inference.md#r5-13-qualify-the-integrated-cli) | 106, 107, 108 | — | X04, X06, X09–11, D, F01, F10 |
| [R5-14 Prepare release and rollback](../../../../Relavium/docs/roadmap/phases/phase-5-managed-inference.md#r5-14-prepare-release-and-rollback) | — | — | X04, X06, X09–11, D, F01, F10 |
| [R5-15 Qualify desktop integration](../../../../Relavium/docs/roadmap/phases/phase-5-managed-inference.md#r5-15-qualify-desktop-integration) | — | — | Later · R5-15 |
| [R5-16 Qualify VS Code integration](../../../../Relavium/docs/roadmap/phases/phase-5-managed-inference.md#r5-16-qualify-vs-code-integration) | — | — | Later · R5-16 |
| [R5-17 Support organization contexts](../../../../Relavium/docs/roadmap/phases/phase-5-managed-inference.md#r5-17-support-organization-contexts) | 44, 45, 46, 47, 48 | — | Later · R5-17 |

## C5

| Owner and acceptance | Q | Journeys | Other checks for this phase |
| --- | --- | --- | --- |
| [C5-01 Freeze the compatibility baseline](../../../../relavium-catalog/docs/roadmap/phase-5-managed-inference.md#c5-01-freeze-the-compatibility-baseline) | — | — | X06, D, F06 |
| [C5-02 Validate a dedicated official source](../../../../relavium-catalog/docs/roadmap/phase-5-managed-inference.md#c5-02-validate-a-dedicated-official-source) | 89, 90, 91 | — | X06, D, F06 |
| [C5-03 Prepare the official profile](../../../../relavium-catalog/docs/roadmap/phase-5-managed-inference.md#c5-03-prepare-the-official-profile) | — | — | X06, D, F06 |
| [C5-04 Curate technical model candidates](../../../../relavium-catalog/docs/roadmap/phase-5-managed-inference.md#c5-04-curate-technical-model-candidates) | 86, 87, 88 | — | X06, D, F06 |
| [C5-05 Build reproducible candidate revisions](../../../../relavium-catalog/docs/roadmap/phase-5-managed-inference.md#c5-05-build-reproducible-candidate-revisions) | — | — | X06, D, F06 |
| [C5-06 Deliver candidates to Portal](../../../../relavium-catalog/docs/roadmap/phase-5-managed-inference.md#c5-06-deliver-candidates-to-portal) | 89, 90, 91 | J06 | X06, D, F06 |
| [C5-07 Display the approved public view](../../../../relavium-catalog/docs/roadmap/phase-5-managed-inference.md#c5-07-display-the-approved-public-view) | — | — | X06, D, F06 |
| [C5-08 Handle stale views and corrections](../../../../relavium-catalog/docs/roadmap/phase-5-managed-inference.md#c5-08-handle-stale-views-and-corrections) | — | J07 | X06, D, F06 |
| [C5-09 Rehearse publication and recovery](../../../../relavium-catalog/docs/roadmap/phase-5-managed-inference.md#c5-09-rehearse-publication-and-recovery) | — | — | X06, D, F06 |
| [C5-10 Return Catalog release evidence](../../../../relavium-catalog/docs/roadmap/phase-5-managed-inference.md#c5-10-return-catalog-release-evidence) | 89, 90, 91 | — | X06, D, F06 |
