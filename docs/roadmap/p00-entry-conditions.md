# P00 — Scope and entry conditions

**Product Phase 2 · Build Phase 5 · Planning and review · 2026-12-19**

[Roadmap](README.md) · [Status and evidence](tracking.md#p00) · [Verification](verification.md)

Start isolated work under [P00-08](p00-entry-conditions.md#p00-08-authorize-isolated-development) while the owner handles the [three commercial workstreams](entry-review.md#owner-checkpoints). Product Phase 1 and R1 still apply before real integration. A controlled purchase and opening public sales each require a later decision.

Read the [pilot review](../pilot-launch-review.md), the [original compliance topics](https://github.com/HodeTech/Relavium/tree/development/docs/compliance) and the [compatibility findings](../catalog-audit-2026-12-19.md). Only references to restricted evidence belong here.

**Product decisions** [1–6](../analysis/private/product-decisions.md#16-product-customers-and-revenue), [18–22](../analysis/private/product-decisions.md#1822-extra-usage-and-top-ups), [25](../analysis/private/product-decisions.md#25-value-transferred-at-an-immediate-upgrade), [77](../analysis/private/product-decisions.md#77-gateway-sla-service-credit-basis), [78](../analysis/private/product-decisions.md#78-first-pilot-scope), [88](../analysis/private/product-decisions.md#88-pilot-managed-model-catalog), [119](../analysis/private/product-decisions.md#119-checkout-currency).

**For this phase** [Entry checklist](entry-review.md) · [External evidence](../reference/integration-evidence.md) · [Decision queue](../decisions/README.md)

## Work and acceptance

### P00-01 Confirm seller and territory coverage

Project owner to identify the operating company, software rights, contracting and invoicing parties, receiving bank, supported markets and settlement currencies. Engage the appropriate advisers on USD sales, cross-border data and consumer remedies.

**Acceptance.** A dated market matrix accounts for the path from a customer payment to a payout and refund. Ambiguous combinations have an owner and a disposition.

### P00-02 Secure one payment agreement

The project owner obtains written merchant-of-record (MoR) acceptance for subscriptions, margin on Managed inference, non-expiring prepaid purchases, gifts, separate automatic charges, saved methods, refunds, disputes and required documents. Identify the party handling sales taxes and chargebacks. Assess USD checkout including optional Link. [Owner decision · 2026-12-25](../decisions/0019-merchant-boundary.md) selects Dodo Payments first. This changes the earlier [order of evaluation](../decisions/README.md#approved-product-amendments) and preserves K5 purchase and refund rules. Obtain written acceptance for the whole model. Resolve a declined capability with the owner before considering an alternative. Keep one merchant per sale.

**Acceptance.** Attach the written capability matrix and merchant agreement reference. Confirm that the signing entity matches P00-01 at the R1 review. A country listing or technical feature alone cannot close this task. Escalate incompatible terms without dropping a feature.

### P00-03 Qualify provider rights

The project owner obtains written permissions. Build a register by provider account, host, deployment, model and region. Seek written permission for Relavium-owned keys, metered customer use, margins, recurring Free allowances, tools and permitted routing. Review geographic restrictions, training, retention, quotas and sub-processors.

**Acceptance.** Each route intended for initial use has a dated agreement reference and a review owner. Require no-training and DPA evidence by service tier. Apply the ADR-0015 exclusion for DeepSeek on EU or regulated data to initial and fallback routes. Unknown eligibility cannot authorize a restricted route. Leave all unqualified routes unavailable. Reopen review for a changed host or model.

### P00-04 Document data and operating controls

**Depends on** [P00-01](p00-entry-conditions.md#p00-01-confirm-seller-and-territory-coverage), [P00-03](p00-entry-conditions.md#p00-03-qualify-provider-rights).

Map account, support, payment, model and media data to processors, locations, retention, deletion and incident contacts. Prepare the DPA, public sub-processor list, KVKK and GDPR transfer review, residency position, acceptable use policy and SOC 2 Type II plan. Track controls and gaps for M6. Apply the [Enterprise evidence requirement](../reference/integration-evidence.md#enterprise-release-evidence) at P12-01 and P12-07.

**Acceptance.** Record reviewer approval, required disclosures and exceptions per market. Verify that local history stays local and that the description of provider retention matches each route.

**HodeConnect check.** Map [message families](../reference/hodeconnect.md#coverage-and-producer-requests) to approved recipients, sender domains, processors, retention periods, jurisdictions and incident owners. Include identity proofs, feedback, suppression, support content and campaign consent.

**UptimeFinch check.** Document the [UptimeFinch boundary](../reference/uptimefinch.md) for aggregated signals, public notices and separate subscriber consent. Record any unresolved processing conditions before sharing real data.

### P00-05 Reconcile existing contracts and decisions

Use the [reconciliation and R5-00 change list](p00-reconciliation.md) for the original references, owners and dispositions.

Record the boundaries of the three repositories against the original Phase 5 plan and ADRs 0011–0017. Identify one canonical home per API, catalog contract and usage unit. Resolve earlier .com addresses, password login, implicit routing, paid overage, daily caps and dashboard rules against the approved decisions.

**Acceptance.** A reviewed change list names the owner of each outdated reference and any required ADR. Preserve accepted ADR history. Send conflicts to [R5-00](../../../Relavium/docs/roadmap/phases/phase-5-managed-inference.md#r5-00-reconcile-product-decisions) and record the resolution before implementing the disputed behavior. Confirm the .ai destinations, explicit selection, funded spending and account reporting rules.

### P00-06 Settle financial edge cases

**Depends on** [P00-01](p00-entry-conditions.md#p00-01-confirm-seller-and-territory-coverage), [P00-02](p00-entry-conditions.md#p00-02-secure-one-payment-agreement), [P00-05](p00-entry-conditions.md#p00-05-reconcile-existing-contracts-and-decisions).

**2026-12-23 · Owner policy recorded.** [Portal ADR-0016](../decisions/0016-individual-pilot-policy.md) records K1–K5 for the individual pilot. Compare the [worked checks](verification.md#individual-pilot-policy-checks) with P00-01 markets and P00-02 written terms. Verify exact tariff and client conversion, tax treatment, rounding and the handling of intervening use while a timely claim awaits evidence. Record exceptions and return incompatible terms to the owner.

The product owner approved Option B for [F14](../analysis/private/product-decisions.md#refund-withdrawal-and-plan-changes) and [F17](../analysis/private/product-decisions.md#five-hour-window-start) on 2026-12-19. Check the [worked examples](verification.md#approved-product-amendments) against written merchant terms, supplied examples and the proposed accounting and client contracts. This is a policy review. Require clear written answers on material gaps. Repeat against the approved sandbox at P06-01 after P00-07. Verify [source ordering and shortfalls](../reference/money-and-entitlements.md#individual-admission) and [timely filing](../reference/commerce.md#purchases-and-timely-filing) against the approved direction.

**Acceptance.** Verify separate withdrawal and payment consent, restoration of paid time and first included dispatch across devices. Obtain written confirmation of the initial custom range separately from the six approved shortcuts. Sign off examples for January 31, leap years, repeated changes, concurrent requests, processor proration and credit above the next price. Require signed [checkout examples](verification.md#checkout-financial-checks) from the seller and merchant covering recipient, FX, tax, capture time, service dates, recharge consent, threshold and gross cap. Hold acceptance for any unconfirmed assumption.

### P00-07 Check Product Phase 1 and R1

**Depends on** [P00-01](p00-entry-conditions.md#p00-01-confirm-seller-and-territory-coverage), [P00-02](p00-entry-conditions.md#p00-02-secure-one-payment-agreement), [P00-03](p00-entry-conditions.md#p00-03-qualify-provider-rights), [P00-04](p00-entry-conditions.md#p00-04-document-data-and-operating-controls), [P00-05](p00-entry-conditions.md#p00-05-reconcile-existing-contracts-and-decisions), [P00-06](p00-entry-conditions.md#p00-06-settle-financial-edge-cases), [R5-00](../../../Relavium/docs/roadmap/phases/phase-5-managed-inference.md#r5-00-reconcile-product-decisions).

Collect the Relavium evidence that build phases 0–4 shipped and were exercised by real users. Check [R1 in ADR-0012](../../../Relavium/docs/decisions/0012-managed-inference-dual-mode.md) and [ADR-0015](../../../Relavium/docs/decisions/0015-managed-mode-data-handling-and-compliance.md). Record separate verdicts for written provider terms, the signed MoR agreement, DPA and published sub-processor list, data controls, commercial reconciliation and explicit authority to implement real integrations.

**Acceptance.** Only a dated, reviewed pass for every prerequisite opens real integration across all three repositories. A provider requiring an already live product before signing is an unresolved dependency. Record it and escalate without enabling a trial bypass.

### P00-08 Authorize isolated development

Record the owner's choice and the [shared amendment](../../../Relavium/docs/decisions/0252-allow-isolated-managed-development.md). Permit P01-01, R5-01 and C5-01 to begin independently. Follow the [isolated development rules](entry-review.md#isolated-development) for each downstream task. No dependency on P00-01 through P00-07 applies to this scope decision.

**Acceptance.** A dated owner decision identifies the permitted environments, excluded effects, evidence rules and point of return to P00-07. [Portal ADR-0007](../decisions/0007-isolated-development.md) records that decision. Environment checks belong to the implementing tasks.

## Phase exit

The owner can point to the exact contracting scope, permitted routes, reviewed financial examples and release prerequisites. P00-08 can open the isolated path independently. Only P00-07 closes the real integration review.
