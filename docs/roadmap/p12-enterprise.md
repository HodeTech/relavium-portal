# P12 — Enterprise and first commercial release

**Product Phase 2 · Build Phase 5 · First commercial release · 2026-12-19**

[Roadmap](README.md) · [Status and evidence](tracking.md#p12) · [Verification](verification.md)

Enterprise pricing and contracts have their own basis. Evaluate against the [Enterprise workbook](../analysis/private/enterprise-ekonomi.xlsx) and [pricing study](../analysis/private/enterprise-fiyatlandirma-analizi.md). They are outside the individual pilot.

**Product decisions** [1–6](../analysis/private/product-decisions.md#16-product-customers-and-revenue), [52](../analysis/private/product-decisions.md#52-enterprise-platform-licensing), [53](../analysis/private/product-decisions.md#53-enterprise-service-options), [54](../analysis/private/product-decisions.md#54-enterprise-support-contacts), [55](../analysis/private/product-decisions.md#55-enterprise-monthly-platform-fees), [56](../analysis/private/product-decisions.md#56-enterprise-managed-usage-multiplier), [57](../analysis/private/product-decisions.md#57-enterprise-pilot-member-limit), [58](../analysis/private/product-decisions.md#58-enterprise-managed-usage-payment-terms), [59](../analysis/private/product-decisions.md#59-enterprise-postpaid-usage-limits), [60](../analysis/private/product-decisions.md#60-enterprise-postpaid-limit-ownership), [61](../analysis/private/product-decisions.md#61-enterprise-initial-credit-limits), [62](../analysis/private/product-decisions.md#62-enterprise-invoice-payment-period), [63](../analysis/private/product-decisions.md#63-overdue-enterprise-managed-invoices), [64](../analysis/private/product-decisions.md#64-resuming-postpaid-managed-usage), [65](../analysis/private/product-decisions.md#65-enterprise-minimum-contract-term), [66](../analysis/private/product-decisions.md#66-enterprise-platform-payment-schedule), [67](../analysis/private/product-decisions.md#67-assisted-six-month-prepayment-discount), [68](../analysis/private/product-decisions.md#68-enterprise-annual-prepayment), [69](../analysis/private/product-decisions.md#69-enterprise-support-hours), [70](../analysis/private/product-decisions.md#70-enterprise-weekday-support-schedule), [71](../analysis/private/product-decisions.md#71-enterprise-first-response-targets), [72](../analysis/private/product-decisions.md#72-enterprise-first-response-sla), [73](../analysis/private/product-decisions.md#73-managed-inference-gateway-availability-target), [74](../analysis/private/product-decisions.md#74-model-provider-outages), [75](../analysis/private/product-decisions.md#75-enterprise-gateway-uptime-sla), [76](../analysis/private/product-decisions.md#76-enterprise-gateway-uptime-guarantee-level), [77](../analysis/private/product-decisions.md#77-gateway-sla-service-credit-basis), [78](../analysis/private/product-decisions.md#78-first-pilot-scope).

**For this phase** [Customer navigation proposal](../standards/customer-workspaces.md) · [Exposure and rates](../reference/money-and-entitlements.md) · [Data authority](../reference/access-control.md) · [Service measurement](../reference/operations.md)

## Work and acceptance

### P12-01 Qualify administration and deployment

**Depends on** [P11-01](p11-teams.md#p11-01-separate-workspaces-and-billing-owners).

Deliver centralized administration, SSO, role boundaries, auditable actions and organization-level controls. Review identity lifecycle, data residency, retention and security evidence. Qualify shared tenancy and optional Relavium-operated dedicated environments from the same releases.

**Acceptance.** Test provisioning, offboarding, access review, isolation and recovery with both deployment profiles. Record unresolved contract-specific controls. For each Enterprise deployment verify [SOC 2 Type II evidence](../reference/integration-evidence.md#enterprise-release-evidence) against the service scope. Missing coverage holds that deployment. Customer self-hosting remains outside scope.

### P12-02 Price service and contract terms

**Depends on** [P12-01](p12-enterprise.md#p12-01-qualify-administration-and-deployment).

Support Self-Service and Assisted, their onboarding duties and monthly organization prices of $99 and $399 with no seat charge. Include BYOK-only members in the 300-member threshold. Route 301 or more to a custom quote. Keep usage separate.

**Acceptance.** Check monthly Self-Service and the Assisted six-month commitment with monthly payments or $2,394 upfront. Optional annual prepayment discounts the platform fee by 5% to $1,128.60 or $4,548.60. Verify that crossing 300 triggers no per-member charge.

### P12-03 Meter the Enterprise rate card

**Depends on** [P12-02](p12-enterprise.md#p12-02-price-service-and-contract-terms).

Bill actual Managed usage from request one at 1.24 times the provider's published API list price. Version the reference rate separately from actual procurement cost. Default to prepaid organization funds and exclude BYOK, seat fees and Team Extra Usage.

**Acceptance.** A $500 reference workload produces $620 usage and $719 or $1,019 total before tax on monthly terms, even if actual negotiated cost changes. No personal or Team debit is possible. Compare the [workbook](../analysis/private/enterprise-ekonomi.xlsx) at 250 members, $10 reference spend per Managed member and 0, 1, 2, 3 and 50 active members. Keep the Team minimum out of Enterprise pricing.

### P12-08 Fund the Enterprise balance

**Depends on** [P12-03](p12-enterprise.md#p12-03-meter-the-enterprise-rate-card).

Implement the [default prepaid path](../reference/money-and-entitlements.md#enterprise-prepayment) in parallel with the optional credit path. Require an authorized organization payer and verified funding. Show available, held and spent amounts with a traceable statement. Qualify payment methods, purchase terms, funding permissions and correction authority before enabling them. Keep platform fee collection separate from Managed funds.

**Acceptance.** Apply a $620 payment once across retries. Reserve and settle a $500 reference workload against it. Separately race two $12.40 requests for the last $12.40. Only one can proceed. Test refusal, ambiguous payment, interrupted execution, partial settlement, duplicate correction and a simulated change to credit with exposure. Verify the actual switch after P12-05 at P12-07. Reconcile to the original organization. There is no automatic credit, Team or personal fallback.

### P12-04 Approve and limit postpayment

**Depends on** [P12-03](p12-enterprise.md#p12-03-meter-the-enterprise-rate-card).

Require manual approval for each organization and for credit increases. Combine the administrator's monthly cap with Relavium's limit on unpaid invoices plus unbilled accrued usage. Reserve against both under concurrency.

**Acceptance.** A $1,000 monthly cap and $1,500 credit limit with $800 outstanding permit $700 initially. Partial payment restores credit only. Monthly reset never clears unpaid exposure.

### P12-05 Invoice and reinstate

**Depends on** [P12-04](p12-enterprise.md#p12-04-approve-and-limit-postpayment).

Close usage at month end. Apply 15 calendar days by default or separately approved 30 days. Notify on overdue status. Keep both limits during three calendar days starting the next day after due date. Pause new postpaid work on day four.

**Acceptance.** Partial payment leaves the pause in place. Confirmed clearance of every overdue amount automatically resumes within both limits. Non-overdue invoices still count toward credit. BYOK remains available.

### P12-06 Operate support tiers

**Depends on** [P12-02](p12-enterprise.md#p12-02-price-service-and-contract-terms), [P08-04](p08-operations.md#p08-04-unify-customer-support).

Route standard support for Self-Service admins and priority support for Assisted admins and designated technical contacts. Keep customer member administration with the organization. Count staffed weekdays 11:00–20:00 Türkiye time for first human responses.

**Acceptance.** Verify 8 and 2 staffed-hour targets over a weekend. An automated receipt does not stop the clock. Technical contacts gain no admin rights. Contractual response times and 24/7 critical coverage need separate quotes.

### P12-07 Accept the first commercial release

**Depends on** [P11-05](p11-teams.md#p11-05-accept-the-team-workflow), [P12-05](p12-enterprise.md#p12-05-invoice-and-reinstate), [P12-06](p12-enterprise.md#p12-06-operate-support-tiers), [P12-08](p12-enterprise.md#p12-08-fund-the-enterprise-balance), [R5-17](../../../Relavium/docs/roadmap/phases/phase-5-managed-inference.md#r5-17-support-organization-contexts).

Run individual, Team and Enterprise journeys with billing isolation, organization access, service readiness, member boundaries and recovery. Review actual contribution at 200 and 300 members and the 301-member quote path. Confirm required contractual and deployment evidence. Run the installed R5-17 client against actual test organization policies after P12-05. Prove personal balances remain intact on suspension and reinstatement.

**Acceptance.** Record a separate release decision for all three audiences. Validate prepaid and approved postpaid journeys including a change of mode with prior holds and liabilities, rate cards, support obligations and individual continuity. Recheck the P12-01 evidence for the actual release scope. Exercise the hold for missing, stale or out-of-scope evidence. No Enterprise SLA credit formula, advertising integration or cloud engine is required for the base offer.

## Phase exit

First commercial release acceptance is separate from M6. Optional guarantees depend on measured operations and their own contracts.
