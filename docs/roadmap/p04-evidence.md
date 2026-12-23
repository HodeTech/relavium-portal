# P04 · Private usage ledger evidence

**Updated 2026-12-23 · Codex · [PR 4 merge verification](#pr-4-merge-verification) · [register](tracking.md#p04)**

Initial isolated implementation · 2026-12-22 · `23cd366..1dfbbf3`

[ADR-0015](../decisions/0015-isolated-ledger.md) covers the technical decisions delegated for this exercise. [P00-08](entry-review.md#isolated-development) authorizes local substitutes. Read the [journal and limits profile](../reference/usage-ledger.md) for the time basis, units, interfaces, operator powers and recovery procedure. No real identities, external callbacks, model traffic, funds, publication or host changes.

## PR 4 merge verification

**2026-12-23 · Codex · P04-01 through P04-08 · [isolated individual pilot](entry-review.md#isolated-development).** [PR 4](https://github.com/HodeTech/relavium-portal/pull/4) merged at 06:20:58 UTC from `development` head `7b86536ab5cd6a113c3c012e498d37b87f5f4a99` into [Master `c78dbf2`](https://github.com/HodeTech/relavium-portal/commit/c78dbf268e9f4a7a4028c6fe665e0859792eab15). Both revisions have Git tree `98113051d3dfe6deb330d124ec5d029e41b58ee8`. Both review threads were resolved. See the [review corrections](#pr-4-review) and [remaining evidence by task](tracking.md#p04). Earlier results below apply to the named revisions.

| Check and environment | Observation | Verdict |
| --- | --- | --- |
| [PR validation](https://github.com/HodeTech/relavium-portal/actions/runs/51212775820) | Validation and packaging passed. CodeRabbit completed successfully. The [PR quality gate](https://github.com/HodeTech/relavium-portal/runs/158183726828) passed with 138 issues on PR changes. | PASS |
| Sourcery · PR | The review exceeded the service's size limit. | NOT RUN |
| [Master push](https://github.com/HodeTech/relavium-portal/actions/runs/51264883807) · Ubuntu x64 | All five applications passed validation and the static package was built. The receiver suite reported 55 tests with one skip. Upload and deployment were skipped. | PASS |
| [Master SonarCloud](https://github.com/HodeTech/relavium-portal/runs/158356039129) | The gate passed with 280 issues on the Master new-code baseline. Both analyses reported zero security hotspots and 0.0% new-code coverage. The two issue counts use different baselines. | PASS |
| Clean merge · Darwin arm64 · Node 22.23.1 and pnpm 10.34.10 | `pnpm run ci` and `pnpm check:preview` passed, including cold storage recovery, journal replay with an in-process mirror, account and device journeys in English and Turkish at 320 and 1180 CSS pixels. The [separate Redis exercise](#pr-4-review) used the ledger implementation before the final browser corrections. | PASS |
| Static previews | All six paths and SHA-256 values match across PR, Master and local builds. The local archive and its members match the [PR 2 digests](p02-evidence.md#pr-2-preview-digests). The private account and staff desks run in the isolated harness. | PASS |
| Documentation · local checkouts | Verified links, anchors, rendered tables, 116 task definitions, 34 cross-repository dependencies, 136 product mappings and 48 walkthrough numbers. The graph remained acyclic with conditional inputs. | PASS |
| Helsinki publication and served files | No dispatch or host readback in this review. Package identity alone cannot establish the active version. | NOT RUN |
| Connected [phase exit](p04-usage-ledger.md#phase-exit) | Binding rates, provider reconciliation, Redis failover, alert delivery, the CLI comparison and operational containment require the [remaining inputs](tracking.md#p04) and [integration clearance](entry-review.md#real-integration). | BLOCKED |

For the next private run, use the [P05 handoff](p05-inference-gateway.md#work-and-acceptance). Preserve the [operation and attempt identities](../reference/inference.md#identifiers-and-states) from admission through settlement. A missing response permits status lookup while exposure remains protected.

## Inputs and scope

The implementation uses the Portal tree following [PR 3](p03-evidence.md#pr-3-merge-verification). The local checks use Node 22.23.1, pnpm 10.34.10, the pinned Bun and PostgreSQL binaries on Darwin arm64, a private socket, UTC fixture clocks, captured notices and offline Chromium. Run from a stable checkout with the [development runbook](../runbooks/development-environment.md#reproduce-locally). Use synthetic attempt and scope identifiers only.

| Input at the Portal baseline | Isolated check | Verdict |
| --- | --- | --- |
| [P01-04](p01-evidence.md#storage-and-environments) and [P01-06](p01-evidence.md#safeguards-and-local-receiver) | Rechecked role bindings, protected history, restore fence, cancellation and local observation. Their full operational checks remain separate. | PASS |
| [P02-01](p02-evidence.md#account-and-onboarding) and [P02-05](p02-evidence.md#device-and-staff-inputs) | Rechecked personal scope, session checks, device loss and current staff authority on private services. | PASS |
| [P04-01 preliminary input](p03-evidence.md#intake-and-authority) | Used the versioned synthetic regional tariff and known quantities. Checked the approved 2.40× basis independently of illustrative P03 deductions. | PASS |

## Pricing and funding

| Task | Reproduction and observed result | Verdict |
| --- | --- | --- |
| P04-01 | [Rate replay](../../tests/money.ts) produced 128,000 then 256,000 provider micro-USD for the same input, 512,004 above the context threshold and 62 provider versus 112 reference for cached mixed usage. The original result stayed fixed. Missing, overlapping and expired prices stopped admission. | PASS |
| P04-02 | [Funding checks](../../tests/money.ts) and [database races](../../tests/ledger.ts) kept one purchased lot, correction and refund effect per intent. Conflicting redelivery failed. A grant could not become a purchase refund. A correction restored the purchased value without rewriting the charge. | PASS |
| P04-03 | Checked all six plan shapes, Free 0.50 / 0.125 / 0.01875 and Plus 10 / 3.50 / 0.875 USD ceilings, leap dates, renewal, pause, restoration and exact boundaries. Fifteen reserved Pro calls across two devices produced one shared start and 3,000,000 held provider micro-USD. | PASS |
| P04-04 | $12 of each balance funded $5 provider cost. Grants followed expiry and issue order. A later settlement split 48 customer units into 20 goodwill, 10 promotional and 18 purchased. No cap reset on top-up. Included usage returned on reset. | PASS |
| P04-05 | Two gateways competed for one $12 purchase. Only one could reserve the maximum. After a lost cache acknowledgement, the writer retained the reservation and refused a divergent mirror. One committed send, proof of non-execution, one replacement and duplicate receipts led to one $6 deduction. A separate unknown submission survived cold recovery and settled against its original interval. | PASS |

## Controls and operator views

| Task | Reproduction and observed result | Verdict |
| --- | --- | --- |
| P04-06 | [Controls](../../tests/limits.ts), [device actions](../../tests/devices.ts) and [browser checks](../../tools/accounts.mjs) covered partial and full holds, consent replay, old and conflicting edits, disabling and restoring limits, scoped reads across device rotation and [80% and 100% examples](../reference/usage-1.json). Verified late grant expiry, uncertain lookup and the minimum mixed deduction. EN/TR private views ran at 320 and 1180 px with keyboard confirmation, a Free account and a synthetic Max view. | PASS |
| P04-07 | The [reducer](../../tests/limits.ts) simulated 2,500 Free accounts at $0.20 and $0.50. $400 approached the target, $500 reached it and $1,250 exceeded it. A [separate database rehearsal](../../tests/portfolio.ts) loaded 2,500 scopes with 85 journal entries each, 70,000 settlements and a historical $1,250 alert. The owner saw the alert. An existing scope retained included access and a new account enrolled on that writer. | PASS |
| P04-08 · explicit test profile only | [Max replay](../../tests/limits.ts) separated a burst from an identified series and preserved pending exposure across midnight. The [private writer](../../tests/ledger.ts) retained a Pro incident across restart and cache repair. Unrelated scopes and reconciliation remained available. The wrong actor and a stale case failed. Owner review restored access once. A stopped-loop decision requires matching queued work to be cleared. | PASS |

## Review and verification

Each step had a committed implementation, two independent rounds with fresh agents and a correction commit after each round. Portal owns the fixes. These checks do not replace owner PR review.

| Step | First round | Second round |
| --- | --- | --- |
| Ledger · `d55e52c` | Money, storage and metering review. `0683467` constrained replacement authority, preserved renewal clocks and exact corrections, fixed mirror disagreement and strengthened the restore fence. | New money and storage reviews. `94ffa97` retained economic redelivery aliases, separated producer roles and kept independent funding available during an uncertain included start. |
| Limits and operations · `bf66d43` | UI, API and controls review. `1ce435c` preserved pre-expansion receipts, bound edits to the viewed term and revision, retained rejected operations and added owner-only incident evidence and audit. | New contract, UI and reporting reviews. `1dfbbf3` corrected paid and mixed-funding disclosure, grant deadlines, prefunded accounts, full holds, accessible confirmation, cross-journal staff operation reuse and stopped-loop recovery. Added a separate reporting projection and load check. |

| Check and revision | Observation | Verdict |
| --- | --- | --- |
| Intermediate step 2 reader | A seed and restore run spanned a changed settlement format. Byte replay refused the old result. Preserved the original receipt shape and added a 010-to-011 compatibility check. | FAIL |
| Initial load check during round two | The fixture first double-encoded its row set. Correcting the binding exposed a report timeout. An isolated read-only execution plan measured 47.68 s for the historical join alone. This was an operator availability failure. | FAIL |
| `pnpm test:ledger -- /absolute/path/to/redis-7.2.17/src --portfolio` · tree committed as `1dfbbf3` | Disposable Redis on a Unix socket, PostgreSQL, restart, old receipts, split attribution, idempotent backfill and enrollment passed. The new full owner read took 20 ms in one local run under the unchanged three-second statement limit. The two timings measure different operations. Neither is a production latency claim. | PASS |
| `pnpm run ci` · `1dfbbf3` | Lint, types and input checks, private stack, five builds, contract and consumer tests, storage, ledger with in-process mirror, account migrations, recovery and browser journeys. | PASS |
| `pnpm check:preview` and `node tools/customer-preview.mjs --check` · `1dfbbf3` | Local static package and independent customer design regression. Private entries stayed outside the public builds. | PASS |
| Binding financial acceptance | Owner and Portal must close [P00-06](p00-entry-conditions.md#p00-06-settle-financial-edge-cases) and reconcile signed examples. The owner subsequently approved [K1–K4](#owner-policy-comparison). Merchant qualification remains open. | BLOCKED |
| Operational intervention | Relavium and Portal need the [R5-00 policy](p00-reconciliation.md) and a repeat of P04-08 against approved evidence. No automated live threshold exists. | BLOCKED |
| Connected, staged and production checks | [P00-07](entry-review.md#real-integration) and the applicable prerequisites remain outstanding. No live client, Redis failover, provider, merchant, HodeMail, deployment or external alert was exercised. See [remaining task evidence](tracking.md#p04). | NOT RUN |

The documentation check covered local links and anchors, rendered tables, 116 tasks including conditional prerequisites, 34 cross-repository edges, 136 product mappings and 48 scenario numbers. The 13 skill entries and the compatibility entry resolved. These are structural checks only.

## Owner policy comparison

**2026-12-23 · Codex · Portal `cee324b` · Node 22.23.1 · isolated synthetic accounts.** After [K1–K6 approval](../decisions/0016-individual-pilot-policy.md), reran [money examples](../../tests/money.ts) and [limits](../../tests/limits.ts). Both passed for the original behavior. Compared the [new examples](verification.md#individual-pilot-policy-checks) with the existing writer. These observations preserve the original verdicts and identify the checks to repeat.

- **P04-01/03.** January 31 clamped and returned to March 31 for 2027 and 2028. The [private account desk](../../apps/api/src/ledger/desks.ts) then used identity creation time. The fixed units could not represent the fractional K2 example.
- **P04-04.** With $0.03 of included room, the writer refused a $0.05 maximum. After exhaustion a $0.02 grant plus $0.10 purchased succeeded and $0.09 purchased room refused the same request. [Equal timestamps](../../apps/api/src/ledger/funds.ts) still refused both a grant tie and a purchase tie. The [follow-up](#policy-application) checks durable posting order.
- **P04-08.** Three $0.0001 attempts did not qualify for the explicit [fixture](../../apps/api/src/ledger/controls.ts) alone. With $0.0297 of unrelated activity, the same three references qualified on explicit submission. No automatic incident occurred. Portal and Relavium must repeat the scoped containment and recovery checks after R5-00.

## Policy application

**2026-12-23 · Codex · development · `f79d1b7..305a847` · isolated P04.** Used the same private inputs above. Implemented [ADR-0016](../decisions/0016-individual-pilot-policy.md) at the journal and usage boundaries. Run [the ledger suite](../runbooks/development-environment.md#reproduce-locally) for the [individual examples](../../tests/individual.ts), [financial cases](../../tests/money.ts) and [database races](../../tests/ledger.ts). Follow the [writer transition](../reference/usage-ledger.md#policy-transition) for recovery.

| Check | Observed result | Verdict |
| --- | --- | --- |
| K1 · P04-03/05/06 | An earlier identity creation timestamp did not set the Free clock. Two concurrent reads created one term at verified membership activation. An unrelated session and a false anchor failed. January 31 clamped in both 2027 and 2028 and recovered in March. The final second, the exact boundary, unresolved legacy sends, both settlement orders, two devices and repeated returns to Free preserved the correct windows. | PASS |
| K2 · P04-01 | Rejected 12 micro-cents per unit even for 25 units because a one-unit partial receipt would lose precision. Checked reference and long-context prices independently. At 100 micro-cents per unit the same quantity cost exactly 25 provider micro-USD. Reusing the revision with a different unit failed. | PASS |
| K3 · P04-02/04/06 | A $0.05 maximum with $0.03 included room failed without a debit. After exhaustion $0.02 grant plus $0.10 purchased covered $0.12. With $0.09 purchased the journal stayed unchanged. Equal-time grants and purchases followed posting order despite a duplicate. Two devices reserved the first and second tied purchases exactly once. Order survived restart. The old tied view advanced sequence before changing the decision. | PASS |
| K4 · P04-03 | Annual Plus to monthly Pro failed mid-term and succeeded at expiry. A monthly-to-annual same-plan change worked. Ordinary renewal 1 ms or 999 ms into the anniversary second retained weekly and five-hour usage. A new term after a gap followed a separate path. | PASS |
| K5 · P04-02/05 | Filed one second before 168 hours with $8 held on a $20 lot. A $0.000004 grant covered the first 40 customer units so the purchase amounts were exact. Confirmed cancellation allowed one refund after the deadline. Uncertainty preserved the claim and blocked payout. A late $2 purchase debit left $18 and ended voluntary eligibility. New filings at and after the deadline failed. | PASS |
| K6 · P04-08 | Three $0.0001 attempts plus $0.0297 of other work produced $0.03 account exposure and only $0.0003 in the series. The explicit fixture refused intervention. Checked both experimental cost boundaries and one unit below, time expiry, midnight, lost responses, a single costly failure and activity across devices. No signal enforced a hold. | PASS |
| Compatibility | Historical manual comparison. Replayed [five original receipts](../../tests/fixtures/ledger-before-policy.json) with both the archived `f79d1b7` reader and the expanded reader. The older reader stopped at a tagged entry. The new reader carried an original late settlement into a returning Free window. Applied 012 over a real 011 opening on disposable PostgreSQL. Two reads adopted once and preserved the old bytes. Redundant adoption and untagged writes failed. | PASS |
| Local repository checks · `305a847` | `pnpm run ci`, `pnpm check:preview` and `node tools/customer-preview.mjs --check`. Includes private account and device journeys, shortfall guidance in English and Turkish at 320 and 1180 px, cold recovery and artifact checks. | PASS |
| Separate Redis exercise · `305a847` | `pnpm test:ledger -- /absolute/path/to/redis-7.2.17/src --portfolio`. Verified seed, cold restart, 2,500 accounts, the $1,250 alert and continued enrollment. One local owner report took 23 ms. | PASS |
| Documentation and workflow | Checked 25 files including 13 skill entries and the compatibility link, 1,209 local links, 96 rendered tables, the 116-task dependency graph, 34 cross-repository edges, 136 decision mappings and 48 scenario numbers. | PASS |
| Commercial and shared decisions | P00-06 still needs written terms and price, unit, tax and final cash examples. R5-00 needs reviewed controls and resumption evidence. P00-07 remains open. | BLOCKED |
| Other phases and connected checks | P06–07 checkout bounds, credit transfers, subscription claims and actual cash movements, R5-11/P08-01 comparisons, P05 enforcement, supplier reconciliation, external alerts and operational failover. | NOT RUN |

### Shadow comparison for R5-00

The [comparison tests](../../tests/individual.ts) reproduce the additional local replay on `305a847` using four independent Max histories, eleven sends per series, five seconds apart. Inspect the observation on each dispatch **before** posting that call's outcome. With $0.10 per confirmed failure the five-attempt profile first signaled at 25 s and $0.50, the ten-attempt profile at 50 s and $1. With $0.05 per failure the first signaled at 25 s and $0.25 and the second never signaled within the sample. Neither signaled on the successful or cancelled $0.10 series. These are synthetic failure labels. They cannot establish operational false-positive or miss rates. Operator time and real intervention delay remain unmeasured. No warning or suspension was triggered by the observations.

### Independent review of the policy change

- Round one, three reviewers on `c481fbe`. Reproduced a late legacy Free settlement reporting zero of 18,750 units used, inconsistent display precision and a changed funding decision at an unchanged sequence. Fixed and tested in `c015bab`. Updated [money review](../../.agents/skills/portal-review-money/SKILL.md) to cover a pending attempt across plan and rule changes. Verified both workflow names still select the same procedure. The walkthrough permits private replay under P00-08 and stops a connected price check pending P00-03 and P00-07.
- Round two, three fresh reviewers on `c015bab`. A fractional unresolved send could hide a full later charge. Receipt order could change paused time and a same-second replacement could reset allowance. Pinned precision to the originating term and aligned renewal and replacement in `305a847`. Added exact mixed-source, filing and threshold checks.
- **Local review prompt.** Replay one untagged Free dispatch at a fractional second. Resolve it on either side of the next window's first confirmation. Compare the usage sequence, actual charged source, visible reset and preserved hold. Verify a shadow comparison alone can never open an incident.

## PR 4 review

**2026-12-23 · Codex · development · [PR 4](https://github.com/HodeTech/relavium-portal/pull/4) · `dae5f00..b33c9ea` · isolated.** Checked the two supplied review reports against the Portal tree. The follow-up is an implementation and self-check. Earlier independent reviews are historical observations tied to the commits above.

| Check | Evidence | Verdict |
| --- | --- | --- |
| [Ledger](../../tests/ledger.ts) and [individual policy](../../tests/individual.ts) | Replayed prior receipts and an earlier same-second renewal. Checked fractional boundaries, Free return after upgrade, expiry without dispatch, unknown holds, duplicate settlements, two corrections on one lot and four corrupt histories. | PASS |
| [Devices](../../tests/devices.ts) and [spending race](../../tests/ledger.ts) | A registry-only revocation stopped checks, admission, limits and rotation. With $2.40 pending, a proposed $1 cap showed zero remaining. An earlier preview failed and two current sessions produced one successful change. | PASS |
| [Staff](../../tests/ledger.ts) and [restore comparison](../../tests/fixtures/owners.ts) | Rejected raw history reads and closure with pending work. Closed a false positive without reactivating membership. Compared intervention, access history, function permissions and triggers on restore. Tested the SQL alert one part below $400, at $400 and at $1,250 in a rolled-back transaction. | PASS |
| [Browser](../../tools/accounts.mjs) and [built service](../../tools/account-service.mjs) | English and Turkish at 320 and 1180 px. Verified spending, keyboard confirmation, cancellation and ambiguous separator refusal. Synthetic views exercised 80%, 100%, uncertainty, expiry, safety and a saved fallback on Max. The owner saw a prior alert and confirmed both reasons in the simulated case. The worker had no budget. Exercised the built API separately for preview, confirmation and host limits. | PASS |
| Local repository | `pnpm run ci` with the in-process mirror. | PASS |
| Preview with uncommitted documentation | The preview check refused the dirty input as required. | FAIL |
| Clean checkout · `a5084c4` | Rebuilt all five applications, checked the six web artifacts with `pnpm check:preview` and ran `node tools/customer-preview.mjs --check` in English and Turkish. | PASS |
| [GitHub validation](https://github.com/HodeTech/relavium-portal/actions/runs/51208811476) · `a5084c4` | An early timeout was misreported as a surviving browser directory before the probe reached the deliberate timeout. | FAIL |
| [Browser probe](../../tools/web-probe.mjs) · local follow-up | Kept the 30-second outer deadline and allowed 15 seconds for cold launch. `pnpm test:stack` exercised the deliberate timeout. A simulated launch timeout propagated unchanged and its temporary directory was removed. | PASS |
| [Hosted validation](https://github.com/HodeTech/relavium-portal/actions/runs/51209335387) · `b777f4c` | Validate and package passed after the probe correction. The local `pnpm run ci` and clean preview also passed. | PASS |
| [Preview expiry](../../tools/accounts.mjs) · follow-up | `pnpm test:accounts` covered a short preview without a new view at 320 px in both languages. Confirmation started enabled, expired locally and worked again with fresh consent. | PASS |
| Separate [Redis check](../runbooks/development-environment.md#reproduce-locally) | Verified the pinned source hash and built both targets with one make invocation. Used `--portfolio` for cold recovery, the 2,500-account $1,250 alert and continued enrollment. | PASS |
| Real providers, payments, live delivery and automatic intervention | Existing [entry gates](entry-review.md) and R5-00 still apply. | BLOCKED |

### Disposition

- The first settlement already returns the derived amounts. The test now reads the initial response. Repair already verifies every journal row before replacing the mirror. It now also cancels proven expired reservations.
- All five report categories reconcile to provider cost at 24,000,000 parts per USD. The staff action already included its reason. Keep one intervention audit and link successful decisions to the release ID. Threshold notices describe current state on each view. External delivery and deduplication remain separate.
- The lookup lifetime follows the candidate five-hour interval. The operation stays pending. Balances show available amounts only. See the [reader and transition rules](../reference/usage-ledger.md#policy-transition). The original JSON fixtures stay frozen. The old reader check was manual.
- PR 3's merge time comes from GitHub's merge event. The commit timestamp is one second earlier. Keep its separate documentation commit and timestamp. The 48 scenarios, tasks, cross-project edges and product coverage come from [verification](verification.md), [tracking](tracking.md), [handoffs](handoffs.md) and [decisions](decisions.md).
- K2 settlement at the cash boundary, K4 transfer orders, K5 subscription claims and the paid term producer need the [commerce inputs](p00-entry-conditions.md#p00-06-settle-financial-edge-cases). The account-wide fixture cannot qualify series-level operational response. Qualify migration and reporting at sustained production volume before connected use.

## Workflow and handoff

The previous review checklist missed an existing receipt crossing schema expansion and a partial grant crossing the smallest charge. Added both checks plus cache acknowledgement loss to [money review](../../.agents/skills/portal-review-money/SKILL.md) and placed the verified commands in the runbook. The implementation entry point and scope gates remain unchanged. As a scope check, a verified synthetic balance permits private scheduling exercises. A binding rate still waits for P00-06 and a real provider still needs P00-03 and P00-07.

The [money review](../../.agents/skills/portal-review-money/SKILL.md) now checks for a changed hold between preview and confirmation and for unrelated windows changing at a reset. Replayed both cases under P00-08. Connected checks still require P00-07.

**Local review prompt.** Review `bc1d928..c78dbf2` with the [P04 plan](p04-usage-ledger.md). Trace one held operation from dispatch uncertainty through recovery and settlement. Compare the selected funding and customer explanation when a grant covers only part of a charge. Try to reopen the wrong incident and reconcile the historical report to the original lots. Verify the [handoff](handoffs.md) before R5-11 and P08-01. Resume at [current work](current.md).
