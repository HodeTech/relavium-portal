# P05 · Private inference gateway evidence

**Updated 2026-12-24 · Codex · [PR 5 merge verification](#pr-5-merge-verification) · [register](tracking.md#p05)**

Six private implementations passed. The [Portal rehearsal](#client-handoff) supplies partial evidence for P05-07. [Full task states](tracking.md#p05) include the outstanding permissions, installed client, infrastructure and supplier checks. No production or sandbox service participated.

## PR 5 merge verification

**2026-12-24 · Codex · [P00-08 isolated individual pilot](entry-review.md#isolated-development).** [PR 5](https://github.com/HodeTech/relavium-portal/pull/5) merged at 00:33:26 Istanbul time (2026-12-23 21:33:26 UTC). The final `development` head `e49756c85f3155a42348145ec38b06a8f1d4672f` and [Master `ca505b8`](https://github.com/HodeTech/relavium-portal/commit/ca505b8009e2afbec82e6c33734918f345d8a3ab) have the same Git tree `d15ed92277a9fe9dc2f3607b9b397b7010d06eb3`. All three review threads were resolved. The [review record](#pr-5-review) explains the changes since the original submission. Earlier results below apply to their named revisions.

| Check and environment | Observation | Verdict |
| --- | --- | --- |
| [PR validation](https://github.com/HodeTech/relavium-portal/actions/runs/51427028937) | Validation and packaging passed. CodeRabbit completed successfully. The [PR quality gate](https://github.com/HodeTech/relavium-portal/runs/158910702620) reported zero new issues. | PASS |
| Sourcery · PR | The change exceeded the review size limit. | NOT RUN |
| [Master push](https://github.com/HodeTech/relavium-portal/actions/runs/51443228468) · Ubuntu x64 | All five applications passed validation. The receiver suite reported 55 tests with one skip. The static package was built. Upload and the Helsinki operation were skipped. | PASS |
| [Master SonarCloud](https://github.com/HodeTech/relavium-portal/runs/158966525468) | The gate passed with 279 issues on the Master new-code baseline. The PR and Master use separate comparison baselines. Both reported zero security hotspots and 0.0% new-code coverage. Review the Master issues and coverage reporting separately. | PASS |
| Clean merge · Darwin arm64 · Node 22.23.1 and pnpm 10.34.10 | `pnpm run ci` and `pnpm run check:preview` passed at `ca505b8`. Checks covered admission, scheduling, recovery, cost comparison, journal replay with an in-memory mirror, and English and Turkish account journeys at 320 and 1180 CSS pixels. The [Redis portfolio run](#pr-5-review) used the final PR sources. | PASS |
| Dispatch order · isolated PostgreSQL at `e49756c` | In a temporary test, an independent policy writer could acquire the account lock before and after transport invocation. It was blocked during handoff. In the [committed suite](../../tests/gateway.ts), the held fallback case in `revocations` changes policy from revision 3 to 4 before handoff and verifies zero sends, no spending and no open holds. `sendBoundary` separately [enables Extra Usage](../../tests/fixtures/ledger.ts) from revision 1 to 2 while start is paused. The old attempt is voided without a send and a fresh request can proceed. | PASS |
| Static previews | All six filenames and hashes match across PR, Master and local builds. The local archive and members match the [PR 2 digests](p02-evidence.md#pr-2-preview-digests). Private gateway, customer and staff services remain outside the package. | PASS |
| Documentation · local checkouts | Checked links, anchors, tables, all 116 task definitions, 34 cross-repository dependencies, 136 product questions and 48 walkthroughs. The dependency graph stayed acyclic with conditional inputs. | PASS |
| Helsinki publication and served files | No publication or host readback in this review. The package alone cannot establish what is served. | NOT RUN |
| Connected [phase exit](p05-inference-gateway.md#phase-exit) | P05-01 through P05-06 are complete in isolation. Each still requires [route and operating evidence](tracking.md#p05). P05-07 requires [R5-13](#client-handoff), an approved Free route and [joint integration clearance](entry-review.md#real-integration). | BLOCKED |

## Scope and inputs

Initial implementation · 2026-12-23. The PR merge base is `c78dbf2`. The local P04 handoff `e8bbac7` follows [PR 4](p04-evidence.md#pr-4-merge-verification). Application code through `e397438` uses [ADR-0017](../decisions/0017-isolated-gateway.md) and the [private gateway profile](../reference/inference.md#private-gateway-profile). Local checks ran on Darwin arm64, Node 22.23.1, pnpm 10.34.10, pinned Bun, private PostgreSQL through migration 013 and controlled UTC instants starting 2026-12-22. The transport, vault references, bytes, usage, permissions, invoice and clock are synthetic. Each test owns its personal scope.

| Consumed input | Check at this revision | Verdict |
| --- | --- | --- |
| [P01-06](p01-evidence.md#safeguards-and-local-receiver) and [P02 device inputs](p02-evidence.md#device-and-staff-inputs) | Repeated backpressure, cancellation, observation, session and device checks. Unrelated and revoked device reads failed. | PASS |
| [P03-03, P03-05 and P03-06](p03-evidence.md#releases-and-readback) | Repeated publication checks. [Gateway fixtures](../../tests/gateway.ts) derive a separate candidate 101 from example 11 with image support for one route. Rules 102 and 103 use quota 24, release 1 and rate 1 or 2 respectively. Stale version, conflicting or expired readback, unsupported media, unknown data class, wrong region and country restrictions stopped admission. | PASS |
| [P04-05](p04-evidence.md#pricing-and-funding) and [P04-06 through P04-08](p04-evidence.md#controls-and-operator-views) | Replayed writer, mirror, consent, daily limits, series restrictions and incident recovery. The initial policy is 1. The funded fallback case enables Extra Usage at 2 and automatic fallback at 3. K6 observations remain comparisons only pending R5-00. | PASS |

## Capacity and custody

Run [scheduler checks](../../tests/schedule.ts) via `pnpm test` after building. Use `pnpm test:ledger` for the combined [dispatch checks](../../tests/gateway.ts).

| Case | Observed result | Verdict |
| --- | --- | --- |
| P05-01 · rotation | A running generation drained after replacement. Prepared old work could not send. A late authentication rejection left its successor usable. Throttling delayed the pool for five seconds. A current authentication rejection isolated that generation. The other region stayed available. | PASS |
| P05-01 · custody | Preflight refusals opened no capability. A missing dummy handle produced a proven void and no upstream call. A newer generation restored service. Only transient host and transport frames carry content. The private journal and observer store identifiers, quantities and outcomes. | PASS |
| P05-02 · limits | Normal and peak limits passed at 1/2, 3/10, 5/15, 10/20, 20/40 and 35/70. Lowering capacity preserved active slots. Aging, cancellation, per-owner saturation, clock reversal and rolling request and token limits across rotation passed. | PASS |
| P05-02 · deadlines | Checked chat, agent, subagent, workflow and background at one millisecond before and exactly at 15, 30, 60, 120 and 300 seconds respectively. A cancelled waiter created no hold. | PASS |

## Delivery and accounting

| Case | Observed result | Verdict |
| --- | --- | --- |
| P05-03 · [F17](verification.md#f17-included-dispatch) | Fifteen concurrent Pro calls across six devices and three work classes shared a single five-hour start and 60 provider micro-USD held. At 20 active requests the next waiter cancelled without a reservation. The 20 calls settled to 80. The 09:00 UTC manual prepaid call left the clock idle. After proof of non-execution at 13:54:59 the 13:55 included replacement set the reset to 18:55. | PASS |
| P05-03 · delivery | Cancel before admission produced no attempt. An accepted first call lost before output retained its clock after verified zero usage. Disconnect during output yielded one interruption, status and later settlement. At the five-hour boundary monthly usage reached 12 while the new short window stayed idle. Disconnect after settlement returned the existing receipt. A billed success without bytes reported interruption. A late completion retained cost and reported timeout. | PASS |
| P05-03 · cache | With 2,048 input units, one reasoning unit and one output unit, off, cold write, warm read, write after 301 seconds and no hit cost 4,101, 6,149, 2,053, 6,149 and 4,101 provider micro-USD. Missing either cache price stopped admission. | PASS |
| P05-04 · jobs | The media exercise counted two accepted jobs and one completed job. A recreated dispatcher forwarded bytes once. Wrong device, operation or owner caused no upstream control. A billed cancellation retained 7 provider micro-USD. A separate pending job survived cold restore and received the same late cost. | PASS |
| P05-05 · [F15 and F18](review-actions.md) | Revoked Extra Usage or fallback or reduced daily capacity while queued, held or before replacement. All nine cases prevented unauthorized paid sends. An eligible Free alternative won over a paid route. One safe failure preserved the first cost. Automatic use consumed 96 of 120 tenths of a micro-USD. A top-up did not fund another 96 under that cap. A manual selection still succeeded. | PASS |
| P05-05 · uncertainty and controls | With a higher cap and purchased funds an unknown result still yielded one send. Repeating the request failed. Polling resolved it. Expired profile freshness, fabricated series, injected review and stop flags prevented dispatch. Separate revocation checks cover policy revision changes. This harness has no personal-key transport. | PASS |
| P05-06 · [daily comparison](../runbooks/reconciliation.md#private-gateway-comparison) | The 22,553 micro-USD total rounded to 20,000 with −2,553 reported separately. The read-only comparison flagged missing, conflicting and aggregate-only evidence and rejected duplicates. A late receipt and correction left the original cutoff showing 4 pending. A later comparison showed zero exposure and 10 customer tenths restored. Repeats agreed. Future cutoffs failed. | PASS |
| Local observations | The measured stream reached first output after 20 ms and generated 12.5 tokens/s in the fixture. Queue, throttle, timeout and interruption were observable. An interrupted attempt followed by lookup added no second stream. Generation rates and job counts remained private. | PASS |

## Client handoff

| Check | Result or next evidence | Verdict |
| --- | --- | --- |
| P05-07 · scripted [Portal host substitute](../../tests/fixtures/access-cli.ts) | A JSON script simulated new (TR) and existing personal (EN) choices with the local receiver enabled and unavailable. Agent and workflow each settled 4 provider micro-USD. Stale selection was denied. One interrupted stream remained sent and pending after lookup. Three sends matched three attempts and, when observed, two successes and one interruption. The script returned 2 + 3 only after a confirmation flag. This covers fixture sequencing only. It exercises neither localized rendering nor a BYOK provider. | PASS |
| Relavium source regression | `sh tools/client-baseline.sh ../Relavium hosts` exercised the [pinned source](../../tools/client-check.sh) at `6697f30` offline, including local provider and host behavior. This test runs independently of the Portal substitute. | PASS |
| Installed [R5-13](../../../Relavium/docs/roadmap/phases/phase-5-managed-inference.md#r5-13-qualify-the-integrated-cli) | Relavium must supply the old and current installed client matrix, actual Relavium Access adapter and local agent, workflow, BYOK and recovery results. The Portal subprocess has neither the engine nor a direct provider. | BLOCKED |
| P05-07 · joint release | Require [P00-07](entry-review.md#real-integration), P00-03 on each route and the full direct inputs. Match sanitized offer, device, operation, attempt, actual model, funding, final status and usage on a clean Free account and existing BYOK profile. Repeat refusal, interruption, explicit switch and receiver outage. | BLOCKED |
| Dashboard history and paired status | Compare under P08-02 and P10 with the approved release. No change to the public UI, static preview or observation protocol. | NOT RUN |

## Review and verification

Two independent design reviewers checked the authority and replay rules before `8f91bd6`. The implementation used two steps and two independent review rounds per step, with new reviewers each round. Codex verified the findings and reran the affected tests. These are implementation notes. Individual reviewer transcripts were not archived.

| Review | Reproduced risk and correction | Retest |
| --- | --- | --- |
| Capacity `3df2e2c` · round 1 | High · [scheduler](../../apps/gateway/src/schedule.ts) could release an active slot early. Bounded owner queues, protected active slots, rejected clock reversal and contained transport exceptions in `1714e86`. | PASS |
| Capacity · round 2 | Medium · first expiry could still leave too little token capacity. Estimated the sufficient release point and freed cancelled preparation slots in `31b8cec`. | PASS |
| Dispatch `b1b0757` · round 1 | High · a paid alternative could inherit manual authority. [Admission](../../apps/api/src/ledger/admission.ts) now checks the actual model. `b3e6cc2` also covered missing capability, lost acknowledgement, device checks, shared capacity and bounded transfer. | PASS |
| Dispatch · round 2 | High · the send instant could drift after approval. [Dispatch](../../apps/gateway/src/dispatch.ts) and the scheduler now check it through transport start. `e397438` also covers expired reservations, concurrent status, delivery versus billing, failed observers and repeatable cutoff reads. | PASS |

| Verification | Reproduction and scope | Verdict |
| --- | --- | --- |
| Application `e397438` | [Local runbook](../runbooks/development-environment.md#reproduce-locally) · `pnpm run ci` and `pnpm run check:preview` passed including all five builds, memory mirror, cold restore, offline EN/TR Chromium and account journeys at 320 and 1180 px. During development the harness exhausted PostgreSQL connections and mixed fixture times. Closing role pools between scenarios and using explicit UTC clocks resolved both. | PASS |
| Extended [F17 cases](../../tests/gateway.ts) · `e3c5332` | The working tree committed as `e3c5332` passed lint and type checks. The `pnpm test:ledger -- /absolute/path/to/redis-7.2.17/src --portfolio` run passed, including mixed concurrency, zero usage, exact reset, Redis socket, restore, 2,500 Free accounts and the prior-month $1,250 alert. | PASS |
| Reader verification | Archived `e8bbac7` journal, contracts and fixtures independently. Replayed the prior term, reservation, dispatch and settlement through the expanded reader with 7 provider micro-USD preserved. The old parser refused the extended reservation. The expanded reader reserved a maximum of 10 provider micro-USD. Repeat the replay with the [pinned inputs](../../tests/fixtures/ledger-p04.json) via `pnpm test:ledger`. To check rejection, parse the fixture’s `extended` field with the archived journal and contracts at `e8bbac7`. Apply the [coordinated transition](../reference/usage-ledger.md#policy-transition) before writing. | PASS |
| UptimeFinch readers | `pnpm run test:status` exercised the [four pinned offline readers](../../tools/status-baseline.mjs) at `be95cb0`, `c3ab37a`, `4140f82` and `9a32958` including expected rejection. The gateway observations above were checked separately. | PASS |
| [Workflow review](../../.agents/skills/portal-review-gateway/SKILL.md) | Added reusable paid substitution, dispatch clock, capacity, revocation and historical cutoff checks after review. The same commands and ownership apply. The scope walkthrough permits synthetic P06-01 after local input checks and stops a merchant sandbox until P00-02 and P00-07. | PASS |
| Independent checks | Recomputed the [F14 examples](../reference/commerce.md#f14-acceptance-examples) with fractions. Monthly upgrades yielded $34, $36 and $34.67. The annual transfer was $196.67 and the remainder $303.33. Checked F17 resets, concurrent holds, cache totals, invoice rounding and remaining fallback allowance separately. | PASS |
| Documentation | Checked local paths, anchors, rendered tables, 13 skill entries, 116 tasks, 226 direct dependencies, 34 cross-repository handoffs, 136 product questions and 48 walkthrough numbers. The graph stayed acyclic. P05-07 has 53 direct and transitive prerequisites, rising to 61 with conditional checks. | PASS |
| Connected P05-01 through P05-06 | [Remaining checks by owner](tracking.md#p05) include KMS, real time and distributed quotas, Redis failover, approved tariffs, supplier evidence, scheduled reconciliation and operational controls. P00-03, P00-06, R5-00 and P00-07 remain open. | BLOCKED |

## PR 5 review

**2026-12-23 · [PR 5](https://github.com/HodeTech/relavium-portal/pull/5) · original head `e6276d9` · corrections `ac0dbe3`**

The [original CI run](https://github.com/HodeTech/relavium-portal/actions/runs/51370864672) passed independently of the failing SonarCloud gate. The correction addresses the promise-returning observer, complex methods, nested conditions and unnecessary async and array constructors reported in the 17 annotations. A follow-up simplified usage comparison and interruption classification. [CI](https://github.com/HodeTech/relavium-portal/actions/runs/51422770072) and [SonarCloud](https://github.com/HodeTech/relavium-portal/runs/158895924996) passed at `0bc7e28` with zero new issues. The Sonar report showed 0% coverage. The CI log records the executed tests independently.

| Area | Verification or disposition |
| --- | --- |
| Ordering and recovery | [Gateway tests](../../tests/gateway.ts) interleave status and control with dispatch, revoke after committed intent and exercise an unavailable mirror. A service writer can settle the complete scoped address after device revocation. Requiring a live token there would lose valid costs. User reads, control and media handoff require current device authority. |
| Delivery | A throwing progress sink, partial output, late acceptance, a mismatched reply and zero-byte or oversized media have distinct checks. Conflicting void evidence stays unresolved. A verified bill survives failed delivery. The request marker and dummy vault reference were absent from the sampled journal rows, host output and observations. |
| Spending | Each queued, held and replacement case has an allowed counterpart. Recheck the exact refusal with a fresh revision and verify no open hold. The combined paid interruption, device revocation and cutoff case retains the original pending report and shows a separate correction later. |
| Capacity | [Scheduler tests](../../tests/schedule.ts) cover 512 waiters, late generation feedback, cooldown bounds and supervised restart. The Redis run caught a waiter racing the prior zero-cost receipt. Close after processing the immediate response and release ended transports even if their financial outcome stays pending. |
| Concurrent media | The subsequent review found that individually bounded transfers could still exhaust memory together. A three-scope test filled both the per-scope and shared budgets, released capacity on abort, refused overlapping control of the same job and preserved output across a buffer boundary. The Redis portfolio and restore run passed with this test. |
| Accounting | Compare operation and receipt against the attempt, retain distinct invoice references and report per-attempt exposure and correction references. Allowance and deduction are ratios, so rate-unit conversion does not apply to them. |
| Recovery evidence | `pnpm test:ledger -- /absolute/path/to/redis-7.2.17/src --portfolio` passed with the corrected sources, cold restore and 2,500 accounts. Replayed the archived P04 inputs and tested the reader requirement before and after gateway entries. The incompatible scope check uses canonical journal serialization so it reaches the scope guard. |
| Clock and rotation | Keep the deterministic clock equality guard and refuse an untrusted clock. Relaxing it needs a qualified time protocol. A rejected install already returns false. Preserve established pool limits across rotation to prevent quota resets. Publication qualification already excludes zero quota. |
| Replacement | Keep one different authorized alternative in the original call. A later status lookup has no retained input or authority to repeat the operation. Same-model retry needs a separate product decision. |
| Scope | The private harness validates intent, ticket, status and transport response at runtime. Frames and final outcomes remain in-process. Public transport negotiation, running service entry points, real provider limits, external failover and the installed client still require the connected gates above. |

Review the installed client evidence independently before closing the phase.
