# Financial review worksheet

**2026-12-29 · Individual pilot · USD · Synthetic examples** · [Engineering actions](actions.md) · [Owner decisions](owner-actions.md) · [Task register](../tracking.md)

**All financial examples await written review.** For each market and method, record seller, invoice issuer, reviewer, date, decision, restricted evidence reference and any variance. Keep agreements and payment data outside Git. The [P00-06 review](../p00-entry-conditions.md#p00-06-settle-financial-edge-cases) needs P00-01 and P00-02 evidence. P00-05 is Accepted. External testing also requires [P00-07](../entry-review.md#real-integration).

## Campaign orders for merchant review

For [P06-01](../p06-checkout.md#p06-01-bind-the-payment-provider) and [P09-03](../p09-campaigns.md#p09-03-redeem-atomically), review each new monthly Plus order separately. Principal equals the zero-tax quote. Gross amounts assume 20% tax. For refunds, assume a timely approved claim with 12.5% of monthly rights left and more than 12.5% of the month remaining.

| First order | Principal | Tax | Gross charge | Redemptions and grant on success | Principal refunded → cash returned |
| --- | ---: | ---: | ---: | --- | ---: |
| Regular price | $20 | $4 | $24 | None | $2.50 → $3 |
| $4 discount | $16 | $3.20 | $19.20 | One, no grant | $2 → $2.40 |
| $5 attached credit | $20 | $4 | $24 | One, one $5 grant | $2.50 → $3 |
| Both | $16 | $3.20 | $19.20 | Two, one $5 grant | $2 → $2.40 |

- **Merchant and billing.** Can the issuer match each quote, invoice, tax and payout, then renew at $20 plus applicable tax? Confirm fees, reversals and treatment of unused, spent or expired credit. The example grant runs 30 days from issue. A combined sale consumes $4 and $5 in separate budgets.
- **Operations.** Compare one order, one payment and one subscription through lookup, replay and restore. Preserve both reservations while status is unknown. Release once on definitive failure. Quarantine contradictory late success. Follow the [merchant examples](../../runbooks/merchant-qualification.md#required-merchant-examples).

## Seller and billing comparisons

Use [K1–K5](../verification.md#individual-pilot-policy-checks) and the [checkout cases](../verification.md#checkout-financial-checks) for boundary details. See [local comparisons](commerce.md#financial-controls-and-feature-coverage).

| Review | Expected comparison | Open evidence |
| --- | --- | --- |
| Time and service | January 31 → February 28 in 2027 or 29 in 2028 → March 31 UTC. A 13:55 included send starts the clock until 18:55. | Match activation, capture, notification, posting and service dates across devices. Confirm the full term after delayed posting. |
| Precision and funding | $0.12 per million at 2.4× gives 28.8 client micro-cents per unit. Preserve exactly or refuse. Half-even gives $10.00 and $10.02 for $10.005 and $10.015. $0.02 grant plus $0.10 authorized purchased balance covers $0.12. Refuse the whole request if one cent short. | Confirm tariff units, invoice recipient history, FX source and expiry, rounding and residual accounting. |
| Recharge | With a $2 threshold, settling from $2.01 to $2 triggers once. A $5 load at 20% needs $6 gross headroom. $5.99 fails. | Confirm independent consent, method changes, tax reapproval and pending exposure across UTC month-end. |
| Purchases | Confirm the $5–$200 custom range separately from six shortcuts. File on $20 one second before 168 hours with $8 pending. Preserve timeliness. Full release permits a $20 review. $2 verified use leaves $18 and precludes a voluntary refund. | Confirm the authoritative clock, intervening usage, unresolved claims and mandatory remedies. |
| Transfer and withdrawal | At zero tax, $16 paid with half the time and 80% of rights left transfers $8 toward $50. Collect $42, then $50 on an immediate unused move to $100. With 90% of monthly rights left, $200 × (11 + 24/30) ÷ 12 transfers $196.67 toward $500, leaving $303.33. | Verify no second proration. Refuse zero or negative amounts due. Compare [F14](../../reference/commerce.md#f14-acceptance-examples) payout versus restoration, including separate payment consent and the original deadline. |

## First renewal and contribution

**[P09-05](../p09-campaigns.md#p09-05-warn-and-report-contribution) · Approval pending before publication.** Six first renewals, two mature cancellations, one pending retry and one future term give **6 / 8 = 75%** under the [private convention](../../reference/commerce.md#private-contribution-report). An empty denominator shows pending. Billing and operations should confirm the rules for early refunds at maturity, upgrades, disputes, missing due dates and the three-day wait for an absent renewal. A posted successor refund changes retention without reducing acquisition income.

In the joint [report examples](../../../tests/campaign-report.ts), count a combined order once. With $16 principal, $1 fee and $6 actual cost, contribution falls from $9 to $7 after a $2 principal refund. Exclude tax, the $5 grant face value and any second discount deduction. The separate database example uses a $0.50 fee. Verify actual fee treatment and deduct external expenses once.

## T06 regression evidence

**Codex self-review · 2026-12-29 UTC · [P00-08](../entry-review.md#isolated-development).** Disposable Darwin arm64 checkout at `ee22a849` with [tests/campaigns.ts](../../../tests/campaigns.ts) as the only test or product edit, Git blob `e1082f7c74b61c6bc3718ba5c24efbf84cca44f6`. Frozen offline install. Synthetic checkout-1, individual-1, Dodo exchange, local rail, memory mirror and disposable PostgreSQL.

- **PASS · Local preparation.** 11:14:56–11:15:25. `pnpm lint`, `pnpm typecheck` and `pnpm build` completed. All five manifests matched on inputs. Independent fraction calculations confirmed the four illustrative charge and refund rows.
- **BLOCKED · First ledger attempt on this blob.** 11:15:25–11:17:31. The 120-second process limit stopped the run after staff checks, before a campaign result was logged.
- **PASS · [T06](execution.md#merchant-boundary) retry.** 11:17:37–11:19:17. A fresh `pnpm test:ledger` completed seed and cold restore under the same limit. The [ledger suite](../../../tests/ledger.ts) ran `campaignSuite → merchantBoundary` at a simulated 2027-01-31 09:00 UTC. The three valid zero-tax offers quoted $16, $20 and $16 on the local rail. Dodo product selection, preparation and start refused each. Replayed routed previews returned `ineligible`. Neither buyer had a dispatch, order, grant or plan change. Only after a new $20 regular quote and explicit consent did one synthetic payment post. Repeating consent and delivering success twice left one paid Plus order, no grant and zero redemptions.
- **BLOCKED · Connected P06-01 and P09-03.** Written merchant support and real integration approval remain outstanding. The local refusal establishes no vendor decision.

**Customer recovery, source review only.** The [routed view](../../../apps/api/src/checkout/store.ts) omits campaign controls. A preview with an offer maps to [409 ineligible](../../../apps/api/src/access/accounts.ts). [English and Turkish messages](../../../apps/portal/src/commerce.tsx) explain the codes are unavailable, no payment was taken and the customer can clear them to review the regular price. This wording does not identify a merchant limitation. Repeat the customer journey when a supported merchant path exists.
