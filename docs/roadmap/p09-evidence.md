# P09 private delivery and review

**2026-12-28 · Codex · Portal development** · [Plan](p09-campaigns.md) · [Register](tracking.md#p09) · [ADR-0022](../decisions/0022-isolated-campaigns.md) · [Scenarios 36–48](verification.md#campaigns-and-credit)

The initial comparison for [PR 10](https://github.com/HodeTech/relavium-portal/pull/10) spans `53ff9e2..bfba5e6`. The campaign implementation started after the P08 closure record at `5a055db`. [P00-08](entry-review.md#isolated-development) permits synthetic offers, local order evidence, disposable grants and private screens. The [P08 input review](p08-evidence.md#p09-input-review) supplied personal staff authority, paid start, order outcomes, journal, goodwill and investigation readers. Rechecked these inputs with the same checkout, staff and ledger suites. The exercise used no customer funds, live configuration or outbound messages. Changes are confined to Portal.

## PR 10 merge verification

**2026-12-28 · Codex · isolated pilot.** [PR 10](https://github.com/HodeTech/relavium-portal/pull/10) merged at 16:27:18 Istanbul time. [Master `b11b561`](https://github.com/HodeTech/relavium-portal/commit/b11b56115811bb2d42953b893af45624a9a6da8d) has parents `53ff9e2` and [`42a43f5`](https://github.com/HodeTech/relavium-portal/commit/42a43f54f8bcd1d703e158175fe7633fe63aed09). The merge and reviewed head share Git tree `d7e21db27a67602e1687ecb9dce486594dc4cdd3` and [build input digest](../../tools/source.mjs) prefix `727834cdb400`. All five [isolated deliveries](tracking.md#p09) are complete. The register lists the owners and evidence for full acceptance.

| Check and environment | Observation | Verdict |
| --- | --- | --- |
| Final PR · [package](https://github.com/HodeTech/relavium-portal/actions/runs/52298249797) and [analysis](https://github.com/HodeTech/relavium-portal/actions/runs/52298249734) | At `42a43f5` both workflows passed. Sonar measured 97.5% new coverage, 1.2% new duplication and 100% hotspot review. The 23 [SQL suggestions](#pr-10-analysis) remained open. | PASS |
| Clean merge · macOS arm64 | `pnpm run coverage` ran the [local suite](#verification) including the five builds, ledger and account restores, staff role changes and EN/TR customer journeys at 320 and 1180 px. Workspace coverage was 26,561 of 27,635 lines (96.11%) across 135 files. Node tools covered 5,307 of 5,607 lines. | PASS |
| Local previews and receiver | `pnpm run check:preview` and `node tools/customer-preview.mjs --check` passed. The [receiver](../../infra/hetzner/test-deploy) suite ran 55 cases with two platform skips. | PASS |
| UptimeFinch · offline | `pnpm run test:status` matched all four [reader revisions](../../tools/status-baseline.mjs) for scoped receipts, impact, recovery, gaps and withdrawal. | PASS |
| [Master validation](https://github.com/HodeTech/relavium-portal/actions/runs/52304763658/job/161760197322) · Ubuntu | Validation and packaging passed. The receiver suite ran 55 cases with one skip. All six static file digests matched across the PR package, the local merge build and the Master package. This comparison covers build artifacts only. | PASS |
| [Master quality gate](https://github.com/HodeTech/relavium-portal/actions/runs/52304763505/job/161760195746) · Ubuntu | The hosted suite measured 26,560 of 27,635 workspace lines (96.11%). Sonar reported 89.1% coverage in its own scope, 0.4% new duplication and 100% hotspot review. Reliability, security and maintainability each rated A. | PASS |
| [Master issue comparison](https://sonarcloud.io/dashboard?id=HodeTech_relavium-platform&branch=Master) | All 46 [previous IDs](#master-review) remained open. The 23 additional findings matched the final PR by file, rule and text range. All 69 were `plsql:S1192` repeated-literal suggestions. Sonar reported zero bugs and zero vulnerabilities. | PASS |
| Independent calculations | [F14](verification.md#f14-refund-withdrawal) gives $16 restored and $34 due monthly, $196.67 restored and $303.33 due annually. [F17](verification.md#f17-included-dispatch) resets at 18:55 after the 13:55 included send. Rechecked grant expiry, the $12 debit, 6/8 renewal rate, $900 contribution and 45 minutes of combined outage. | PASS |
| Roadmap review | Checked 116 tasks, 34 cross-project dependencies, 136 product questions and 48 scenarios. Direct and conditional graphs are acyclic. Local links, anchors and changed tables passed. | PASS |
| Helsinki dispatch · P01-05 | GitHub reported public visibility on 2026-12-28. [ADR-0011](../decisions/0011-portal-test-delivery.md#decision) requires private visibility before probe or publish. | BLOCKED |
| HodeConnect producer suite | No change to the mail adapter or paired runner since the [P08 merge review](p08-evidence.md#pr-9-merge-verification). Rerun for the matching candidate. The earlier result covers transactional purposes only. | NOT RUN |
| Connected environments | This review was limited to P00-08. No deployment, remote readback, installed CLI, real delivery, provider call or payment. Follow the [P10 gates](tracking.md#p10). | NOT RUN |

## Master review

Before implementation, checked [Master](https://sonarcloud.io/dashboard?id=HodeTech_relavium-platform&branch=Master) at `53ff9e211ab6a21b9c116bd505ae5f8447a43d6c` against the open issue ranges and related occurrences. All 46 results were `plsql:S1192` maintainability suggestions. The issue search returned no bugs or vulnerabilities.

| PostgreSQL migration | Open suggestions |
| --- | --- |
| 005 devices | 1 |
| 010 ledger | 2 |
| 011 limits | 12 |
| 012 activation | 4 |
| 013 journal guards | 5 |
| 017 subscriptions | 2 |
| 018 finance | 3 |
| 019 HodeConnect | 7 |
| 022 support | 10 |

Retained all 46. The repeated values include static predicates, JSON paths and literals in independent routines. A local variable cannot replace these across scopes. Rewriting applied migration files would diverge from installed history and a later migration would leave the flagged source intact. No suppression, reclassification, policy edit or remote status change. See the [original Master gate](p08-evidence.md#pr-9-merge-verification). See the separate PR analyses below.

## PR 10 analysis

[Hosted analysis at `b7ef7a1`](https://github.com/HodeTech/relavium-portal/actions/runs/52240191712) completed the browser journeys and measured 95.3% new coverage and 2.5% duplication. The gate failed on the implicit campaign ID sort. The follow-up orders normalized hexadecimal UUIDs with a fixed locale to match PostgreSQL lock order. It also separates decision, permission and checkout steps, handles text fields explicitly and simplifies rendering and state names. The staff permissions test at `e026488` checks the three campaign tables exempt from cross-schema denial for exactly the intended read and append access.

Of 51 findings, 27 were PostgreSQL repeated literals. The isolated candidate's new 028 validator reuses seven additional keys alongside `kind` across its allowlists and validation expressions. Keep the remaining field names and predicates explicit where they span independent SQL functions, constraints and triggers. In both report versions the grant allocation and refund receipt use the same field name for different amounts. Their units and sources remain separate. No change to Master migrations, analysis rules or remote dispositions.

The subsequent [package run](https://github.com/HodeTech/relavium-portal/actions/runs/52243258996) and [analysis](https://github.com/HodeTech/relavium-portal/actions/runs/52243258971) passed for `9260cde`. Sonar reported 95.5% new coverage and 2.4% duplication. Of the 51 PR findings, 23 remained, all PostgreSQL `S1192` suggestions in migrations 026–029 (7, 1, 14 and 1 respectively). These counts belong to that commit. The [merge review](#pr-10-merge-verification) verifies the final set.

[Packaging](https://github.com/HodeTech/relavium-portal/actions/runs/52291971408) and [analysis](https://github.com/HodeTech/relavium-portal/actions/runs/52291971410) passed for `4547e83` with 97.6% new coverage and 1.2% duplication. The scan reported no bugs or vulnerabilities. The 38 maintainability findings included the previous 23 and 15 new suggestions. The follow-up separates checkout response validation and review state, simplifies staff form errors and sign-out checks, and names the shared PostgreSQL values in the new migration and restore fence. The [final PR checks](https://github.com/HodeTech/relavium-portal/pull/10/checks) passed at `42a43f5`.

## Terms and audience

| Check and environment | Observation | Verdict |
| --- | --- | --- |
| P09-01 · 36 · [desk](../../tests/campaign-desk.ts), [checkout](../../tests/campaigns.ts) | $20 Plus less $4 collects $16. Renewal and reminder use $20. Annual Plus remains $200. An immediate transfer to $50 Pro leaves $34 due. A $10 Plus discount with $10 full provider spend and $0.50 fee requires explicit loss acceptance. Wrong review, changed estimate and stale revision fail. | PASS |
| P09-01 · [admin browser](../../tools/campaign-desk.mjs) | A shared offer lists different cuts for Plus and Pro. A loss on one plan blocks publishing both until acknowledged. A budget edit preserves the registration, start and end instants including milliseconds. The staff view retains the submitted decision during temporary unavailability and rechecks the same operator. | PASS |
| P09-02 · 39–42 · [cohorts and waits](../../tests/campaigns.ts), [deferred capture](../../tests/checkout.ts) | One, two, three and unrestricted uses respect shared capacity. Checked listed, unlisted, named, personal, newly registered and plan-specific terms. A second payer cannot use the first payer's code. Deferred activation, a refund pause, retry and actual exit have distinct outcomes. Withdrawal of consent or loss of eligibility stops local capture. A repeated handoff creates no second record. | PASS |
| P09-02 · campaign mail | [HodeConnect](../reference/hodeconnect.md#coverage-and-producer-requests) must qualify a separate promotional route and evidence of consent, suppression and eligibility at release. | BLOCKED |

## Reservation and spending

| Check and environment | Observation | Verdict |
| --- | --- | --- |
| P09-03 · 37–38 and [F09](review-actions.md) · two payers | Independently raced one slot with $10 available and a $4 discount, then two slots with only $4 available. Each produced one hold. The combined race submitted reversed code order. The winner held $4 and $5 through an unknown result. The slot-only race left $6. A separate $10 cut failed against $4. Refused same-type and non-combinable selections. Regular checkout stayed available. | PASS |
| P09-03 · [faults and cold restore](../../tests/campaigns.ts) | An interrupted grant rolled back plan activation and retained both holds. Cancellation released once. Late contradictory success stayed under review after another buyer paid. After restoring the encrypted cold copy of a stopped PostgreSQL cluster, replaying payment twice converted two holds into two paid records, one grant and zero new sends. Checked session and plan expiry while blocked and a single post-lock cutoff across UTC midnight. | PASS |
| P09-04 · 46–48 · [tied expiry](../../tests/money.ts), [ordering](../../tests/individual.ts), [ledger funding](../../tests/campaign-recovery.ts) | December 25 credits expire on January 1 and January 24 even after closure. Reversed goodwill and promotion order and checked issue order for tied expiry. A $5 eligible workload debits $12 from each isolated source in turn. Purchased funds stay untouched when an eligible grant covers the call. | PASS |
| P09-01 through P09-04 · [customer browser](../../tools/campaign-journey.mjs) | Reviewed credit before billing setup, refreshed changed terms, closed an offer before payment, checked combined quotes and annual restrictions. Recovered a lost grant response after navigation with a status read of the original operation. The browser did not submit a second grant. A decline preserves codes and a paid start clears them. | PASS |

## Contribution and renewals

| Check and environment | Observation | Verdict |
| --- | --- | --- |
| P09-05 · 43–44 · [controlled amounts](../../tests/campaign-report.ts) | Two redemptions, one subscription. $16 less a $1 example fee and $6 cost gives $9, then $7 after a $2 principal refund. $2,500 less $900 model cost, $100 fees and $100 refunds gives $1,400. A $500 expense leaves $900 and preserves the budget. | PASS |
| P09-05 · [database report](../../packages/database/migrations/029-campaign-report.sql) | The actual private rail uses a $0.50 fee. One joint sale produces $16 principal, $9 used budget and one fee. One $19.20 gross payout against a second taxed sale removes $16 principal. Grant usage remains attributable after renewal. Included use on the renewed interval stays outside the acquisition total. | PASS |
| P09-05 · 45 · [loss review](../../tests/campaign-desk.ts) | A negative $0.50 estimate requires acknowledgement of the exact reviewed terms. | PASS |
| P09-05 · [first renewal](../../tests/campaign-report.ts) · private convention awaiting commercial approval | Six renewals and two mature cancellations yield 6/8 (75%). One future and one unresolved outcome stay separate. An empty denominator is pending. Unsettled costs leave results provisional. A total outside the safe integer range is rejected. | PASS |

## Review decisions

Kept one implementation unit because publication, reservation, payment, grant creation and contribution use the same promise. A partial rollout would allow a confirmed price without a corresponding hold or cost. Three independent reviewers examined each round. The second round used fresh reviewers. The Portal implementer verified findings against the checkout and owns the fixes.

| Reviewed revision | Findings and correction | Retest |
| --- | --- | --- |
| `787c61a` · first round | [Checkout](../../apps/api/src/checkout/campaigns.ts) could target a term or session that expired while waiting or misclassify a paused account. Staff could publish a paid-only acquisition audience or lose instant precision. Fee calculations could disagree. Browser errors, lost replies and stale offers could mislead either operator or buyer. Fixed in `9ff1149`. | Independent slot and budget races, cold recovery, session and term boundaries, [staff edits](../../tools/campaign-desk.mjs) and [customer navigation](../../tools/campaign-journey.mjs). |
| `9ff1149` · second round | A deferred capture could still target a never-paid account. Authorization and reservation could span two cutoffs. A failed read could discard a staff decision or restore an obsolete grant review. Unified the database clock, clarified amounts before tax and bounded exact report totals in `5da9326`. | [Deferred activation](../../tests/checkout.ts), post-lock dates, [report arithmetic](../../tests/campaign-report.ts), read failures during both browser reviews and the full suite below. |
| `bfba5e6` · PR 10 external review | Session expiry lost a staff decision. A lock wait could consume the operation as a conflict. A page reload lost standalone credit recovery. History targeting ignored open subscriptions. Selected reports included other grants and hid early refunds. | [Staff recovery](../../tools/campaign-desk.mjs), [tab reload](../../tools/campaign-journey.mjs), [authority and range refusals](../../tests/campaign-desk.ts), [history and restore](../../tests/campaigns.ts), [report attribution](../../tests/campaign-report.ts). |

**Review reconciliation.** The older SQL already retained $0.875 of included cost on the acquired term after an upgrade with $1.875 of separate usage. The regression checks both distinct amounts, original income and fee, upgrade dispute and first renewal. Including only the later cost without the upgrade payment would mix two orders. The finance branch already checks campaign decision reuse. Tests cover both directions. The existing policy lock serialized competing draft writers. Keep reads under a shared policy lock and serialize equal read identities separately. PostgreSQL already returns `bigint` from `sum(integer)`. The new projection states the budget arithmetic width explicitly.

The review also checked selection and grant visibility after navigation, user changes, unavailable browser storage, malformed terms and authority changes. A second independent pass identified validation of discount alternatives and session expiry during a serialized read. Keep the [staff and customer evidence](#verification) separate from HodeConnect and production qualification.

**Review of `9260cde`.** A live edit intentionally returns the offer to draft. Require explicit pause confirmation and preserve previously funded terms. An interrupted submission retains its original decision through reauthentication. Check partial permission loss independently of the policy revision. The [staff browser](../../tools/campaign-desk.mjs) simulates partial permissions and temporary report failures. The [staff API](../../tests/campaign-desk.ts) tests actual grants and journal behavior. The personal fixture already targeted all accounts. Explicitly reject both crossed keys before consuming either. Keep administrative creation serialized by the existing policy lock.

Two independent follow-up reviews covered the customer and staff journeys, the subscription worker, campaign accounting and the restore fence. The first led to an explicit replay warning, a separate billing read during a credit status outage and a marker for the revised 029 report. The second found that an external dispute could outlive an unsent quote. Retain the hold through that dispute. Preserve an already authorized invoice or refund dialog when credit status is unavailable. Use actual recorded consent and a valid grant in the cross-payer checks.

The [recovery suite](../../tests/campaign-recovery.ts) exercises missing and inactive payers, an interrupted standalone grant, changed tax while waiting, per-account exposure, unchanged lots and the isolated merchant boundary. [Report fixtures](../../tests/campaign-report.ts) keep successor disputes and refunds separate from acquisition income. The first-renewal convention, fee and rate limits remain private pending qualification. Upgrade refund evidence is synthetic because the customer route excludes that operation.

**Workflow check.** The [access checklist](../../.agents/skills/portal-review-access/SKILL.md) now exercises pending campaign recovery across session and permission changes. The [money checklist](../../.agents/skills/portal-review-money/SKILL.md) now separates the last count from the last dollar and includes a deferred capture, post-lock time and combined restore. The old combined race could pass with either limit broken. The [skill index](../../.agents/README.md) and [compatibility entry](../../.agents/skills/portal-implement-task/SKILL.md) still lead to one implementation procedure. Walkthrough of [scope checks](verification.md#development-scope-checks) permits the disposable P09 replay with reviewed inputs and blocks a merchant sandbox or campaign sender without [P00-07](entry-review.md#real-integration).

## Verification

**Environment** · macOS arm64, Node 22.23.1, pnpm 10.34.10, Bun 1.5.0, disposable PostgreSQL, memory mirror and offline Chromium. [Reproduction](../runbooks/development-environment.md#reproduce-locally) requires a consistent workspace build before browser checks.

| Check and environment | Observation | Verdict |
| --- | --- | --- |
| `787c61a` · `pnpm run coverage` | Local CI passed. 25,285 of 26,433 workspace lines (95.66%). | PASS |
| `9ff1149` · local checks | Lint and type checks on the fix tree. Ledger seed and restore, rebuilt applications and account journeys passed. | PASS |
| `5da9326` · `pnpm run coverage` | Full local workspace CI including lint, types, stack, five builds, rollback, storage, ledger, account recovery and browser checks. 25,409 of 26,533 workspace lines (95.76%) across 135 files. Node tools covered 4,870 of 5,148 lines. Local coverage and hosted Sonar use different scopes. | PASS |
| `5da9326` · browser and preview | EN/TR personal checkout at 320 and 1180 px. Staff edits, keyboard interaction and temporary read loss. `pnpm run check:preview` checked six static files and both languages. | PASS |
| Independent calculations | [F14](verification.md#f14-refund-withdrawal) gives $16 restored and $34 due for the monthly example. The annual example leaves $303.33 due after $196.67. [F17](verification.md#f17-included-dispatch) gives an 18:55 reset from the 13:55 included dispatch. Rechecked dates, discount, grant rate and contribution examples separately. | PASS |
| Roadmap and workflow | Checked the register, all 116 tasks, 34 cross-repository prerequisite edges, 136 decision mappings and 48 scenario mappings. Both direct and conditional dependency graphs are acyclic. Checked changed tables, local links and anchors. | PASS |
| Original PR head `bfba5e6` · [package](https://github.com/HodeTech/relavium-portal/actions/runs/52182686657) | Hosted validation and packaging completed. | PASS |
| Original PR head `bfba5e6` · [analysis](https://github.com/HodeTech/relavium-portal/actions/runs/52182686757/job/161363637719) | The shared browser child exceeded 480 seconds and was stopped during sign-out. Sonar import did not start. The follow-up increases only this process budget, preserving per-action deadlines and all journeys. | FAIL |
| `accf8d3` · [analysis](https://github.com/HodeTech/relavium-portal/actions/runs/52238745015/job/161543095692) | Local coverage and preview passed. The hosted Turkish journey timed out waiting for the billing heading. The follow-up disables navigation during busy reads and checks the second failed status response before reload. | FAIL |
| `9260cde` · local full coverage | Workspace covered 26,019 of 27,158 lines (95.81%). Node tools covered 5,053 of 5,334 lines. A separate reviewer measured one fewer covered line. The two rounded percentages differ. | PASS |
| `0a075fc` · full follow-up | Local CI, account and ledger restores, both languages at both widths and the six-file preview passed. Workspace coverage was 26,529 of 27,601 lines (96.12%), Node tools 5,282 of 5,576. | PASS |
| [`356fe8c`](https://github.com/HodeTech/relavium-portal/commit/356fe8ca33f8888750cec27435f348f14c31bc24) · second review fixes | `pnpm run coverage` passed the complete local suite with input digest `61fce901ce0811801d26aeab39a896eed9886732c4d92119c0c8dfb6853320c9`. Workspace 26,530 of 27,603 lines (96.11%), Node tools 5,285 of 5,579. `pnpm test:accounts` exercised the signed-in EN/TR journeys at both widths. `pnpm run check:preview` separately verified six static files and EN/TR previews. `node tools/customer-preview.mjs --check` passed. | PASS |
| `e32b60f` · [hosted package](https://github.com/HodeTech/relavium-portal/actions/runs/52295148852) | The staff browser expected SPRING50 on page one. The fixture creates 21 campaigns, sorted by random UUID with 20 rows per page. The separate [analysis](https://github.com/HodeTech/relavium-portal/actions/runs/52295148838) passed and reported the previous 23 SQL suggestions and one optional chain in the checkout reader. | FAIL |
| `766c630` · pagination | Local coverage and both previews passed. The staff browser visits the second page, checks disjoint rows and follows the list until it finds the requested offer. No action deadline changed. | PASS |
| Other environments | No live deployment, remote readback, separate Redis failover or screen-reader certification. The in-process mail regressions ran. The separate HodeConnect producer suite was outside this change. | NOT RUN |
| Full acceptance | The [five remaining checks](tracking.md#p09) require accepted inputs, the connected route, approved commercial terms, separate campaign delivery and operating evidence. | BLOCKED |

**Exploratory observation only.** The original disposable PostgreSQL scale sample used 1,001 revisions and 101 live offers. Its fixture and timing script were not retained. Do not use those timings as acceptance or production capacity evidence. Repeat with measured campaign and report volumes during P10.

## P10 input review

**2026-12-28 · Codex · Portal `b11b561`.** Under [P00-08](entry-review.md#isolated-development), prepare [P10-01 and P10-02](p10-pilot-release.md#work-and-acceptance) in parallel. Recheck each input on the revision used for the exercise. Keep model rankings, measured capacity and release decisions open.

| Check and environment | Observation | Verdict |
| --- | --- | --- |
| P10-01 · input review only | The merge suite verified the [private offer feed](p03-evidence.md#releases-and-readback), publication, fallback and withdrawal. The [Portal rehearsal](p05-evidence.md#client-handoff) uses a scripted client. No eligible deployment or model ranking was established. | PASS |
| P10-02 · input review only | The [private gateway](../reference/inference.md#private-gateway-profile) suite exercised six plan ranges and five queue deadlines. Reviewed [operational readers](p08-evidence.md#staff-operations) and rechecked offline status. No sustained load measurement was taken. | PASS |
| P10-01 and P10-02 · connected qualification | Both require [P00-07](entry-review.md#real-integration) and P05-07 with Relavium's installed R5-13 CLI. Catalog supplies C5-10 for the eligible model set. Portal must qualify P08-03 for the measurement run. See the [register](tracking.md#p10). | BLOCKED |
| P10-04 · campaigns | The [Dodo path](../reference/commerce.md#campaign-transactions) rejects benefits. Qualify net charges, late outcomes and costs, the separate [promotional channel](handoffs.md#hodeconnect-in-parallel) and the first-renewal denominator before relying on the combined report. Repeat [scenarios 36–48](verification.md#campaigns-and-credit) on the same candidate as the other pilot checks. | BLOCKED |

Start with bilingual scripts for first-token time, task cost including retries, tool correctness and completion. Simulate 50, 150 and 300 streams under normal conditions and with one gateway unavailable. Record queueing, saturation, cost drift and stop conditions.

For [campaign recovery](../reference/data-ownership.md#campaign-recovery), race two buyers for one remaining benefit, interrupt the grant write, then restore a combined order with an unknown outcome. Preserve the original payment reference. Verify one payment, two reservations converted once, a single grant, no second dispatch and a joint report without duplicate costs. Confirm that a staff revision change or lost response cannot silently substitute new terms.
