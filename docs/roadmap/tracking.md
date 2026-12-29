# Managed inference task register

**Product Phase 2 · Build Phase 5 · Planning baseline 2026-12-19**

[Roadmap](README.md) · [Handoffs](handoffs.md) · [Product coverage](decisions.md) · [Pilot checks](verification.md)

Use this file for progress across the three Managed repositories. Follow a task link for its work and acceptance criteria. P rows belong to Portal, R5 to Relavium and C5 to Catalog. Direct dependencies refer to those same rows. Read the [release boundaries](README.md#release-boundaries) before scheduling work.

Track the [parallel UptimeFinch integration](handoffs.md#uptimefinch-in-parallel) through the existing P rows. Keep its product backlog in UptimeFinch. Local checks can use a simulator. Record joint measurement, continuity, candidate and public readback evidence on P10-02, P10-03, P10-04 and P10-06 respectively. A missing external result belongs on its consuming row.

## Maintaining the register

- **Owner review** tracks the three [commercial workstreams](entry-review.md#owner-checkpoints) in parallel. **Planned** means a task is in scope. Check the dated P00-08 decision for isolated work and P00-07 for every real integration.
- The direct prerequisites describe technical ordering and the full candidate join. Apply the [scope rules](entry-review.md#isolated-development) as well. A reviewed isolated result can supply only that input to another isolated task. Keep a partial task **In progress** or **Blocked**, link the result and name the remaining check and owner. Apply the [additional prerequisites](#additional-prerequisites) before the first affected action.
- **Later** identifies work after the pilot or outside its CLI scope. **Deferred** requires a separate scope decision. When work starts, use **In progress**, **Blocked**, **Review** and **Accepted**. Log the assignee and start date when taking a task.
- Keep the last column short. Link to a dated record with the reviewer, repository revision, configuration and test results. For a blocker name the missing input and its owner. Store private agreements, provider data and receipts in restricted storage. Reference them by opaque ID.
- Accept only when all direct prerequisites have passed and the linked acceptance criteria have evidence. A merged change alone does not close a task. Review the phase exit when its last required task closes. Record exceptions and the accountable decision with the release evidence.
- If an accepted contract, model permission, pricing rule or release changes, flag affected consumers for review using the prerequisites and [handoffs](handoffs.md). Preserve the previous verdict, record the reason and rerun the affected checks. Keep task IDs stable, updating this register and the owning plan together when an edge changes.

## Additional prerequisites

Apply these conditions **in addition** to the direct prerequisites below. The register allows work on simulated inputs to proceed independently. The conditions continue to apply when the affected activity occurs earlier than expected.

| Consuming work | Required before the stated effect | What may proceed in isolation |
| --- | --- | --- |
| Any real integration in Portal, Relavium or Catalog | P00-07 with current scope, including every intended deployment and test environment | Local service substitutes and private builds |
| Product email · [HodeConnect](handoffs.md#hodeconnect-in-parallel) | P00-07 before any real binding. [Per-purpose qualification](verification.md#hodeconnect-acceptance) before relying on delivery. | Local capture and [paired synthetic REST v2 checks](hodeconnect-delivery.md) · [M4f evidence](p08-evidence.md#hodeconnect-m4f) |
| P03-03 and P05-01 · actual deployment and provider access | P00-03 for each primary and fallback route, P00-07 for real integration | Private offers, denial cases and local upstreams |
| P04-01 · binding financial rules | P00-06 with reviewed examples and resolution of affected product decisions | Fixed synthetic rates, versioning and arithmetic |
| P06-01 · merchant integration | P00-02 and P00-07 before any external sandbox | Local checkout and event replay |
| P10-04 · full candidate | All direct inputs, including P00-07, and every required integrated result | Rehearsal only |

## P00

**[Scope and entry conditions](p00-entry-conditions.md)** · 8 tasks

| Task | Direct prerequisites | State | Evidence or blocker |
| --- | --- | --- | --- |
| [P00-01 Confirm seller and territory coverage](p00-entry-conditions.md#p00-01-confirm-seller-and-territory-coverage) | — | Owner review | — |
| [P00-02 Secure one payment agreement](p00-entry-conditions.md#p00-02-secure-one-payment-agreement) | — | Owner review | [Dodo first](../decisions/0019-merchant-boundary.md) · written acceptance pending |
| [P00-03 Qualify provider rights](p00-entry-conditions.md#p00-03-qualify-provider-rights) | — | Owner review | — |
| [P00-04 Document data and operating controls](p00-entry-conditions.md#p00-04-document-data-and-operating-controls) | P00-01, P00-03 | Planned | [Draft processing inventory](uat-2026-12-28/processing-review.md) · reviewers need actual seller and route evidence. |
| [P00-05 Reconcile existing contracts and decisions](p00-entry-conditions.md#p00-05-reconcile-existing-contracts-and-decisions) | — | Accepted | Codex · 2026-12-22 · [R5-00 handoff](p00-reconciliation.md) · two independent review rounds, shared amendments remain with Relavium |
| [P00-06 Settle financial edge cases](p00-entry-conditions.md#p00-06-settle-financial-edge-cases) | P00-01, P00-02, P00-05 | In progress | Codex · 2026-12-23 · [Owner decisions K1–K5](../decisions/0016-individual-pilot-policy.md) · Owner and Portal to verify seller scope, merchant terms and [signed examples](verification.md#individual-pilot-policy-checks) using the [comparison worksheet](uat-2026-12-28/financial-review.md). |
| [P00-07 Check Product Phase 1 and R1](p00-entry-conditions.md#p00-07-check-product-phase-1-and-r1) | P00-01, P00-02, P00-03, P00-04, P00-05, P00-06, R5-00 | Planned | — |
| [P00-08 Authorize isolated development](p00-entry-conditions.md#p00-08-authorize-isolated-development) | — | Accepted | [Owner decision · 2026-12-19](../decisions/0007-isolated-development.md) · scope only |

## P01

**Isolated implementation merged 2026-12-21 · [PR 1](https://github.com/HodeTech/relavium-portal/pull/1).** The isolated Portal implementation, [two review rounds](p01-evidence.md#two-independent-rounds) and [Master validation](p01-evidence.md#pr-1-merge-verification) are complete. The table separates this work from full task acceptance.

**[Portal foundation and shared contracts](p01-foundation.md)** · 6 tasks · [Remaining checks and owners](p01-evidence.md#remaining-p01-acceptance)

| Task | Direct prerequisites | State | Evidence or blocker |
| --- | --- | --- | --- |
| [P01-01 Test the stack and record the choices](p01-foundation.md#p01-01-test-the-stack-and-record-the-choices) | P00-08 | Accepted | Codex · 2026-12-19 · [2026-12-20 isolated acceptance](p01-evidence.md#isolated-foundation-acceptance) |
| [P01-02 Separate application releases](p01-foundation.md#p01-02-separate-application-releases) | P01-01 | Accepted | Codex · 2026-12-19 · [2026-12-20 isolated acceptance](p01-evidence.md#isolated-foundation-acceptance) |
| [P01-03 Publish consumer agreements](p01-foundation.md#p01-03-publish-consumer-agreements) | P01-01, R5-01 | In progress | Codex · 2026-12-19 · [Offline client comparison complete](p01-evidence.md#relavium-account-reader) · [Relavium · confirm the shipped pairing](handoffs.md#resume-after-the-relavium-mvp) · [P02 input](p02-evidence.md#inputs) |
| [P01-04 Establish tenant and financial boundaries](p01-foundation.md#p01-04-establish-tenant-and-financial-boundaries) | P01-02, P01-03 | In progress | Codex · 2026-12-19 · [Cold restore and scoped payment replay](p01-evidence.md#isolated-foundation-follow-up) · [Portal · review and retest after P01-03](handoffs.md#resume-after-the-relavium-mvp) · [P02 input](p02-evidence.md#inputs) |
| [P01-05 Prepare operating environments](p01-foundation.md#p01-05-prepare-operating-environments) | P01-02 | In progress | Codex · 2026-12-19 · [Earlier CX33 probe](p01-evidence.md#helsinki-receiver-and-owner-probe) · [Current visibility blocks dispatch](p08-evidence.md#pr-9-merge-verification) · [Infrastructure owner · quote, access and staging](p01-evidence.md#remaining-p01-acceptance) · [P02 input](p02-evidence.md#inputs) |
| [P01-06 Establish observability and safeguards](p01-foundation.md#p01-06-establish-observability-and-safeguards) | P01-04, P01-05 | In progress | Codex · 2026-12-19 · [Isolated schedule, shutdown and traffic groups](p01-evidence.md#isolated-foundation-follow-up) · [Portal · qualify safeguards after P01-04 and P01-05](p01-evidence.md#remaining-p01-acceptance) · [P02 input](p02-evidence.md#inputs) |

## P02

**Isolated implementation complete · 5 of 5 · 2026-12-22.** [PR 2](https://github.com/HodeTech/relavium-portal/pull/2) merged into Master at `cfd2c51`. [Merge checks](p02-evidence.md#pr-2-merge-verification) cover the [review corrections](p02-review.md#review-of-bf0e0a1). The state column tracks full [task acceptance](p02-accounts.md#work-and-acceptance), including the direct inputs and [P00-07](entry-review.md#real-integration) before real connections.

**[Accounts, devices and staff access](p02-accounts.md)** · 5 tasks · Codex started all five on 2026-12-21.

| Task | Direct prerequisites | Full task state | Isolated delivery | Remaining evidence and owner |
| --- | --- | --- | --- | --- |
| [P02-01 Create and recover an account](p02-accounts.md#p02-01-create-and-recover-an-account) | P01-04, P01-05 | In progress | [Complete](p02-evidence.md#account-and-onboarding) | Portal · qualify GitHub and Google. Verify email sign-in and recovery with HodeConnect. |
| [P02-02 Build localized onboarding](p02-accounts.md#p02-02-build-localized-onboarding) | P02-01 | In progress | [Complete](p02-evidence.md#account-and-onboarding) | Portal and Relavium · check the shipped CLI guide and the switch to usage after the first successful Managed request. |
| [P02-03 Provide device approval](p02-accounts.md#p02-03-provide-device-approval) | P02-01, P01-03 | In progress | [Complete](p02-evidence.md#device-and-staff-inputs) | Relavium and Portal · verify second-device approval, refusal, expiry, replay and host credential custody. |
| [P02-04 Manage sessions and sharing signals](p02-accounts.md#p02-04-manage-sessions-and-sharing-signals) | P02-03, P02-02 | In progress | [Complete](p02-evidence.md#device-and-staff-inputs) | Portal and Relavium · verify shared limits and revocation on real calls, BYOK continuity and [HodeConnect notices](handoffs.md#hodeconnect-in-parallel). |
| [P02-05 Separate staff privileges](p02-accounts.md#p02-05-separate-staff-privileges) | P02-01, P01-06 | In progress | [Complete](p02-evidence.md#device-and-staff-inputs) | Portal · qualify staff sign-in, passkey recovery, grant withdrawal and audit against connected services. |

## P03

**Isolated implementation complete · 6 of 6 · 2026-12-22.** [PR 3](https://github.com/HodeTech/relavium-portal/pull/3) merged into Master at `bc1d928`. See [merge verification](p03-evidence.md#pr-3-merge-verification) and [review corrections](p03-evidence.md#pr-3-review). Full acceptance requires the direct inputs, [integration prerequisites](#additional-prerequisites) and [phase exit](p03-model-publication.md#phase-exit).

**[Managed model publication](p03-model-publication.md)** · 6 tasks · Codex started all six on 2026-12-22.

| Task | Direct prerequisites | Full task state | Isolated delivery | Remaining evidence and owner |
| --- | --- | --- | --- | --- |
| [P03-01 Ingest verified candidates](p03-model-publication.md#p03-01-ingest-verified-candidates) | P01-04, R5-02 | In progress | [Complete](p03-evidence.md#intake-and-authority) | Catalog and Portal · verify authenticated delivery, replay and recovery of missed notifications with the official reader. |
| [P03-02 Separate editing from approval](p03-model-publication.md#p03-02-separate-editing-from-approval) | P03-01, P02-05, C5-06 | In progress | [Complete](p03-evidence.md#intake-and-authority) | Portal · verify current staff permissions, withdrawal and approval history with connected identities and candidates. |
| [P03-03 Qualify deployments across families](p03-model-publication.md#p03-03-qualify-deployments-across-families) | P03-02, P04-01 | In progress | [Complete](p03-evidence.md#releases-and-readback) | Owner and Portal · establish P00-03 rights and P00-07 clearance, then qualify each route, region, price and usage record. |
| [P03-04 Publish one immutable inventory](p03-model-publication.md#p03-04-publish-one-immutable-inventory) | P03-03 | In progress | [Complete](p03-evidence.md#releases-and-readback) | Portal and Catalog · verify the publisher, authorized promotion after P03-05 validation and recovery with restrictions intact. |
| [P03-05 Apply eligibility and recommendations](p03-model-publication.md#p03-05-apply-eligibility-and-recommendations) | P03-04, P02-01 | In progress | [Complete](p03-evidence.md#releases-and-readback) | Codex · 2026-12-29 · [J02 local fix](uat-2026-12-28/follow-up.md#customer-retests). Portal and Relavium verify real membership, consent, Free and paid choices and CLI selection. |
| [P03-06 Compare public and account results](p03-model-publication.md#p03-06-compare-public-and-account-results) | P03-05, C5-08, R5-07, P05-03 | In progress | [Complete](p03-evidence.md#releases-and-readback) | Catalog, Portal and Relavium · compare one connected release across four readers and verify withdrawal during an admitted call. |

## P04

**Isolated implementation complete · 8 of 8 · 2026-12-23.** [PR 4](https://github.com/HodeTech/relavium-portal/pull/4) merged into Master at `c78dbf2`. See [merge verification](p04-evidence.md#pr-4-merge-verification) and [review corrections](p04-evidence.md#pr-4-review). Full acceptance requires the direct inputs, [additional prerequisites](#additional-prerequisites) and [phase exit](p04-usage-ledger.md#phase-exit).

**[Money, usage and entitlements](p04-usage-ledger.md)** · 8 tasks · Codex started all eight on 2026-12-22. The completed delivery includes [K1–K6 in isolation](p04-evidence.md#policy-application). The full task column tracks the remaining evidence for connected use.

| Task | Direct prerequisites | Full task state | Isolated delivery | Remaining evidence and owner |
| --- | --- | --- | --- | --- |
| [P04-01 Version the price basis](p04-usage-ledger.md#p04-01-version-the-price-basis) | P01-04 | In progress | [Complete](p04-evidence.md#pricing-and-funding) | Owner and Portal · close P00-06, replay signed examples and qualify binding deployment rates. |
| [P04-02 Create auditable funding records](p04-usage-ledger.md#p04-02-create-auditable-funding-records) | P04-01 | In progress | [Complete](p04-evidence.md#pricing-and-funding) | Portal · reconcile verified purchases, grant origins, adjustments and refund evidence with the approved posting rules. |
| [P04-03 Evaluate applicable windows](p04-usage-ledger.md#p04-03-evaluate-applicable-windows) | P04-01, P02-01 | In progress | [Complete](p04-evidence.md#pricing-and-funding) | Portal · verify approved anchors, calendar, renewals and F14 restoration with the accepted account service. |
| [P04-04 Select eligible funding in order](p04-usage-ledger.md#p04-04-select-eligible-funding-in-order) | P04-02, P04-03 | In progress | [Complete](p04-evidence.md#pricing-and-funding) | Portal · repeat the [tie and shortfall checks](p04-evidence.md#policy-application) with signed precision examples and accepted price and account inputs. |
| [P04-05 Reserve and settle once](p04-usage-ledger.md#p04-05-reserve-and-settle-once) | P04-04, P01-06 | In progress | [Complete](p04-evidence.md#pricing-and-funding) | Portal · qualify durability, gateway status proofs, Redis failover and recovery under production constraints. |
| [P04-06 Expose account limits and warnings](p04-usage-ledger.md#p04-06-expose-account-limits-and-warnings) | P04-05 | In progress | [Complete](p04-evidence.md#controls-and-operator-views) | Relavium and Portal · compare R5-11 and P08-01 with the same account and term. See [private P06 controls](p06-evidence.md#consent-and-documents). |
| [P04-07 Track Free costs and exceptions](p04-usage-ledger.md#p04-07-track-free-costs-and-exceptions) | P04-05, P02-05 | In progress | [Complete](p04-evidence.md#controls-and-operator-views) | Portal · reconcile actual usage and late corrections and qualify operator notification delivery. |
| [P04-08 Contain abnormal daily spending](p04-usage-ledger.md#p04-08-contain-abnormal-daily-spending) | P04-05, P02-05 | In progress | [Complete](p04-evidence.md#controls-and-operator-views) | Relavium and Portal · qualify [K6](p00-reconciliation.md#owner-direction-for-r5-00) limits, series isolation and recovery, then repeat the scenarios. |

## P05

**Isolated implementation · 6 of 7 complete · 2026-12-24.** [PR 5](https://github.com/HodeTech/relavium-portal/pull/5) merged into Master at `ca505b8`. [Merge verification](p05-evidence.md#pr-5-merge-verification) covers P05-01 through P05-06 and the [review corrections](p05-evidence.md#pr-5-review). P05-07 has [Portal rehearsal evidence only](p05-evidence.md#client-handoff). Full acceptance requires the direct inputs, [additional prerequisites](#additional-prerequisites) and [phase exit](p05-inference-gateway.md#phase-exit).

**[Inference gateway and request safety](p05-inference-gateway.md)** · 7 tasks · Codex started P05-03 with the P03 stream on 2026-12-22 and the remaining work on 2026-12-23. The full task column tracks connected use.

| Task | Direct prerequisites | Full task state | Isolated delivery | Remaining evidence and owner |
| --- | --- | --- | --- | --- |
| [P05-01 Isolate provider access](p05-inference-gateway.md#p05-01-isolate-provider-access) | P01-06, P03-03 | In progress | [Complete](p05-evidence.md#capacity-and-custody) | Portal and owner · qualify each permitted destination, KMS custody, rotation and provider limits after P00-03 and P00-07. |
| [P05-02 Schedule work fairly](p05-inference-gateway.md#p05-02-schedule-work-fairly) | P04-05, P03-05, P04-08 | In progress | [Complete](p05-evidence.md#capacity-and-custody) | Portal · prove shared capacity across processes, failover, load and reviewed R5-00 safeguards. |
| [P05-03 Stream and finish requests](p05-inference-gateway.md#p05-03-stream-and-finish-requests) | P05-01, P05-02 | In progress | [Complete](p05-evidence.md#delivery-and-accounting) | Portal · verify authenticated transport, real timing, metering, cache, interruption and recovery per route. |
| [P05-04 Handle media and long-running jobs](p05-inference-gateway.md#p05-04-handle-media-and-long-running-jobs) | P05-03 | In progress | [Complete](p05-evidence.md#delivery-and-accounting) | Portal · qualify provider job identity, media transfer, cancellation charges and restart on each supported route. |
| [P05-05 Constrain fallback and abuse response](p05-inference-gateway.md#p05-05-constrain-fallback-and-abuse-response) | P05-03, P04-06 | In progress | [Complete](p05-evidence.md#delivery-and-accounting) | Codex · 2026-12-29 · [J16 Portal checks](uat-2026-12-28/qualification.md#j16--return-from-byok). Portal and Relavium repeat with approved routes, R5-00 policy and installed CLI. |
| [P05-06 Reconcile actual costs](p05-inference-gateway.md#p05-06-reconcile-actual-costs) | P05-04, P05-05, P04-07 | In progress | [Complete](p05-evidence.md#delivery-and-accounting) | Portal and billing reviewer · verify scheduled comparison with actual exports, invoices, escalation and corrections. |
| [P05-07 Prove the first Managed run](p05-inference-gateway.md#p05-07-prove-the-first-managed-run) | P05-06, P03-06, R5-13 | Blocked | [Portal rehearsal only](p05-evidence.md#client-handoff) | Relavium supplies R5-13. Portal and Relavium repeat on joint staging after P00-07 with a permitted Free route. |

## P06

**[Checkout, payment events and purchases](p06-checkout.md)** · 7 tasks

**Isolated implementation complete · 7 of 7 · 2026-12-27.** [PR 6](https://github.com/HodeTech/relavium-portal/pull/6) merged into Master at `e37b0bf`. The [merge checks](p06-evidence.md#pr-6-merge-verification) cover P06-01 through P06-07 under [ADR-0018](../decisions/0018-isolated-checkout.md) and [ADR-0019](../decisions/0019-merchant-boundary.md). Full acceptance requires the direct inputs, [additional prerequisites](#additional-prerequisites) and [phase exit](p06-checkout.md#phase-exit). The final column tracks the outstanding checks.

| Task | Direct prerequisites | Full task state | Isolated delivery | Remaining evidence and owner |
| --- | --- | --- | --- | --- |
| [P06-01 Bind the payment provider](p06-checkout.md#p06-01-bind-the-payment-provider) | P01-06, P04-02 | In progress | [Complete](p06-evidence.md#payment-authority-and-recovery) | Codex · 2026-12-25 · [Dodo offline profile](p06-evidence.md#dodo-protocol-rehearsal). Owner · confirm P00-02 and P00-07. Portal · qualify merchant capabilities and retries. |
| [P06-02 Define the billing profile and prices](p06-checkout.md#p06-02-define-the-billing-profile-and-prices) | P06-01, P02-02 | In progress | [Complete](p06-evidence.md#profile-and-prices) | Codex · 2026-12-29 · [Dynamic prices and billing](ux-2026-12-29/plan-catalog.md). Portal and merchant · verify recipient fields, tax, FX and written USD terms at P00-06. |
| [P06-03 Process payment outcomes once](p06-checkout.md#p06-03-process-payment-outcomes-once) | P06-01 | In progress | [Complete](p06-evidence.md#payment-authority-and-recovery) | Portal · verify authentic sandbox notifications, recovery and processor settlement. |
| [P06-04 Activate individual subscriptions](p06-checkout.md#p06-04-activate-individual-subscriptions) | P06-02, P06-03, P04-03 | In progress | [Complete](p06-evidence.md#terms-and-funds) | Portal · repeat all ten combinations on the approved rail with the supported client. |
| [P06-05 Accept manual top-ups](p06-checkout.md#p06-05-accept-manual-top-ups) | P06-02, P06-03, P04-04 | In progress | [Complete](p06-evidence.md#terms-and-funds) | Owner and Portal · qualify custom bounds, capture time, tax and receipts. |
| [P06-06 Separate saved methods and automatic purchases](p06-checkout.md#p06-06-separate-saved-methods-and-automatic-purchases) | P06-04, P06-05 | In progress | [Complete](p06-evidence.md#consent-and-documents) | Portal · prove mandates, default and backup behavior with P07-03 and qualify outcome delivery. |
| [P06-07 Deliver documents and payment history](p06-checkout.md#p06-07-deliver-documents-and-payment-history) | P06-04, P06-05 | In progress | [Complete](p06-evidence.md#consent-and-documents) | Portal · qualify issuer documents, protected downloads and [HodeConnect sender ownership](handoffs.md#hodeconnect-in-parallel). Retain the originals. |

**[PR 7 quality follow-up](p06-evidence.md#master-maintenance-after-pr-7) complete · 2026-12-27.** The [PR 8 merge verification](p07-evidence.md#pr-8-merge-verification) confirms the Master gate passed at `9a42318`. All five findings that failed the previous gate cleared. The 36 open SQL suggestions remain recorded.

## P07

**[Plan changes, renewals and refunds](p07-subscription-lifecycle.md)** · 7 tasks

**Isolated implementation complete · 7 of 7 · 2026-12-27.** [PR 8](https://github.com/HodeTech/relavium-portal/pull/8) merged P07-01 through P07-07 into Master at `9a42318`. The [merge verification](p07-evidence.md#pr-8-merge-verification) includes the [HodeConnect REST v2 rehearsal](hodeconnect-delivery.md#verification). Full acceptance still requires the direct inputs, [connected checks](p07-evidence.md#connected-acceptance) and [phase exit](p07-subscription-lifecycle.md#phase-exit).

| Task | Direct prerequisites | Full task state | Isolated delivery | Remaining evidence and owner |
| --- | --- | --- | --- | --- |
| [P07-01 Preview a transfer of paid value](p07-subscription-lifecycle.md#p07-01-preview-a-transfer-of-paid-value) | P06-04, P04-05 | In progress | [Complete](p07-evidence.md#paid-value-and-changes) | Portal and merchant · verify written tax, discount and rounding examples against receipts. |
| [P07-02 Commit or schedule a plan change](p07-subscription-lifecycle.md#p07-02-commit-or-schedule-a-plan-change) | P07-01, P06-03 | In progress | [Complete](p07-evidence.md#paid-value-and-changes) | Portal · qualify successful and declined plan changes and prevent processor proration. |
| [P07-03 Renew and recover a paid term](p07-subscription-lifecycle.md#p07-03-renew-and-recover-a-paid-term) | P07-02, P06-06 | In progress | [Complete](p07-evidence.md#renewals) | Portal and HodeConnect · verify mandates, backup outcomes, REST v2 reminder delivery and revocation. |
| [P07-04 Open a voluntary refund request](p07-subscription-lifecycle.md#p07-04-open-a-voluntary-refund-request) | P07-02, P06-07, P02-05 | In progress | [Complete](p07-evidence.md#refunds-and-restoration) | Portal · repeat with live grants, P06 receipts and the P08-04 support inbox. |
| [P07-05 Settle approved and external refunds](p07-subscription-lifecycle.md#p07-05-settle-approved-and-external-refunds) | P07-04, P07-03 | In progress | [Complete](p07-evidence.md#refunds-and-restoration) | Merchant and Portal · verify original-method return, remedies and chargeback evidence. |
| [P07-06 Correct usage and issue goodwill](p07-subscription-lifecycle.md#p07-06-correct-usage-and-issue-goodwill) | P04-04, P02-05 | In progress | [Complete](p07-evidence.md#adjustments) | Portal · qualify trusted evidence, staff revocation and recovery on the connected ledger. |
| [P07-07 Reconcile the customer lifecycle](p07-subscription-lifecycle.md#p07-07-reconcile-the-customer-lifecycle) | P07-05, P07-06, P05-06 | In progress | [Complete](p07-evidence.md#period-comparison) | Operating owner · reconcile authentic processor, supplier, bank and document exports. |

## P08

**[Customer experience, operations and support](p08-operations.md)** · 6 tasks

**Isolated implementation complete · 6 of 6 · 2026-12-28.** Codex started the [isolated work](../decisions/0021-isolated-operations.md) on 2026-12-27. [PR 9](https://github.com/HodeTech/relavium-portal/pull/9) merged P08-01 through P08-06 and the HodeConnect M4f changes into Master at `53ff9e2`. See the [merge verification](p08-evidence.md#pr-9-merge-verification). Full acceptance requires the direct inputs, the checks below and the [phase exit](p08-operations.md#phase-exit).

| Task | Direct prerequisites | Full task state | Isolated delivery | Remaining evidence and owner |
| --- | --- | --- | --- | --- |
| [P08-01 Complete the customer dashboard](p08-operations.md#p08-01-complete-the-customer-dashboard) | P02-02, P04-06, P06-04, P06-06, R5-11 | In progress | [Complete](p08-evidence.md#customer-history) | Codex · 2026-12-29 · [Dashboard and customer experience](ux-2026-12-29/customer-redesign.md). Relavium and Portal · compare the same account, term, limits, warnings and reset times with R5-11. |
| [P08-02 Explain historical usage](p08-operations.md#p08-02-explain-historical-usage) | P08-01, P05-06, P05-07 | In progress | [Complete](p08-evidence.md#customer-history) | Portal and Relavium · reconcile request details and corrections with the P05-07 first run and P05-06 costs. |
| [P08-03 Build operational views](p08-operations.md#p08-03-build-operational-views) | P02-05, P03-06, P07-07 | In progress | [Complete](p08-evidence.md#staff-operations) | Portal operations · verify historical amounts, grants and diagnostics with the accepted staff, model and financial readers. |
| [P08-04 Unify customer support](p08-operations.md#p08-04-unify-customer-support) | P02-05, P06-07, P07-04, P08-02 | In progress | [Complete](p08-evidence.md#support-and-language) | HodeConnect and Portal · qualify inbound threads and scoped replies, then verify the same refund case from both entry points. |
| [P08-05 Validate language, accessibility and privacy](p08-operations.md#p08-05-validate-language-accessibility-and-privacy) | P08-03, P08-04, P08-06 | In progress | [Complete](p08-evidence.md#support-and-language) | Codex · 2026-12-29 · [Portal UX delivery and local retests](ux-2026-12-29/delivery.md) · [J02 and J27 local retests](uat-2026-12-28/follow-up.md). QA complete spoken and physical checks, bilingual staff and connected checkout and status at P10-04. |
| [P08-06 Manage plans and customer changes](p08-operations.md#p08-06-manage-plans-and-customer-changes) | P08-03, P07-02 | In progress | [Complete](p08-evidence.md#staff-operations) | Codex · 2026-12-29 · [Plan editor and approved prices](ux-2026-12-29/plan-catalog.md). Billing and Portal · verify approved terms, notices, paid rights and renewal consent against checkout and usage limits. |

## P09

**[Promotions and contribution reporting](p09-campaigns.md)** · 5 tasks · [Isolated input review](p08-evidence.md#p09-input-review)

**Isolated implementation complete · 5 of 5 · 2026-12-28.** Codex started the [private implementation](../decisions/0022-isolated-campaigns.md) on 2026-12-28. [PR 10](p09-evidence.md#pr-10-merge-verification) merged it into Master at `b11b561`. Full acceptance requires the direct inputs, the checks below and the [phase exit](p09-campaigns.md#phase-exit).

| Task | Direct prerequisites | Full task state | Isolated delivery | Remaining evidence and owner |
| --- | --- | --- | --- | --- |
| [P09-01 Define campaign terms](p09-campaigns.md#p09-01-define-campaign-terms) | P02-05, P06-04, P04-02 | In progress | [Complete](p09-evidence.md#terms-and-audience) | Codex · 2026-12-29 · [Repricing and campaign review](ux-2026-12-29/plan-catalog.md). Portal and billing · validate approved terms, caps and loss review with the accepted staff and checkout profiles. |
| [P09-02 Target and distribute codes](p09-campaigns.md#p09-02-target-and-distribute-codes) | P09-01 | In progress | [Complete](p09-evidence.md#terms-and-audience) | Portal and HodeConnect · qualify separate campaign authority, consent at release, suppression, recovery and load isolation. |
| [P09-03 Redeem atomically](p09-campaigns.md#p09-03-redeem-atomically) | P09-02, P06-03 | In progress | [Complete](p09-evidence.md#reservation-and-spending) | Codex · 2026-12-29 · [T06 refusal and replay](uat-2026-12-28/financial-review.md#t06-regression-evidence). Portal and merchant qualify net prices, benefits, holds, duplicates, cancellations and late capture. |
| [P09-04 Apply credits at the correct rate](p09-campaigns.md#p09-04-apply-credits-at-the-correct-rate) | P09-03, P07-06, P04-05 | In progress | [Complete](p09-evidence.md#reservation-and-spending) | Portal and gateway · compare actual costs, expiring lots and customer deductions with the accepted journal. |
| [P09-05 Warn and report contribution](p09-campaigns.md#p09-05-warn-and-report-contribution) | P09-04, P08-03 | In progress | [Complete](p09-evidence.md#contribution-and-renewals) | Billing and operations · confirm the renewal denominator and reconcile joint reports with actual principal, fees, refunds and usage. |

## P10

**[Public individual pilot and M6](p10-pilot-release.md)** · 7 tasks · [Input review](p09-evidence.md#p10-input-review)

Prepare simulations under P00-08. Real qualification requires [P00-07](entry-review.md#real-integration) and the direct inputs below.

| Task | Direct prerequisites | State | Evidence or blocker |
| --- | --- | --- | --- |
| [P10-01 Qualify model recommendations](p10-pilot-release.md#p10-01-qualify-model-recommendations) | P05-07, C5-10 | Planned | Relavium and Catalog · installed CLI run and eligible release offers. |
| [P10-02 Measure capacity and cost](p10-pilot-release.md#p10-02-measure-capacity-and-cost) | P05-07, P08-03 | Planned | Portal operations · integrated run and verified operational views for load and cost comparisons. |
| [P10-03 Prove recovery and operating readiness](p10-pilot-release.md#p10-03-prove-recovery-and-operating-readiness) | P10-02, P07-07 | Planned | Portal and UptimeFinch · measured capacity, financial reconciliation and independent recovery drills. |
| [P10-04 Verify the full candidate](p10-pilot-release.md#p10-04-verify-the-full-candidate) | P00-07, P10-01, P10-03, P08-05, P09-05, R5-14, C5-10 | Planned | [Isolated UAT · 2026-12-28](uat-2026-12-28/report.md) · [29 December follow-up](uat-2026-12-28/follow-up.md) · Release owners still need one candidate across all 48 scenarios, including [campaign qualification](#p09), mail and status evidence. |
| [P10-05 Authorize and verify live checkout](p10-pilot-release.md#p10-05-authorize-and-verify-live-checkout) | P10-04 | Planned | Owner and billing · separate live authority and a reconciled controlled purchase. |
| [P10-06 Open the public pilot](p10-pilot-release.md#p10-06-open-the-public-pilot) | P10-05 | Planned | Release owners · signed go decision and public readback of compatible versions. |
| [P10-07 Review the first operating period](p10-pilot-release.md#p10-07-review-the-first-operating-period) | P10-06 | Later | Operations and billing · first-period cost, settlement, support and incident review. |

## P11

**[Organizations and Team Managed](p11-teams.md)** · 5 tasks

| Task | Direct prerequisites | State | Evidence or blocker |
| --- | --- | --- | --- |
| [P11-01 Separate workspaces and billing owners](p11-teams.md#p11-01-separate-workspaces-and-billing-owners) | P10-07 | Later | — |
| [P11-02 Assign and bill mixed seats](p11-teams.md#p11-02-assign-and-bill-mixed-seats) | P11-01 | Later | — |
| [P11-03 Enforce the shared budget](p11-teams.md#p11-03-enforce-the-shared-budget) | P11-02 | Later | — |
| [P11-04 Authorize Team Extra Usage](p11-teams.md#p11-04-authorize-team-extra-usage) | P11-03 | Later | — |
| [P11-05 Accept the Team workflow](p11-teams.md#p11-05-accept-the-team-workflow) | P11-04, R5-17 | Later | — |

## P12

**[Enterprise and first commercial release](p12-enterprise.md)** · 8 tasks

| Task | Direct prerequisites | State | Evidence or blocker |
| --- | --- | --- | --- |
| [P12-01 Qualify administration and deployment](p12-enterprise.md#p12-01-qualify-administration-and-deployment) | P11-01 | Later | — |
| [P12-02 Price service and contract terms](p12-enterprise.md#p12-02-price-service-and-contract-terms) | P12-01 | Later | — |
| [P12-03 Meter the Enterprise rate card](p12-enterprise.md#p12-03-meter-the-enterprise-rate-card) | P12-02 | Later | — |
| [P12-08 Fund the Enterprise balance](p12-enterprise.md#p12-08-fund-the-enterprise-balance) | P12-03 | Later | — |
| [P12-04 Approve and limit postpayment](p12-enterprise.md#p12-04-approve-and-limit-postpayment) | P12-03 | Later | — |
| [P12-05 Invoice and reinstate](p12-enterprise.md#p12-05-invoice-and-reinstate) | P12-04 | Later | — |
| [P12-06 Operate support tiers](p12-enterprise.md#p12-06-operate-support-tiers) | P12-02, P08-04 | Later | — |
| [P12-07 Accept the first commercial release](p12-enterprise.md#p12-07-accept-the-first-commercial-release) | P11-05, P12-05, P12-06, P12-08, R5-17 | Later | — |

## P13

**[Deferred decisions and future boundaries](p13-deferred.md)** · 3 tasks

| Task | Direct prerequisites | State | Evidence or blocker |
| --- | --- | --- | --- |
| [P13-01 Review optional service guarantees](p13-deferred.md#p13-01-review-optional-service-guarantees) | P10-07, P12-06 | Deferred | — |
| [P13-02 Revisit advertising imports](p13-deferred.md#p13-02-revisit-advertising-imports) | P09-05, P10-07 | Deferred | — |
| [P13-03 Scope future cloud execution](p13-deferred.md#p13-03-scope-future-cloud-execution) | — | Deferred | — |

## R5

**[Managed inference in Relavium](../../../Relavium/docs/roadmap/phases/phase-5-managed-inference.md)** · 18 tasks

| Task | Direct prerequisites | State | Evidence or blocker |
| --- | --- | --- | --- |
| [R5-00 Reconcile product decisions](../../../Relavium/docs/roadmap/phases/phase-5-managed-inference.md#r5-00-reconcile-product-decisions) | P00-05 | In progress | Codex · 2026-12-23 · [Owner direction and K6 handoff](p00-reconciliation.md#owner-direction-for-r5-00) · Relavium to reconcile shared clauses and qualify daily protection with Portal. |
| [R5-01 Baseline the client and assign contracts](../../../Relavium/docs/roadmap/phases/phase-5-managed-inference.md#r5-01-baseline-the-client-and-assign-contracts) | P00-08 | In progress | Codex · 2026-12-19 · [Source baseline and scope](p01-evidence.md#relavium-account-reader) · [Relavium · qualify the MVP tag and hosts](handoffs.md#resume-after-the-relavium-mvp) |
| [R5-02 Define the official provider reader](../../../Relavium/docs/roadmap/phases/phase-5-managed-inference.md#r5-02-define-the-official-provider-reader) | R5-01 | In progress | Codex · 2026-12-22 · Relavium · [isolated examples](p03-evidence.md) |
| [R5-03 Resolve and persist model choices](../../../Relavium/docs/roadmap/phases/phase-5-managed-inference.md#r5-03-resolve-and-persist-model-choices) | R5-02, P01-03 | Planned | — |
| [R5-04 Connect from Home and the CLI](../../../Relavium/docs/roadmap/phases/phase-5-managed-inference.md#r5-04-connect-from-home-and-the-cli) | R5-01, P01-03 | Planned | — |
| [R5-05 Keep sessions in host custody](../../../Relavium/docs/roadmap/phases/phase-5-managed-inference.md#r5-05-keep-sessions-in-host-custody) | R5-04, P02-03 | Planned | — |
| [R5-06 Offer Relavium in the provider picker](../../../Relavium/docs/roadmap/phases/phase-5-managed-inference.md#r5-06-offer-relavium-in-the-provider-picker) | R5-02, R5-05, C5-03 | Planned | — |
| [R5-07 Read the account catalog](../../../Relavium/docs/roadmap/phases/phase-5-managed-inference.md#r5-07-read-the-account-catalog) | R5-03, R5-06, P03-05 | In progress | Codex · 2026-12-22 · [Isolated account vectors only](p03-evidence.md#releases-and-readback) · Relavium to qualify the actual picker |
| [R5-08 Add ManagedGatewayProvider](../../../Relavium/docs/roadmap/phases/phase-5-managed-inference.md#r5-08-add-managedgatewayprovider) | R5-03, R5-05, P01-03 | Planned | — |
| [R5-09 Handle interruption and replay](../../../Relavium/docs/roadmap/phases/phase-5-managed-inference.md#r5-09-handle-interruption-and-replay) | R5-08, P05-03 | Planned | — |
| [R5-10 Preserve local execution and media](../../../Relavium/docs/roadmap/phases/phase-5-managed-inference.md#r5-10-preserve-local-execution-and-media) | R5-09, R5-07, P05-04 | Planned | — |
| [R5-11 Show limits and actions](../../../Relavium/docs/roadmap/phases/phase-5-managed-inference.md#r5-11-show-limits-and-actions) | R5-07, R5-09, P04-06 | Planned | Relavium · [CLI comparison needed for P08-01](p07-evidence.md#p08-input-review). |
| [R5-12 Respect paid selection and explicit return](../../../Relavium/docs/roadmap/phases/phase-5-managed-inference.md#r5-12-respect-paid-selection-and-explicit-return) | R5-11, P05-05 | Planned | — |
| [R5-13 Qualify the integrated CLI](../../../Relavium/docs/roadmap/phases/phase-5-managed-inference.md#r5-13-qualify-the-integrated-cli) | R5-10, R5-12, P02-04 | Planned | — |
| [R5-14 Prepare release and rollback](../../../Relavium/docs/roadmap/phases/phase-5-managed-inference.md#r5-14-prepare-release-and-rollback) | R5-13 | Planned | — |
| [R5-15 Qualify desktop integration](../../../Relavium/docs/roadmap/phases/phase-5-managed-inference.md#r5-15-qualify-desktop-integration) | R5-14 | Later | — |
| [R5-16 Qualify VS Code integration](../../../Relavium/docs/roadmap/phases/phase-5-managed-inference.md#r5-16-qualify-vs-code-integration) | R5-14 | Later | — |
| [R5-17 Support organization contexts](../../../Relavium/docs/roadmap/phases/phase-5-managed-inference.md#r5-17-support-organization-contexts) | R5-14, P11-01, P11-04 | Later | — |

## C5

**[The official Relavium provider](../../../relavium-catalog/docs/roadmap/phase-5-managed-inference.md)** · 10 tasks

| Task | Direct prerequisites | State | Evidence or blocker |
| --- | --- | --- | --- |
| [C5-01 Freeze the compatibility baseline](../../../relavium-catalog/docs/roadmap/phase-5-managed-inference.md#c5-01-freeze-the-compatibility-baseline) | P00-08 | In progress | Codex · 2026-12-22 · Catalog · [isolated examples](p03-evidence.md) |
| [C5-02 Validate a dedicated official source](../../../relavium-catalog/docs/roadmap/phase-5-managed-inference.md#c5-02-validate-a-dedicated-official-source) | C5-01, R5-02 | Planned | — |
| [C5-03 Prepare the official profile](../../../relavium-catalog/docs/roadmap/phase-5-managed-inference.md#c5-03-prepare-the-official-profile) | C5-02 | Planned | — |
| [C5-04 Curate technical model candidates](../../../relavium-catalog/docs/roadmap/phase-5-managed-inference.md#c5-04-curate-technical-model-candidates) | C5-03 | Planned | — |
| [C5-05 Build reproducible candidate revisions](../../../relavium-catalog/docs/roadmap/phase-5-managed-inference.md#c5-05-build-reproducible-candidate-revisions) | C5-04 | Planned | — |
| [C5-06 Deliver candidates to Portal](../../../relavium-catalog/docs/roadmap/phase-5-managed-inference.md#c5-06-deliver-candidates-to-portal) | C5-05, P03-01 | In progress | Codex · 2026-12-22 · [Isolated feed](p03-evidence.md) · Catalog loopback only |
| [C5-07 Display the approved public view](../../../relavium-catalog/docs/roadmap/phase-5-managed-inference.md#c5-07-display-the-approved-public-view) | C5-06, P03-05 | In progress | Codex · 2026-12-22 · [Projection](p03-evidence.md#releases-and-readback) · Catalog to qualify the storefront |
| [C5-08 Handle stale views and corrections](../../../relavium-catalog/docs/roadmap/phase-5-managed-inference.md#c5-08-handle-stale-views-and-corrections) | C5-07 | In progress | Codex · 2026-12-22 · [Isolated readback vectors only](p03-evidence.md#releases-and-readback) · Catalog to qualify connected refresh |
| [C5-09 Rehearse publication and recovery](../../../relavium-catalog/docs/roadmap/phase-5-managed-inference.md#c5-09-rehearse-publication-and-recovery) | C5-08, P03-05 | Planned | — |
| [C5-10 Return Catalog release evidence](../../../relavium-catalog/docs/roadmap/phase-5-managed-inference.md#c5-10-return-catalog-release-evidence) | C5-09, R5-07 | Planned | — |
