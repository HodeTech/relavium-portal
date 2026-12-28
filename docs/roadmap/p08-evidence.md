# P08 evidence

**2026-12-28 · Portal engineering · Isolated development** under [P00-08](entry-review.md#isolated-development). See the [task register](tracking.md#p08) for external dependencies. All input, identity, delivery and financial records are synthetic.

## PR 9 merge verification

**2026-12-28 · Codex · isolated pilot.** [PR 9](https://github.com/HodeTech/relavium-portal/pull/9) merged at 00:41:21 Istanbul time. [Master `53ff9e2`](https://github.com/HodeTech/relavium-portal/commit/53ff9e211ab6a21b9c116bd505ae5f8447a43d6c) has parents `9a42318` and `fd28185`. The merge and reviewed head share Git tree `874fad806d34c63f6442a66ab5ea2e1a341b0e51` and [workspace input digest](../../tools/source.mjs) prefix `a1eabf8a7831`. All six [P08 deliveries](tracking.md#p08) are complete in isolation. The register identifies the remaining owners and evidence for full acceptance.

| Check and environment | Observation | Verdict |
| --- | --- | --- |
| [PR validation](https://github.com/HodeTech/relavium-portal/actions/runs/52173796037) and [analysis](https://github.com/HodeTech/relavium-portal/actions/runs/52173796010) | Code at `fd28185` passed the gate with 94.2% new coverage and 0.0% duplication. Of the 68 original issue IDs, 61 closed. Seven remained and three different IDs appeared. The [ten SQL suggestions](#review-decisions) concern migration 022. | PASS |
| Clean merge · Darwin arm64 | `pnpm run coverage` ran the full CI suite with Node 22.23.1, pnpm 10.34.10 and Bun 1.5.0. Workspace coverage was 23,460 of 24,472 lines (95.86%) across 125 files. Node tools covered 4,617 of 4,894 lines. Database seed and restore, staff permissions and the customer journeys in EN/TR at 320 and 1180 px passed. | PASS |
| Local preview and receiver | `pnpm run check:preview` verified six files and both language previews. The isolated receiver suite ran 55 cases with two skips on this platform. | PASS |
| UptimeFinch · offline | `pnpm run test:status` matched all four [reader revisions](../../tools/status-baseline.mjs) for receipts, scope, recovery and withdrawal. Public status still requires the integrated check. | PASS |
| HodeConnect · clean siblings | `node tools/hodeconnect.mjs ../HodeConnect` passed all seven cases on the Portal merge against [`5380b20` and the pinned digests](hodeconnect-delivery.md#m4f-delivery-matrix). The lab used separate disposable stores, local mTLS and synthetic mail. | PASS |
| [Master validation](https://github.com/HodeTech/relavium-portal/actions/runs/52175688983/job/161341045856) · Ubuntu | CI passed. The receiver suite ran 55 cases with one skip. The six [static file digests](p02-evidence.md#pr-2-preview-digests) matched the PR package, local merge build and Master package. This comparison covers build artifacts only. | PASS |
| [Master quality gate](https://github.com/HodeTech/relavium-portal/actions/runs/52175689103/job/161341045685) · Ubuntu | At `53ff9e2` Sonar reported 88.1% coverage, 0.3% new duplication and 100% hotspot review. Reliability, security and maintainability each rated A. The workspace measurement before LCOV import was 95.86% across 125 files. | PASS |
| [Master issue comparison](https://sonarcloud.io/dashboard?id=HodeTech_relavium-platform&branch=Master) | All 36 [previous issue IDs](p07-evidence.md#pr-8-merge-verification) remained open. The ten additional issues matched the PR by file, rule and text range. All 46 were PostgreSQL literal suggestions. No bugs or vulnerabilities were reported. | PASS |
| Independent example checks | [F14](verification.md#f14-refund-withdrawal) gives $16.00 restored and $34.00 due monthly, $196.67 restored and $303.33 due annually. In [F17](verification.md#f17-included-dispatch) the 13:55 included dispatch sets the 18:55 reset. Earlier prepaid and BYOK calls leave the clock idle. | PASS |
| Roadmap review | Checked the mapping of 116 tasks, 34 cross-project handoffs, 136 product questions and 48 scenarios. Both the direct and conditional dependency graphs are acyclic. Checked local links, anchors and rendered tables. | PASS |
| Helsinki dispatch · P01-05 | GitHub reported public visibility on 2026-12-28. [ADR-0011](../decisions/0011-portal-test-delivery.md#decision) and the [workflow](../../.github/workflows/helsinki-test.yml) require private visibility for probe and publish. The owner must reconcile these before dispatch. | BLOCKED |
| Connected environments | No deployment, host readback, installed CLI, external delivery, payment or real price change was attempted. | NOT RUN |

**Review record.** After merge, three of 15 GitHub threads still showed as unresolved, two on outdated lines. The fixes and regression checks cover [decision recovery](../../tools/management-journey.mjs), [unavailable and malformed account readback](../../tools/support-journey.mjs) and [unstaged deletions](../../tools/check-inputs.mjs). CodeRabbit skipped the final head due to its review limit. See the [follow-up checks](#pr-9-follow-up-review) for earlier failures and corrections.

## P09 input review

**2026-12-28 · Codex · Portal `53ff9e2`.** [P09-01](p09-campaigns.md#p09-01-define-campaign-terms) can start under [P00-08](entry-review.md#isolated-development). Repeat these input checks on the implementation revision. They establish no campaign permissions, terms or approved budget.

| Isolated prerequisite | Existing behavior to preserve | Verdict |
| --- | --- | --- |
| [P02-05 staff grants](p02-evidence.md#device-and-staff-inputs) | Role changes invalidate stale actions. Support and payment inspection grant no authority to change customer terms. Check campaign permissions separately. | PASS |
| [P06-04 subscriptions](p06-evidence.md#terms-and-funds) | Five monthly and five annual selections retain their cadence. A failed purchase grants no rights. Compare the first monthly charge with the regular renewal and annual price. | PASS |
| [P04-02 funding](p04-evidence.md#pricing-and-funding) | Replayed funding retains one effect. Keep usage grants distinct from purchases, adjustments and refunds. | PASS |

Use [scenarios 36–48](verification.md#campaigns-and-credit) as future checks. At P09-02 use synthetic cohorts and local capture until [campaign consent and delivery](handoffs.md#hodeconnect-in-parallel) qualify separately. At P09-03 verify pending payments against [P06-03](p06-evidence.md#payment-authority-and-recovery). At P09-04 compare [goodwill](p07-evidence.md#adjustments) and [reservations](p04-evidence.md#pricing-and-funding). At P09-05 reuse [staff reporting](#staff-operations), deduplicate combined purchases and settle the [first-renewal denominator](../decisions/README.md#decisions-still-needed) before publishing that rate.

## Scope and review

**Baseline.** [Master `9a42318`](p07-evidence.md#pr-8-merge-verification) had a passing gate. The review identified 36 open `plsql:S1192` repeated-literal findings in historical PostgreSQL migrations, including 12 from PR 8. Retain already applied migration text to keep recovery reproducible. No issue suppression, historic rewrite or remote reclassification. New schema changes are additive. Local complexity and conditional checks provide limited feedback before a remote scan.

**Plan.** Reuse [verified inputs](p07-evidence.md#p08-input-review), [ADR-0021](../decisions/0021-isolated-operations.md) and the [M4f amendment](../decisions/0013-hodemail.md#m4f-scope-amendment). Group the shared read model and management actions, then both sides of support, then the requested M4f upgrade. Every stage uses new independent readers after each implementation and first correction. Scope is Portal `development` only.

## Customer history

| Isolated check | Observable result | Verdict |
| --- | --- | --- |
| P08-01 · [browser](../../tools/accounts.mjs) and [usage](../../tools/usage-journey.mjs) | Setup, first success, devices, plan period, window and spending controls use the account readback. Off-list purchased usage can open the dashboard without starting an included window. Stale or cross-account results cannot replace a current view. Status navigation is independent. | PASS |
| P08-02 · [historical reader](../../apps/api/src/ledger/activity.ts) and [gateway cases](../../tests/gateway.ts) | Local day boundaries, trends, model and funding totals, bounded pages, original plan and request details reconcile against the journal. Retries retain separate attempts. Forwarded media has an explicit delivery marker. No content, staff costs or margins in the customer contract. | PASS |
| R5-11 and P05-07 · same account and term | Relavium owns the installed CLI. The owner restricted this work to Portal. Compare setup, warnings, reset times, pending spend, BYOK choice and the full first-run ledger after the [client handoff](p05-evidence.md#client-handoff). | BLOCKED |

## Staff operations

| Isolated check | Observable result | Verdict |
| --- | --- | --- |
| P08-03 · [timeline](../../apps/api/src/access/operations.ts), [staff tests](../../tests/staff.ts) and [operational journey](../../tools/accounts.mjs) | Scoped investigation, separate payment and report grants, plan history, net sales, unused obligations, provider expense, refunds and contribution. A public service projection carries no investigative data. No staff grant publishes an incident. | PASS |
| P08-06 · [plan rehearsal](../../apps/api/src/access/plan-exercise.ts) and [management cases](../../tests/management.ts) | Scoped suspension, restoration and customer proposals preserve paid rights. Compare plan versions and local notice effects. The in-memory terms exercise models buyers, annual terms, pending quotes and submitted payments with controlled instants and pinned history. Checkout and gateway do not consume these simulated prices. A corrective version preserves the old charges. | PASS |
| Actual tariff activation | The controlled rehearsal does not replace the checkout, gateway or ledger rate sources. Require approved commercial prices, notice and renewal policy, customer consent and matching service revisions before activation. | NOT RUN |

**Implementation** `e7415ee`. The first review led to `c9277e2` for delivery markers, retries, historical readback and plan changes. The second led to `840dfbe` for partial refunds, lookup results and current authority. Check monetary cases with the journal, checkout and return suites together.

## Support and language

| Isolated check | Observable result | Verdict |
| --- | --- | --- |
| P08-04 · [inbox](../../tests/support.ts), [local channel](../../tests/support-mail.ts) and [browser](../../tools/support-journey.mjs) | Free and paid threads, deduplication, recovery, staff-only notes, public replies, customer and worker grants, record links and delivery capture. The subscription link from either entry point opens the same voluntary refund flow. No staff confirmation or assignment substitutes for customer action. | PASS |
| P08-05 · [Portal and staff](../../tools/accounts.mjs), [status](../../tests/status-profile.ts) and [copy](../../tests/hodeconnect-rest.ts) | Customer journeys cover English and Turkish at 320 and 1180 pixels. Staff flows use primarily English with selected Turkish labels and narrow layout checks. Tests include keyboard actions, account switching, local totals, malformed responses, stale versions and isolated status fixtures. Hosted issuer localization remains an external qualification. | PASS |
| Inbound and integrated acceptance | M4f has no verified inbound conversation API. The platform team owns Mail 3 and M8. Repeat with two test accounts and external status at P10-04. Human assistive technology and live checkout reviews remain separate. | BLOCKED |

**Implementation** `918103d`. The first review led to `2bd8610` for scoped receipts, mailbox recovery, authorized payment links and unmatched delivery. The second led to `3ad3bb8` for unique account routing, current refund permissions and filing windows, latest-page editing, draft retention, device-entry navigation and safe reuse of a message ID after an unreadable acknowledgement.

## HodeConnect M4f

The [delivery matrix](hodeconnect-delivery.md#m4f-delivery-matrix) identifies the producer, verified digests, isolated credentials, approval boundaries and rollback. Keep three applications. The support simulator has no M4f sender. No real delivery, private route, production configuration or CLI acceptance is implied.

| Local check | Evidence | Verdict |
| --- | --- | --- |
| Portal development based on `3ad3bb8` · targeted verification | Lint and types, the ledger including restore and scoped summary checks, and isolated account/browser exercises exited 0. | PASS |
| [Paired fixture](../../tests/fixtures/hodeconnect-lab.mjs) · `6f59313` | Seven synthetic tests passed. The [business test](../../tests/fixtures/hodeconnect-job.mjs) issued a code, lost the acceptance response, recovered by key, joined the early event and verified one submission and one sink message. | PASS |

**Implementation** `6f59313`. Three independent readers per round reviewed the queue, REST evidence and user-facing claims. Portal engineering verified the following changes.

| Round and risk | Trigger and effect | Correction and repeatable check |
| --- | --- | --- |
| 1 · high · duplicate or invalid release | A lost acknowledgement crossed a policy rotation. A fresh policy could hide a valid old receipt. Recipient verification could begin during the last billing check. | `faf4f87` pins the original policy, checks billing authority at the attempt and keeps new sends separate from reconciliation. [Tests](../../tests/hodeconnect.ts) recover the old key and interrupt a notice at both reads. |
| 1 · medium · delayed stops and misleading counts | A stalled read competed with an urgent stop. Long quota windows and late provider timestamps were inconsistent across retries. | `faf4f87` adds independent stop priority and preserves retry floors, uncertainty and earliest observed proofs. Tests include a two-day throttle and lost cancellation. |
| 2 · high · delayed cancellation or lost receipt | A passive status check returned after a newer retry event, postponing a live stop. Verification could clear or language change between billing reads. | `328a219` keeps the event wake-up and the cancellation discovery floor. Capture the temporary billing hold under the checkout lock. The new cancellation test failed at `faf4f87` and passed after the fix. |
| 2 · medium · incorrect proof after concurrent update or restore | An older proof could obscure a newer complaint. A new feed generation could clear a quota hold or report a previously delivered message as definitely delivered despite a restored queued state. | `328a219` keeps the newer revision and retry deadlines. Retain the original evidence, record the conflict and show uncertainty. Recheck complete proof pairs at bounded intervals. Verify through the [ledger restore](../../tests/hodeconnect.ts), owner counts and [paired mailbox](../../tests/fixtures/hodeconnect-job.mjs). |

**Workflow review.** The [access review](../../.agents/skills/portal-review-access/SKILL.md) now checks policy rotation and evidence races. Use a lost 202 in the original scope as the positive case. A different environment cannot consume it. For changed worker code, keep the newer event authoritative when a delayed status or delivery request returns. The [general process](../../.agents/skills/implement-task/SKILL.md) still applies. Run the repository script with `pnpm run ci`.

### M4f file inventory

`git diff --name-only 3ad3bb8..328a219` contains these 47 files. The subsequent roadmap update records test results separately.

| Directory | Files |
| --- | --- |
| `.agents/skills/portal-review-access` | [SKILL.md](../../.agents/skills/portal-review-access/SKILL.md) |
| `apps/admin/src` | [staff.tsx](../../apps/admin/src/staff.tsx) |
| `apps/api/src/access` | [accounts.ts](../../apps/api/src/access/accounts.ts), [common.ts](../../apps/api/src/access/common.ts), [staff.ts](../../apps/api/src/access/staff.ts) |
| `apps/api/src/checkout` | [service.ts](../../apps/api/src/checkout/service.ts) |
| `apps/api/src/mail` | [config.ts](../../apps/api/src/mail/config.ts), [content.ts](../../apps/api/src/mail/content.ts), [evidence.ts](../../apps/api/src/mail/evidence.ts), [inbox.ts](../../apps/api/src/mail/inbox.ts), [rest.ts](../../apps/api/src/mail/rest.ts), [transport.ts](../../apps/api/src/mail/transport.ts), [worker.ts](../../apps/api/src/mail/worker.ts) |
| `apps/portal/src` | [account.tsx](../../apps/portal/src/account.tsx) |
| `apps/worker/src` | [mail.ts](../../apps/worker/src/mail.ts) |
| `docs/decisions` | [0013-hodemail.md](../decisions/0013-hodemail.md), [README.md](../decisions/README.md) |
| `docs/reference` | [hodeconnect.md](../reference/hodeconnect.md) |
| `docs/roadmap` | [handoffs.md](handoffs.md), [hodeconnect-delivery.md](hodeconnect-delivery.md), [p08-evidence.md](p08-evidence.md), [tracking.md](tracking.md), [verification.md](verification.md) |
| `docs/runbooks` | [development-environment.md](../runbooks/development-environment.md) |
| `packages/contracts/src` | [access.ts](../../packages/contracts/src/access.ts), [mail.ts](../../packages/contracts/src/mail.ts), [staff.ts](../../packages/contracts/src/staff.ts) |
| `packages/database` | [restore-access.sql](../../packages/database/restore-access.sql) |
| `packages/database/migrations` | [024-mail-evidence.sql](../../packages/database/migrations/024-mail-evidence.sql), [025-mail-summary.sql](../../packages/database/migrations/025-mail-summary.sql) |
| `packages/ui` | [package.json](../../packages/ui/package.json) |
| `packages/ui/src` | [mail.tsx](../../packages/ui/src/mail.tsx), [private.tsx](../../packages/ui/src/private.tsx) |
| `tests` | [accounts.ts](../../tests/accounts.ts), [hodeconnect-rest.ts](../../tests/hodeconnect-rest.ts), [hodeconnect.ts](../../tests/hodeconnect.ts), [ledger.ts](../../tests/ledger.ts), [mail-transport.ts](../../tests/mail-transport.ts), [staff.ts](../../tests/staff.ts) |
| `tests/fixtures` | [hodeconnect-job.mjs](../../tests/fixtures/hodeconnect-job.mjs), [hodeconnect-lab.mjs](../../tests/fixtures/hodeconnect-lab.mjs), [hodeconnect.ts](../../tests/fixtures/hodeconnect.ts), [owners.ts](../../tests/fixtures/owners.ts) |
| `tools` | [accounts.mjs](../../tools/accounts.mjs), [coverage.test.mjs](../../tools/coverage.test.mjs), [hodeconnect.mjs](../../tools/hodeconnect.mjs), [isolated.mjs](../../tools/isolated.mjs) |

## Verification

**Test environment.** macOS arm64, Node 22.23.1, pnpm 10.34.10, Bun 1.5.0, disposable PostgreSQL, Playwright and a local mTLS sink. See [the producer checks](hodeconnect-delivery.md#m4f-local-qualification) and [reproduction instructions](../runbooks/development-environment.md). External secrets, customer data and service networks were absent.

| Revision · command | Exit and observation |
| --- | --- |
| `6f59313` · `pnpm build` and `pnpm test:accounts` | 0 each. Private staff, recovery and four customer browser journeys. |
| `faf4f87` · `pnpm ci` then `pnpm run ci` | 1 for the unsupported pnpm built-in. 0 for the actual workspace script, including storage, ledger and account replay. |
| `328a219` · `node tools/hodeconnect.mjs ../HodeConnect` | 1 on a local producer database startup timeout before any case ran. Unchanged rerun exited 0, seven passed, no skips. One business intent produced one submission and one synthetic mailbox item, including a corrected timestamp after both proof fields were present. |
| `328a219` · `pnpm run test:status` | 0 for four offline UptimeFinch revisions. The late receipt characterization remains version-specific. |
| `328a219` · `pnpm test:ledger -- <Redis 7.2.17 src> --portfolio` | 0. Seed and restore on a disposable Unix socket. Verified 2,500 synthetic Free accounts, prior-month alert, enrollment and retained access. One owner portfolio read took 26 ms in this fixture. No live capacity or failover claim. |
| `328a219` · `pnpm run coverage` | 0. This runs `pnpm run ci`. Lint, type and input checks, stack, builds, functional suites, storage, `pnpm test:ledger` and `pnpm test:accounts` all exited 0. EN/TR journeys passed at 320 and 1180 pixels. Measured 22,728 / 23,877 application and package lines (95.19%) across 125 files, plus 4,296 / 4,550 Node tool lines. |
| `328a219` · `pnpm run check:preview` | 0. Six local static files verified and bilingual browser previews passed. Private features remain separate. |
| Roadmap and reference review | 141 documents, 3,924 local links with no unresolved target, 64 changed-document tables, 116 task rows, 34 cross-project edges, 136 product questions and 48 scenarios. Both dependency graphs are acyclic. |

**Reproduce for review.** Inspect `71242cf..328a219` on Portal development. Use the private fixtures. Follow a Free call through upgrade and refund from customer and staff views. Remove a grant while a ticket is open. Drop an acceptance, delay an older status behind a newer event and restore with a quota hold. Confirm that the owner sees the correct outcome, the customer's history retains its original plan, and retries cannot duplicate a charge or a letter. Apply Portal migrations 020–025 in order. For rollback pause new actions, drain active leases and reconcile receipts, pending stops and old-generation effects before enabling compatible readers.

**Excluded from the original `328a219` exercise.** No new remote Sonar analysis, installed CLI comparison, external identity or merchant sandbox, live status, inbound support, remote mail, real account, push or deployment. The paired lab validates synthetic transport and the offline assignment schema. Real network and credential binding still require P00-07 and the environment decisions in the delivery form.

## PR 9 review · 2026-12-27

Portal engineering verified `680cf8f` and `b10e566` against `d4a39e2` using isolated synthetic records.

| Check | Result and reproduction |
| --- | --- |
| [Hosted validation](https://github.com/HodeTech/relavium-portal/actions/runs/52109140547) and [coverage](https://github.com/HodeTech/relavium-portal/actions/runs/52109140581) on `d4a39e2` | FAIL. Both account browser processes reached 240 seconds at different steps. The [launcher](../../tools/isolated.mjs) now allows eight minutes for the eleven sequential journeys. Individual action deadlines are unchanged. |
| Local Chromium · `pnpm run coverage` and `pnpm run check:preview` | PASS. Repeat [target and reason changes](../../tools/management-journey.mjs) after losing a response. Compare the original decision, [message identity](../../tools/support-journey.mjs), pagination snapshot and [both checkout reads](../../tools/usage-journey.mjs). The hosted Chrome channel is unavailable locally. |
| [Image replay](../../tests/gateway.ts) and [cancellation](../../tests/hodeconnect.ts) | PASS. Substituting either old implementation in a disposable copy failed its regression. The corrected journal requires host evidence and both mail summaries stay uncertain until status resolves. |
| [Paired launcher](../../tools/hodeconnect.mjs) with local mTLS and sink | PASS. Seven of seven at the [pinned candidate](hodeconnect-delivery.md#m4f-delivery-matrix) and seven of seven in a disposable copy pinned to merge `ca590d1bd5b85bb3225db1ea682255959bd359ed`. The temporary merge rehearsal used the same product schema SHA-256 `910e986c465db221a78cb42680043b0cac8d5ab6aaabe4d472336a6b06013488`. The merge archive SHA-256 was `264086a098de3d2424c7a4cbb12068bd26622122550f9a7ad1e50e8b9e8f0a14`. The repository pin stays unchanged. |

**Follow-up.** [Hosted Chrome](https://github.com/HodeTech/relavium-portal/actions/runs/52153285161) passed at `893c5ee` with 329 seconds of sequential browser checks. The [coverage job](https://github.com/HodeTech/relavium-portal/actions/runs/52153285158) completed its tests in the extended window, then failed the reliability and security ratings. The correction limits restore writes to streams with transient state and uses the producer's fixed Docker executable locations. That restore checked reset fields on expired leases. It did not establish active-reader fencing. At `0a9b9b3`, local coverage and preview also passed with a concurrent membership change before message replay and a failed status read just before the retention deadline.


## PR 9 follow-up review

**2026-12-27 · Portal engineering.** Source for review was `4b38a77`. Independent mail, money and support readers cross-checked the corrections. The table separates historical and current evidence. These results apply only to isolated fixtures.

| Portal revision | Environment and check | Observation | Verdict |
| --- | --- | --- | --- |
| `4b38a77` | [Hosted validation](https://github.com/HodeTech/relavium-portal/actions/runs/52157064204) | Package and browser checks completed. | PASS |
| `4b38a77` | [Coverage analysis](https://github.com/HodeTech/relavium-portal/actions/runs/52157064390) | Gate passed with 91.8% new-code coverage and 68 maintainability findings. | PASS |
| `4b38a77` | Local coverage and preview | 95.27% measured workspace lines. 3,940 local links checked separately. | PASS |
| `4b38a77` | Clean sibling pairs | Seven tests at the selected candidate and seven in a temporary merge rehearsal. Both used the schema digest above. | PASS |
| `285cc9b` | Disposable PostgreSQL · `pnpm test:ledger` | Seed and restore, restricted migration owner probes, actual locks, receipt replay, grant isolation, held readers and retry floors. | PASS |
| `285cc9b` | Local mTLS and sink · `node tools/hodeconnect.mjs ../HodeConnect` | Seven paired cases at [the pinned revision](hodeconnect-delivery.md#m4f-delivery-matrix). Local validation covers nine purposes in both languages. Three representative purposes exercise producer submission. | PASS |
| `c522078` | `pnpm run coverage` · Chromium | The dropped-read test matched text in the draft before the write response. It interrupted the write. | FAIL |
| `c522078` | Offline UptimeFinch and temporary HodeConnect merge | Four status revisions and seven merge compatibility cases passed. The product pin is unchanged. | PASS |
| `58a8b7e` | Clean local `pnpm run coverage` including `pnpm run ci` | Scoped the lost response to a read and waited for a saved article. Customer EN/TR at 320 and 1180 px, staff subscription proposal, cancellation, protected refund link, policy change and two real data pages passed. Measured 23,439 / 24,457 workspace lines (95.84%) across 125 files and 4,597 / 4,874 Node tool lines. | PASS |
| `58a8b7e` | `pnpm run check:preview` | Six local static artifacts matched. Browser previews passed in both languages. | PASS |
| `58a8b7e` | Clean paired launcher with pinned producer | Seven passed, zero skipped. Both source and schema digests matched the reviewed candidate. | PASS |
| `e05060b` | [Hosted validation](https://github.com/HodeTech/relavium-portal/actions/runs/52170614194) and [analysis](https://github.com/HodeTech/relavium-portal/actions/runs/52170614151) | Gate passed with 94.2% new-code coverage and 0% new duplication. 61 of the 68 original issue IDs closed. Seven remained and four different IDs appeared, all for repeated literals in SQL. | PASS |
| `df9e6b3` | Local coverage, previews and pinned pair | 23,458 / 24,471 workspace lines across 125 files. Six static files matched. Seven paired cases passed. Includes a separate migration rehearsal for stopped and live dispatches. | PASS |
| `df9e6b3` | Additional malformed-view probe in a temporary copy | An incomplete HTTP 200 after an interrupted support submission lost the message check in Chromium at 320 px in Turkish. | FAIL |
| Follow-up to `df9e6b3` | Same targeted browser probe with the account parser fix | Both HTTP 503 and a malformed HTTP 200 hid the pending action. Restoring the account offered the same message without an automatic resubmission. | PASS |
| P08-03 and P08-06 | Integrated activation | Pending the [registered dependencies](tracking.md#p08), approved terms and actual consumer qualification. | BLOCKED |

### Review decisions

- **Financial history and approvals.** Keep full replay for isolated histories under [ADR-0021](../decisions/0021-isolated-operations.md). Group days in one pass. Check portfolio size and query deadlines before expansion. A void retains its journal index and proof of non-execution and contributes no usage. A replacement keeps index 2. The end-to-end tests cover the actual refund and the [restricted staff decision](../reference/commerce.md#claims-and-decisions). The approval UI shows count and localized notice preview. Exact recipient sets stay private and approval must match the reviewed set.
- **Support.** The customer must retry an unchanged message ID and payload with the current membership revision. Reusing an obsolete revision would prevent recovery. A temporary view failure, including an invalid account payload, hides the support request. Recheck the account in memory before offering the original message again. A sign-out, page exit or scope change clears it. Only exact authorized staff receipts can be recovered across a policy change. Keep the owner capability projection. A retired inbound mailbox proof cannot be used again even for a prior delivery. Dedicated adapter fixtures can still seed individual events. Browser and database tests cover the service route and concurrent replies separately.
- **Operational boundaries.** Preserve per-request audit and quarantine evidence. Before connecting, Portal operations must qualify rate and size limits, retention, cleanup and capacity for audit, support and mail. Avoid selecting a retention period or deleting receipts without approval. Public status changes require a matched UptimeFinch contract. The simulation covers existing states. Staff bilingual checks are targeted. The full integrated matrix stays with P08-05.
- **Compatibility.** Follow [reader-first recovery](../runbooks/recovery.md#operations-and-mail-recovery). Recreate a disposable writer from a pre-expansion snapshot if an earlier PR draft was used. Historical Master migrations remain intact. No issue suppression, coverage scope change or remote disposition was requested.
- **SQL review.** Reuse the mailbox name inside the restore block. The ten reports in [support](../../packages/database/migrations/022-support.sql) group literals across independent PostgreSQL constraints, index predicates, JSON fields and routine bodies. A PL/pgSQL constant cannot cross those scopes. Preserve the static constraints and explicit response keys. For example, the topic `usage` and the `usage` reference in a response have different meanings.
- **Workflow verification.** The [access](../../.agents/skills/portal-review-access/SKILL.md) and [money](../../.agents/skills/portal-review-money/SKILL.md) checks now name both delivery summaries, the unchanged revision conflict, and decisions on suspended accounts. The isolated cases can run under P00-08. P00-07 still blocks real payment and email connections. No access to a sibling writer is needed.

**Repeat for review.** Inspect the diff from `4b38a77`. Hold a cancellation response behind a newer retry event, then restore a missing acceptance under backoff. Check that neither summary claims certainty. Change a support grant after losing a reply and verify a single authorized readback. Compare the last cent of an immediate transfer and a decision made after waiting on the member lock.
