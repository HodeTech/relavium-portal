# P06 isolated checkout evidence

**Updated 2026-12-27 · Portal engineering · [PR 6 merge verification](#pr-6-merge-verification) · [PR 7 quality verification](#pr-7-quality-verification) · Individual pilot**

All seven private checkout tasks are complete. The [register](tracking.md#p06) lists the evidence and owners still required for connected acceptance. Earlier entries below refer to their recorded revisions.

[Plan](p06-checkout.md) · [Register](tracking.md#p06) · [Decision](../decisions/0018-isolated-checkout.md) · [Capability matrix](../reference/commerce.md#isolated-checkout)

## PR 6 merge verification

**2026-12-27 · Codex · [P00-08 isolated development](entry-review.md#isolated-development).** [PR 6](https://github.com/HodeTech/relavium-portal/pull/6) merged at 00:11:57 Istanbul time (2026-12-26 21:11:57 UTC). [Master `e37b0bf`](https://github.com/HodeTech/relavium-portal/commit/e37b0bf4f738c2ce271d74660ed37cf43f210012) has parents `ca505b8` and `17e0eb6`. Its tree `30b19b1e65394802a3b491ec708ade463c71364d` matches the final PR head. All five review threads were resolved. See the [review and retest](#pr-6-review-and-retest) and [maintainability changes](#pr-6-maintainability-review).

| Check and environment | Observation | Verdict |
| --- | --- | --- |
| [PR validation](https://github.com/HodeTech/relavium-portal/actions/runs/52008461715) | Validation and packaging passed. CodeRabbit completed. The [final SonarCloud gate](https://github.com/HodeTech/relavium-portal/runs/160805329349) reported zero new issues after 133 on `a9bc014`, zero accepted issues and zero hotspots. | PASS |
| Sourcery · PR | Exceeded the automated review size limit. | NOT RUN |
| [Master validation](https://github.com/HodeTech/relavium-portal/actions/runs/52009336220) · Ubuntu | The isolated suites passed, including signed payment recovery, journal restore and protected documents at both viewport widths. The receiver suite reported 55 tests with one skip. The static package was built. | PASS |
| [Master SonarCloud](https://github.com/HodeTech/relavium-portal/runs/160808437514) | Gate passed. All 275 open code smells on the separate Master baseline were created before the PR's first commit. None of their reported lines overlapped additions in `ca505b8..e37b0bf`. Both analyses showed 0.0% coverage on new code. Test execution alone cannot establish measured coverage. | PASS |
| Clean merge · Darwin arm64 · Node 22.23.1 · pnpm 10.34.10 | `pnpm run ci` and `pnpm run check:preview` passed at `e37b0bf`. Disposable PostgreSQL, in-memory usage mirror, synthetic merchant, captured notices and EN/TR Chromium at 320 and 1180 px. | PASS |
| Static previews | The six files match across PR, Master and local builds. The [local archive and file digests](p02-evidence.md#pr-2-preview-digests) are unchanged. The previews exclude private checkout. | PASS |
| Roadmap verification | Checked local links and anchors, rendered tables in the edited guides, matched 116 task definitions and 34 cross-repository dependencies, and compared 136 product questions and 48 walkthroughs. Both the direct and conditional graphs remained acyclic. | PASS |
| Helsinki publication and host readback | Neither performed during this verification. | NOT RUN |
| [Connected checkout](p06-checkout.md#phase-exit) | P00-02, P00-06 and P00-07 remain open. Qualify the [merchant](../runbooks/merchant-qualification.md), actual client, issuer documents and [HodeConnect delivery](../reference/hodeconnect.md#checkout-notices) before claiming connected results. | BLOCKED |

**[P07-01 handoff](p07-subscription-lifecycle.md#work-and-acceptance).** Reuse the [P06-04 terms](#terms-and-funds) and [P04-05 reservations](p04-evidence.md#pricing-and-funding) only for private previews. Independent arithmetic against [decision 25](../analysis/private/product-decisions.md#25-value-transferred-at-an-immediate-upgrade) gives monthly Plus to Pro credits of $10 and $4, leaving $40 and $46 due. In the annual example six full months plus 20% of month six give `(6 + 0.2) × $200 / 12` before rounding, leaving $396.67 due. Use these figures as P07 acceptance examples. No plan change was performed.

## PR 7 quality verification

**2026-12-27 · Codex · [P00-08 isolated work](entry-review.md#isolated-development).** [PR 7](https://github.com/HodeTech/relavium-portal/pull/7) merged at 01:52:19 Istanbul time. [Master `f313196`](https://github.com/HodeTech/relavium-portal/commit/f31319679be13d5789f438d3727c24ce1c64e60f) has parents `e37b0bf` and `f33d222`. Its tree `bc9143974e0c7ad6487f7b510b9ea27f0484cf49` matches the reviewed head. The [PR 6](#pr-6-merge-verification) coverage integration and issue recount are complete. The Master quality gate failed.

The [CI workflow](../runbooks/development-environment.md#coverage-and-sonar) replaced automatic analysis. It imports measured lines from isolated Bun suites, Chromium journeys and Node tools. Capture each document before navigation. The [first CI scan](https://github.com/HodeTech/relavium-portal/actions/runs/52015033029) on `cada068` failed with 66.6% coverage on new code. Node tools accounted for 363 of the 510 uncovered lines. Measuring their execution separately and retaining browser hits across navigation kept the existing 80% gate and analysis scope intact.

| Check and environment | Observation | Verdict |
| --- | --- | --- |
| [PR head analysis](https://github.com/HodeTech/relavium-portal/actions/runs/52016544226) · `f33d222` | Sonar measured 88.5% new coverage (1,560 of 1,762 lines), zero new issues, zero new hotspots and 0.0% duplication. [PR validation](https://github.com/HodeTech/relavium-portal/actions/runs/52016544249) passed. | PASS |
| Clean merge · Darwin arm64 | `pnpm run coverage` passed with 15,783 of 16,298 mapped workspace lines and 3,510 of 3,742 Node tool lines. `pnpm run check:preview` passed. Receiver tests ran 55 cases with two native checks skipped (Caddy and systemd). | PASS |
| Local P07 inputs | Replayed [terms and funds](#terms-and-funds), [reservations and settlement](p04-evidence.md#pricing-and-funding) and restore with disposable PostgreSQL and synthetic payments. Checkout and protected documents passed in EN/TR at 320 and 1180 px. | PASS |
| [Master validation](https://github.com/HodeTech/relavium-portal/actions/runs/52020884521) · Ubuntu | All five builds and the isolated suites passed. Receiver tests ran 55 cases with one skip. The six [preview file digests](p02-evidence.md#pr-2-preview-digests) match the PR, local merge and Master builds. | PASS |
| [Master coverage import](https://github.com/HodeTech/relavium-portal/actions/runs/52020884562/job/160844731980) · Ubuntu | The isolated suites passed. Sonar imported LCOV for `f313196` without unresolved paths. Coverage was 85.8% (19,294 of 22,496 lines), above 80%. | PASS |
| [Master quality gate](https://github.com/HodeTech/relavium-portal/runs/160846816098) | Security C and reliability D missed the required A ratings. Maintainability, duplication, coverage and hotspot review passed. | FAIL |
| Roadmap verification | Checked links, anchors and changed tables. Matched 116 tasks, 34 cross-repository handoffs, 136 product questions and 48 scenarios. Both dependency graphs remained acyclic. | PASS |
| Helsinki dispatch · P01-05 | GitHub reported public visibility. [ADR-0011](../decisions/0011-portal-test-delivery.md#decision) and the [workflow](../../.github/workflows/helsinki-test.yml) require a private repository for probe and publication. The owner must reconcile visibility and the delivery decision before dispatch. | BLOCKED |
| Host readback, deployment and connected payments | Outside merge verification. [Merchant qualification](../runbooks/merchant-qualification.md) and [P00-07](entry-review.md#real-integration) still apply. | NOT RUN |

**Master findings.** The PR compared changes against Master. The Master gate used the previous-version period starting 2026-12-19 15:15:36 UTC. Of 275 prior issue IDs, 251 were no longer open and 24 remained (PL/SQL repeated literals). All 145 newly reported IDs point to eight files unchanged by PR 7. The 169 open findings consist of 164 maintainability suggestions, four security findings and one reliability finding. The PL/SQL analyzer reported partial parsing of PostgreSQL migrations. Keep the PostgreSQL replay checks.

**Follow-up from PR 7.** See the [maintenance review](#master-maintenance-after-pr-7) and [PR 8 verification](p07-evidence.md#pr-8-merge-verification) for the outcome. The initial review called for checking the two `S2612` test setup reports in [installation tests](../../infra/hetzner/test-deploy/test_install.py) and [receiver tests](../../infra/hetzner/test-deploy/test_receive.py). Both `S5332` reports point to the same HTTP configuration assertion in the installation tests. For `S2871` the review required deterministic [build input ordering](../../tools/source.mjs) across supported hosts before changing the comparator. The remaining maintenance work at `f313196` covered 136 Python test findings, four TypeScript findings and the 24 SQL literals.

**[P07-01 handoff](p07-subscription-lifecycle.md#p07-01-preview-a-transfer-of-paid-value).** Independent arithmetic reproduced the five [decision 25](../analysis/private/product-decisions.md#25-value-transferred-at-an-immediate-upgrade) amounts due ($40, $46, $50, $30 and $396.67). These are expected values for the planned preview. P06 retains the original payment and document. [P07-07](p07-subscription-lifecycle.md#p07-07-reconcile-the-customer-lifecycle) owns the later lifecycle comparison.

## Scope and inputs

Baseline `8896f5b` includes the [P05 merge](p05-evidence.md#pr-5-merge-verification). Before implementation the private build, `pnpm test` and `pnpm test:ledger` passed on the baseline. They rechecked P01-06 local safeguards and P04-02 funding. The [account suite](../../tests/accounts.ts), [ledger suite](../../tests/ledger.ts) and [gateway suite](../../tests/gateway.ts) retain the owner, window, settlement and dispatch checks. P00-08 permits private rehearsal. P00-02, P00-06 and P00-07 remain separate. No agreement, remote resource, real identity, provider callback, mail delivery or payment was used.

## Payment authority and recovery

**P06-01 and P06-03 · isolated PASS.** [Rail](../../tests/fixtures/rail.ts), [database tests](../../tests/checkout.ts), [schema](../../packages/database/migrations/014-checkout.sql). One committed order survives a lost handoff acknowledgement. Browser reload sees pending. A notification or status request initiates independent lookup. A routed posting requires both a signed final and a matching independent record. Wrong environment, owner, purpose, USD value, payment identity and pre-consent capture cannot grant rights. A compatible final can resolve uncertainty at the same or a higher serial. The accepted capture has its own serial. An older decline cannot release a verified capture while usage is open. A contradictory final is fenced for review. Identical repeats have one effect. A forced failure at the notice insert rolls back the journal and payment together. Conflicting reuse of a delivery ID preserves the conflicting observation. A new browser session after cold restore can retrieve the original document after lookup of the separately retained merchant fixture. Compare $10 gross, $0.50 fees and $9.50 payout twice. A changed payout fails. The UptimeFinch manual example excludes individual declines and delivery delays.

## Profile and prices

**P06-02 · isolated PASS.** [Private browser journey](../../tools/accounts.mjs) and [checkout contract](../../packages/contracts/src/checkout.ts). One business profile remains personal in authority. Germany suggests EUR. Changing to TRY, changing language and changing the synthetic rate keep the USD order fixed. The information control works with hover, focus and touch. Keep manual USD distinct from country selection. Legacy non-USD choices survive migration. Prior explicit USD and an untouched USD default were indistinguishable before 014. The fixture treats that initial USD as automatic until the customer chooses explicitly.

## Terms and funds

**P06-04 and P06-05 · isolated PASS.** [Plan matrix and payments](../../tests/checkout.ts). Check all five monthly prices and all five annual prices. January 31 at 09:00 UTC reaches February 28 at 09:00 monthly or January 31 the following year annually. Annual collection buys twelve monthly windows. Prior Free usage remains historical. The active account, paid selection and [concurrency](../../apps/gateway/src/schedule.ts) use the journal plan. A failed order changes no entitlement. Manual purchases keep the Free plan, do not enable spending or automatic purchases and retain the original capture time. Test all six shortcuts, $4.99 and $200.01 refusals and single-round ties at $10.005 and $10.015.

## Consent and documents

**P06-06 and P06-07 · isolated PASS.** Two competing triggers produce one automatic attempt. Temporary holds do not trigger a purchase. At 20% fixture tax a $5 lot reserves and commits $6 gross. Test a cap below that total, a tax change, reset with pending exposure, revocation after send, success and decline notices, manual funding at the cap and replay after refund. Cancellation and retry examples cover a return to Free before the next read. The policy simulation takes a supplied decline. P07 must verify the decline, retry authority and refund transitions.

View and download the original receipt and invoice through a newly authorized request. A recipient edit leaves historical text unchanged. Reject an unrelated owner and device session. At notice capture check the active scope and sharing state, then use the scope as the synthetic recipient. Opening a document rechecks the browser owner. A routed PDF also requires a fresh issuer read. The email link carries only the opaque document locator. Opening or downloading requires a current owner check. Account suspension stops new effects. P07-07 must repeat against actual lifecycle records. HodeMail qualification and legal document formats are outstanding.

## Checks and review

**Private implementation** `2df2c49` plus fixes `447400c`, `bdf70c0` and `d6f2e3d`. Two independent review rounds covered capture ordering, replay, member and session loss, consent transitions, role scope and recovery. Reviews found that a blocked capture could be displaced by an older decline and an already-refused confirmation could be replayed. Both now have database regressions.

**Browser implementation** `6a8c3f2` and fixes `e05a6ff` and `49aa644`. Two independent rounds covered bilingual operation, interrupted feedback, notice links, cross-tab state, price display and ledger-backed eligibility. Use these focused checks when repeating the [local runbook](../runbooks/development-environment.md#reproduce-locally).

| Check and environment | Observation | Verdict |
| --- | --- | --- |
| Local lint and type checks | Workspace, browser boundaries and input tracking | PASS |
| Private PostgreSQL and in-process mirror | `pnpm test:ledger` including legacy settings without a tax confirmation, a Free reservation above its ceiling admitted under One, and restart with an unresolved merchant intent | PASS |
| Private account service and offline Chromium | `pnpm build` and `pnpm test:accounts`. Migration lock, interruption and restore. Two tabs, keyboard, touch, 320 px Turkish and 1180 px English checkout, both languages at both sizes for existing account flows. Document refusal on account suspension and independent payment settlement | PASS |
| Offline UptimeFinch comparison | `pnpm run test:status` with four pinned local revisions. Billing impact remains a separate manually reviewed example. | PASS |
| Connected provider, real HodeMail and live charge | No external calls or real funds | NOT RUN |

**Workflow review.** The [money review](../../.agents/skills/portal-review-money/SKILL.md) now calls out the distinction between a proven unsent order and an unknown handoff, and a delayed decline while a capture waits for a hold. The first may release the slot. The latter cases require lookup. The isolated entry check and external stop in [implement-task](../../.agents/skills/implement-task/SKILL.md) still apply. No change to authority or the main workflow.

**External sandbox · BLOCKED.** The owner must provide the approved merchant and accepted P00-07 integration record. Portal must qualify the matrix and written financial rules, verify event authenticity, match processor fees, refunds, disputes and bank settlement, and qualify HodeMail suppression and protected delivery. Live collection is reserved for P10-05. This private result supplies only isolated P07 inputs.

**Review prompt.** Inspect the diff from `8896f5b`. Interrupt immediately before handoff and again after merchant acceptance. Confirm a new order is available only in the proven unsent case. Repeat lookup after restore, then change the recipient and verify the old document and one posting. Check the absence of a second recharge across two tabs.

## Dodo protocol rehearsal

**2026-12-25 · development · private · P06-01 through P06-07.** Starting from `2a496bc`, [ADR-0019](../decisions/0019-merchant-boundary.md) records the owner's choice of Dodo. The [merchant contract](../../apps/api/src/checkout/merchant.ts) and [Dodo adapter](../../apps/api/src/checkout/dodo) in `a18f964` use an in-process exchange and reserved origins. See the [protocol assumptions](../reference/dodo-payments.md) and [remaining work](../runbooks/merchant-qualification.md). No merchant system was connected.

Two independent review rounds covered the protocol, posting, failure recovery, scope, documents and product rules. Round one (`f9f223f`) retained early claims, kept completed purchases stable across later subscription changes and checked the product before handoff. Round two (`53b9949`) hid continuation after submission, held future service periods and mismatched methods, preserved claim lookup and excluded reversed lots from clean settlement.

| Environment and check | Observed result | Verdict |
| --- | --- | --- |
| Local types and input checks · `pnpm typecheck` | Both private profiles and their strict browser contracts compile. No merchant SDK or host configuration in the browser | PASS |
| Disposable PostgreSQL · `pnpm test:ledger` | [Order tests](../../tests/checkout.ts) and [synthetic issuer](../../tests/fixtures/dodo.ts). After a lost response, independent discovery alone leaves the order pending. Follow [missing delivery recovery](../runbooks/merchant-qualification.md#payment-confirmed-without-a-signed-delivery) for the original payment. A matching signed success, duplicate and restart yield a single $10 lot. A $9.50 payout matches a $0.50 fee. An unsupported adjustment or a reversed lot prevents a match. Two triggers yield one $5 purchase. A failed method check before start creates one failure notice and no charge | PASS |
| Dodo protocol matrix · `720231f` | All ten subscription prices and all six funding shortcuts at a synthetic 20% tax agree with the fixture. A change to EUR or a one-cent tax difference returns review for each item | PASS |
| Same private suite · compatibility and recovery | A minimal second issuer stub exercises only the single manual posting path. Wrong seller and legacy fallback fail before lookup. An early refund holds fulfillment. An incomplete processing result stays pending. A future service period cannot start a plan. Replaying the initial payment with cancellation scheduled for period end preserves the term and capture | PASS |
| Offline Chromium · `pnpm build` and `pnpm test:accounts` | [Private browser journeys](../../tools/accounts.mjs) cover a reserved checkout link and authorized PDF download at 320 px in Turkish and 1180 px in English. No external navigation | PASS |
| Dodo test environment | Written eligibility and accepted integration record are outstanding. Synthetic events cannot establish merchant behavior | BLOCKED |
| Live merchant, legal invoices, HodeMail and bank settlement | No credentials, real customers, delivery or cash movement | NOT RUN |

**Workflow review.** The [money review](../../.agents/skills/portal-review-money/SKILL.md) now exercises pre-association refunds, lifecycle changes and original-issuer recovery. Replaying a normal payment alone had missed those orderings. Local replay with the verified P01-06 and P04-02 inputs remains permitted under P00-08. Real integration still stops at the [entry review](entry-review.md#real-integration), including an external sandbox. The main procedure and its compatibility entry are unchanged.

**Review prompt.** Compare the diff from `2a496bc`. Deliver the refund before the payment can be associated. Inspect the retained case and the absence of a posted lot. Restart a second pending purchase with another issuer, verify no request reaches it, then recover the original order exactly once.

## PR 6 review and retest

**2026-12-26 · Codex · development · P06-01 through P06-07.** [PR 6](https://github.com/HodeTech/relavium-portal/pull/6) started from Master `ca505b8`. The review compared the three reports against `e390e14`. First pass `7c70375` covered merchant evidence, authority, UI and recovery. Independent second-pass reviews of the merchant, order and browser changes led to `a15016c`. This section supersedes earlier coverage claims for the affected cases. The private scope remains under [P00-08](entry-review.md). The browser and API are a matched pair.

| Check | Reproduction and result | Verdict |
| --- | --- | --- |
| Eligibility and consent | [Browser tests](../../tools/accounts.mjs) change the default in another tab and change tax while the review is open. Both cancel the draft. [Order tests](../../tests/checkout.ts) change membership during preparation and observe zero creates. A backup edit before automatic handoff preserves the crossing and requires consent. A 20% → 21% → 20% tax change also requires consent. | PASS |
| Order and delivery conflicts | [Order tests](../../tests/checkout.ts) hold a paid subscription behind usage, deliver serials 4 and 5 in either order after capture 3 and retry. A contradictory 4 prevents posting. An older 2 permits the original capture. Changed delivery bodies and event IDs reused across orders hold the affected records. An orphan collision in another scope cannot grant credit or change the first account. | PASS |
| Merchant and documents | [Dodo checks](../../tests/dodo.ts) and [database tests](../../tests/checkout.ts) cover the signed and independently read sides of a mismatch, an early reversal, a missing acknowledgement, monthly and annual prices, paged payouts and a second purchase followed by retrieval of the first invoice. The first purchase uses a hosted subscription in the invoice test. The local seller stub demonstrates one manual order only. | PASS |
| Upgrade and restore | [Ledger setup](../../tests/ledger.ts) seeds legacy currencies before 014 and a conflicting order before 016. A fresh success cannot settle the old conflict. After database restore the routed order uses a reconstructed seller fixture, a retained signed event and lookup. One posting, zero creates and an invoice for a new session. The prior session fails. | PASS |
| Plan and funding | [Gateway paidCapacity](../../tests/gateway.ts) exercises one device before and after purchase. A stale Free selection fails. Three One calls start and a fourth waits. [Checkout tests](../../tests/checkout.ts) check every monthly reset of each annual term. A correction restores the balance above threshold and usage on a second device triggers once. F14 holds subscription and automatic purchases while manual funding remains possible. | PASS |
| Account compatibility and browser | The [prior reader](../../tests/fixtures/account-ca505b8.ts) accepts both Free and paid views with checkout disabled. [Preferences](../../tests/accounts.ts) distinguish a deliberate USD choice from the country suggestion. Local checkout passed in English and Turkish at 320 and 1180 px. Hosted checkout and authenticated PDF passed at 320 px Turkish and 1180 px English. A session revoked during PDF retrieval prevents release. | PASS |
| Receipt link retest | From `d92db57`, reopening the same receipt without a reload timed out. With the fix, [Chromium](../../tools/accounts.mjs) reopened the receipt, kept `#billing` selected and restored keyboard focus to its history button after Close and Escape in English and Turkish at 320 and 1180 px. | PASS |
| Local workspace | `pnpm run ci` on `a15016c`, Darwin arm64 27.0.0, Node 22.23.1, pnpm 10.34.10, Bun 1.5.0, PostgreSQL 16.16, in-memory mirror, Playwright 1.66.1 and Chromium 161.0.8219.4. Lint, types, build, stack, contracts, storage, ledger and account rehearsals passed. `pnpm run check:preview` matched all six local files and opened both language variants. | PASS |
| Offline status consumer | `pnpm run test:status` compared four local UptimeFinch revisions. The [manual classification example](../../tests/fixtures/rail.ts) is separate. There is no automatic checkout incident publisher in this check. | PASS |
| Connected payment and mail | [P00-02, P00-06 and P00-07](p00-entry-conditions.md) still require written merchant and finance terms and permission for real integrations. See [qualification](../runbooks/merchant-qualification.md) and [HodeConnect handoff](handoffs.md#hodeconnect-in-parallel). | BLOCKED |

**Disposition of open questions.** Preserve the first verified occurrence on duplicate deliveries whose business fields agree. A new delivery timestamp alone is insufficient to change a capture. Never free a claimed payment solely because a checkout link expired. A pending payment requires proof from the original seller. A new merchant, catalog or vault configuration needs a reviewed transition. Approval of a backup after a verified decline belongs to P07. The P06 simulation does not verify merchant mandates. No external webhook router, real settlement statement or legal invoice was qualified here.

**Workflow review.** The [money checklist](../../.agents/skills/portal-review-money/SKILL.md) now distinguishes a changed body under the same ID from a repeat under another ID. The old checks could miss a conflict that only becomes visible on the next valid success. Reproduce both with the routed fixture, including a database restore. The [merge verification](#pr-6-merge-verification) records the subsequent Linux browser run.

## PR 6 maintainability review

**2026-12-27 · Portal engineering · development · private P06.** The [SonarCloud analysis](https://github.com/HodeTech/relavium-portal/runs/160798219109) on `a9bc014` passed its configured gate with 133 new code smells across 20 files. The review covered all 16 rules. No exclusions, issue dispositions or gate settings changed.

| Check | Evidence | Verdict |
| --- | --- | --- |
| Disposable PostgreSQL · `pnpm test:ledger` | [Checkout replay](../../tests/checkout.ts) covered the split payment checks, lost responses, duplicate posting prevention, backup consent, plan prices and restore. The pre-016 writer rejects a second open order and an unknown state. A historical opaque fingerprint survives migration while both new deliveries and conflict rows require a valid digest. | PASS |
| Local Chromium · `pnpm build` and `pnpm test:accounts` | [Checkout journeys](../../tools/accounts.mjs) verified method and receipt descriptions, pending status, repeated receipt links and keyboard return in English and Turkish at 320 and 1180 px. Hosted checkout used a synthetic issuer. | PASS |

The SQL edits are for fresh disposable stores in this unmerged change. Do not rerun these migrations on an existing writer. The payment rules, evidence requirements and [merchant entry conditions](../runbooks/merchant-qualification.md) remain unchanged.

## Master maintenance after PR 7

**2026-12-27 · Codex · development against Master `f313196`.** Recounted the 169 open findings by location and rule. The local changes cover 145 findings across eight files. The receiver tests specify only the disposable preview permissions, verify both expected private preview mappings and keep the public proxy checks. Their stub inputs use literals and bind each signal and archive case independently. Source fingerprints use ordinal path order across locales. The checkout conflict reader validates non-null order UUIDs. Three optional reads retain their existing rejection paths.

| Check | Result | Verdict |
| --- | --- | --- |
| Darwin · receiver tests, default and restrictive 077 masks | Both runs completed 55 cases with two native platform skips. The unexpected extra file remains readable in the fixture so rejection tests its name. | PASS |
| Darwin · lint and typecheck | Includes an independently ordered digest with tracked and untracked mixed-case inputs. | PASS |
| Round one · Darwin | Two setup cases failed under a group-writable mask. Scoped the later listener and home fixtures to owner access and reran 36 setup and receiver cases per mask (000, 002, 022 and 077). Independent ordinal comparison matched all 238 inputs. | PASS |
| Darwin · `pnpm test:ledger` | Gateway, merchant conflicts, checkout, journal seed and restore completed with the memory substitute. | PASS |
| Round two · Darwin | Fresh reviewers verified the ordering, scoped conflict handling and both preview mappings. All four masks completed 55 cases each with the native Caddy and systemd checks skipped. | PASS |
| [Master reanalysis](p07-evidence.md#pr-8-merge-verification) · `9a42318` · 2026-12-27 | Gate passed. Of the original 169 findings, only the 24 SQL suggestions below remained open. The merge added 12 reviewed SQL suggestions. | PASS |

**Retained SQL literals.** Reviewed all 24 PL/SQL S1192 suggestions in PostgreSQL history. Migration 005 (1) uses the same sharing state in DDL and device behavior. Migrations 010 (2), 011 (12) and 012 (4) match journal actions, session roles and receipt paths across grants, checks and separate functions. Migration 013 (5) matches JSON keys, types and settlement predicates across validation and indexes. A block-local constant cannot span those statements. Preserve the applied definitions and replay semantics. No Sonar issue status, scope, gate or rule was changed.
