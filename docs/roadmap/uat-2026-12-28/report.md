# Relavium Portal UAT report

**28 December 2026 · M6 individual pilot · HOLD**

**Recommendation to the release owners** — Withhold candidate approval, live checkout and public opening. Two reproducible messages can mislead customers about spending. The selected merchant path refuses campaign benefits. Real integration is still awaiting entry approval. **None of the 48 journeys has an accepted result on a common connected candidate.** No actual customer charge or unauthorized debit was observed.

[All 143 results](results.md) · [Plan](README.md) · [Recorded runs](execution.md) · [Review log](review.md) · [Register](../tracking.md#p10)

**29 December follow-up** · [Fixes, test results and remaining gaps](follow-up.md) · [Engineering actions](actions.md) · [Project owner actions](owner-actions.md)

Both customer messages passed local retests on 29 December. The counts and findings below preserve the 28 December baseline. Connected acceptance and release remain on hold.

## What the results cover

Codex and three independent reviewers used Portal development `dcb57a37010ba3e67cfeb728d6fcc208d769f4de` under [P00-08](../../decisions/0007-isolated-development.md). The working assumption for MVP is the [public individual pilot](../p10-pilot-release.md) with Free, five paid tiers, monthly and annual terms, and the CLI. See [frozen inputs](execution.md#frozen-inputs) for build hashes, releases, substitutes, sibling pins and migrations 001–030. No deployment, external sandbox, real provider, real payment, customer data or outbound messages were used. This review changed documentation only.

| Local evidence group | PASS | FAIL | BLOCKED | NOT RUN | Total |
| --- | ---: | ---: | ---: | ---: | ---: |
| [Numbered journeys](results.md#individual-journeys) | 45 | 2 | 1 | 0 | 48 |
| [Feature and operating checks](results.md#service-and-operation-checks) | 18 | 0 | 4 | 0 | 22 |
| [Supplementary controls](results.md#additional-controls) | 61 | 2 | 8 | 2 | 73 |
| **Indexed observations** | **124** | **4** | **13** | **2** | **143** |

A local PASS applies to the specific assertions recorded in the linked row. Some cases combine separate fixtures. Each row retains its missing steps, owner and repeat condition. E and F14 reflect the two defects below. These counts overlap in underlying tests and are unsuitable for a release pass rate. The [execution record](execution.md#commands-and-observations) separately retains setup failures, tool skips, historical comparisons and retries. [Coverage by task](scope.md) maps 116 tasks and 136 product questions. It includes later work for traceability.

## Findings requiring correction

### Model spending disclosure

**J02 · E · high priority · open · Portal P03-05 and P08-05, Relavium R5-06/07.** A Free customer with $12 of prepaid value and Extra Usage already enabled still sees “Confirmation required” on both off-list offers. A customer may select a paid model expecting another chance to decline. The manual path can use funds under the existing permission. [G6](gateway.md#spending-state-cross-check) showed identical labels across 20 configurations, including empty, daily-limited and revoked states. No unexpected debit was demonstrated.

- [Reproduction and expected behavior](gateway.md#model-consent-copy) compare enabled and disabled accounts before and after skipping setup, in English and Turkish at 320 and 1180 px. The label in [Models](../../../apps/portal/src/models.tsx) depends on inventory access. The [Portal shell](../../../apps/portal/src/portal.tsx) supplies no effective spending state to that view.
- Show whether selection requires consent or can spend purchased value now. Preserve explicit choice. Retest disabled, enabled, depleted, capped, revoked and stale states in both languages and widths. Compare actual CLI choice, pre-send notice, dispatch and balance on the same account. Include denial and automatic fallback separately.

### Refund currency disclosure

**J27 · E · F14 · high priority · open · Portal P08-05 with P07-04/05.** In all eight combinations of refund status, language and width, the help next to a $16 refund described a new USD charge. The approximate TRY 528 was correct. All four pending cases repeated the charge message when withdrawing the request, alongside the assurance that no payment would be made. A customer could abandon a valid withdrawal. The isolated accounting and restoration examples matched their expected amounts.

[Extended check U6](experience.md#refund-scope-cross-check) confirmed the same problem on manual top-ups. All 56 converted views across seven states, two payment types, two languages and two widths showed the charge message. All 56 USD-only controls omitted that help.

- [Reproduction and text](experience.md#refund-currency-disclosure) show that the [refund view](../../../apps/portal/src/refund.tsx) reuses [purchase help](../../../apps/portal/src/checkout-ui.tsx). Retain the currency and estimated conversion. Explain the return to the original method and avoid implying a new charge.
- Repeat the seven states for both payment types, keep and withdraw, keyboard, pointer and touch, USD-only and converted values, with a purchase as a control. Repeat J26–28 and F14 through support and payment history. Verify the original cutoff and the restored paid interval after separate Free use.

### Merchant handling of benefits

**J36–48 · F09 · X12 · known release blocker · P00-02, P06-01, P09-03/05.** [T06](execution.md#merchant-boundary) mapped ordinary monthly Plus before and after testing. Product selection refused the $16 discounted quote, the $20 subscription with a credit and the $16 combined offer. No send, charge or grant followed. This matches the [private contract](../../reference/commerce.md#private-campaign-protocol). The local protection worked. An eligible buyer still cannot complete these offers through the selected path.

Obtain the merchant decision and qualify the exact net amount and attached benefit. Never substitute a full-price purchase. Prove one capture, one entitlement and the correct number of grants across retries, unknown outcomes, cancellations, late success, refund and recovery. Compare fees and first-renewal reporting against the settlement source. Repeat all campaign cases on the same candidate.

## What worked locally

| Area | Observed result | Limit |
| --- | --- | --- |
| [Same-account service flow](execution.md#reproduce-t05) | All 60 combinations of three identity methods, two languages, five paid tiers and two durations completed device approval, Free use, purchase, paid use and revocation. 120 successful sends and 60 sales. Duplicate, stale and revoked attempts added no sends. Staff and customer histories agreed. | In-process adapters, synthetic rail, test clock and explicit mirror repair. The restored browser and CLI archive tests were separate runs. |
| [Access, support and usability](experience.md) | Tested owner separation, removed privileges, ticket transfer, private notes and device changes. The offline design sample completed 128 keyboard navigations in 16 configurations. The sample export and display both totaled 1,504 requests. | No deployed authentication, actual mail delivery, physical device, full browser zoom matrix or screen-reader review. The sample export does not establish a connected export. |
| [Money and subscriptions](commerce.md) | Checked contention, ordering, reversal, clamped month ends, refund races, reactivation, corrections, reporting and combined grant recovery. [Independent arithmetic](execution.md#arithmetic-cross-checks) matched six transfer pairs. | Exact $2 ordering was checked at allocation. The metered fixture produced $1.9999992. Signed examples and independent merchant settlement are outstanding. |
| [Publication and gateway](gateway.md) | 258 offer, plan and release combinations accepted the exact context fit and refused the excess. Unknown dispatch stayed pending. Separate checks covered media, cache, stop rules and availability overlap. | Real deployment eligibility, installed CLI behavior, bilingual task scores, prices and performance are unqualified. |
| [Build and recovery](execution.md#commands-and-observations) | Local coverage including CI passed. Five artifacts agreed. 26,559 of 27,635 measured workspace lines executed (96.11%). 53 receiver tests passed. Cold restore through validation and shutdown took 1,643 ms in R17. | Line coverage measures execution. Local restore cannot establish host or site recovery. Two native Linux checks and the pinned Redis mirror remain blocked. |
| [Demand and operations](execution.md#scheduler-rehearsal) | 180,000 simulated streams completed across 18 virtual-clock runs. All six overloads accounted for accepted, cancelled and busy requests. R13 exercised 2,500 Free accounts and the $1,250 historical alert. | Shared coordinator and artificial limits. No production throughput, actual failover, latency, headroom, expense or SLA conclusion. |

**Other differences.** R15 failed all six historical preview comparisons against `1143552`. R04 and a fresh Master `b11b561` build in R16 agreed on all six current entries. Retain the historical difference for review without inferring a new regression. The hosted quality assessment and Helsinki delivery were outside this run. Reassess [the previous quality and visibility concerns](../p09-evidence.md#pr-10-merge-verification) before external delivery.

## Release sequence

| Checkpoint | Verdict | Owner and evidence needed to resume |
| --- | --- | --- |
| [P00-07 real integration](../entry-review.md#real-integration) | BLOCKED | Seller, merchant and route rights P00-01/02/03 remain in owner review. P00-04 needs the data and operating controls plan. P00-05 is accepted in Portal, R5-00 still needs shared amendments. Finish P00-06 seller and merchant examples, Phase 1 and dated authority for the exact environment. |
| P05-07, R5-12/13/14, C5-10 | BLOCKED | Relavium must supply the installed client and rollback range. J16 lacks both default confirmation and opt-in return from BYOK on that client. Verify short and weekly recovery separately. Catalog and Portal must supply compatible approved offers and independent readback. |
| P10-01 model selection | BLOCKED | Portal, Relavium and Catalog qualify permitted routes and measure bilingual success, tool correctness, first-token time and cost including retries. See [family dispositions](gateway.md#model-evaluation-input). |
| P10-02 capacity and cost | BLOCKED | Operations needs P08-03 and actual quotas, topology, sustained normal and peak runs with gateway loss, delayed status data, export overhead and provider reconciliation. |
| P10-03 recovery | BLOCKED | Operations and billing need independent encrypted recovery, point-in-time restore, writer fencing, last reconciled posting, operator response and measured loss. Compare the 15-minute host, five-minute data loss and two-hour site targets. UptimeFinch H5 requires independent detection, delivery, outside read and fallback during joint identity and site loss. |
| P08-05 and P09-05 | BLOCKED | Retest both defects, privacy, accessibility, connected transaction history, the merchant cases and contribution reports. HodeConnect must qualify all purposes including inbound support and separately authorized promotional delivery with cancellation and suppression. |
| [P10-04 full candidate](../p10-pilot-release.md#p10-04-verify-the-full-candidate) | BLOCKED | Release owners freeze CLI, Catalog, services, migrations, policy, rates, labels, markets, mail and status. Repeat all 48 journeys and mandatory supplements. Match the P07-06 test correction to P08-02. Obtain separate access, privacy, consent, money, usage, recovery and operator reviews. |
| P10-05 controlled live checkout | BLOCKED | Owner and billing require an approved candidate and distinct live authority. Compare one controlled purchase, receipt, invoice, entitlement, gateway, dashboard and CLI. Verify replay grants nothing extra. |
| P10-06 public pilot | BLOCKED | Release owners require a signed decision and compatible public readback. Repeat registration, Free, purchase, BYOK, support, status fallback, campaigns and staff checks in both languages. |
| P10-07 and later | NOT RUN | Operations and billing review actual costs, statements, support and incidents after opening. Team, Enterprise, additional hosts and later cloud work retain separate acceptance. F19 and F21 await commercial qualification. |

## Stop and recovery

On a money discrepancy, consent mismatch, cross-owner exposure, divergent reader or uncertain recovery, stop new effects. Preserve operations, evidence, holds, revocations and confirmed postings. Look up outstanding provider and merchant outcomes by original identifiers before any replay decision. Keep ambiguous outcomes pending.

Follow the [release runbook](../../runbooks/release.md#if-a-release-fails). After campaign writes retain schema through 030 and the matched API, Portal, Admin and worker, then repair forward. An older build may resume only on a verified pre-expansion copy before new writes. Use corrective publication for models. Reconcile grants, payments, entitlements, notices and reports, compare the recovered readers and seek a fresh decision.

**Sign-off remains open.** This is a UAT recommendation by Codex. No release owner approval, live authorization, production configuration, operating lead or settlement date was supplied. Resume from the [checkpoint log](review.md) with fresh redacted evidence on the actual candidate. A material change invalidates affected downstream results.
