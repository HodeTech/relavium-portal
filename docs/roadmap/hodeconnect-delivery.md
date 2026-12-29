# HodeConnect integration delivery form

**2026-12-28 · Portal engineering · Individual pilot · Synthetic development**

This is the Portal copy of the [producer form](https://github.com/HodeTech/HodeConnect/blob/5380b20ad756aad5bf9e99445b99a0d989e9ae8f/docs/integrations/template.md). Read it with the [consumer profile](../reference/hodeconnect.md) and [Mail 1–5 checks](verification.md#hodeconnect-acceptance). No real environment was configured.

## Identity and ownership

| Field | Development result or owner |
| --- | --- |
| Product and work | HodeTech/relavium-portal · P02-01/02/04, P06-06/07, P07-03, P08-04/05 · Portal engineering owns product decisions and code. The platform team owns delivery controls. A primary and backup on-call contact and independent escalation channel are pending with operations. |
| [P09-02](p09-evidence.md#terms-and-audience) · outside the delivery matrix | [PR 10](p09-evidence.md#pr-10-merge-verification) merged local consent and eligibility checks at `b11b561`. No promotional sender, recipient, API request or queue is configured. A separate contract is required before delivery. |
| Last paired Portal merge · PR 9 | Portal [Master `53ff9e2`](p08-evidence.md#pr-9-merge-verification) and reviewed head `fd28185` share input digest prefix `a1eabf8a7831`. Migrations 024 and 025 extend the original outbox with evidence and summaries. All seven paired tests passed on the clean Portal merge with [the pinned producer](#m4f-delivery-matrix). The separate `ca590d1` producer rehearsal did not change the pin. |
| Previous baseline · PR 8 | Portal [Master `9a42318`](p07-evidence.md#pr-8-merge-verification) and `development` at `33b215e` both have inputs `c0de2c5b0cbb`. Earlier rehearsal at `32d0cc2` with inputs `9d0de27c2362`. Each prefix is the first 12 characters of `sourceState().metadata.inputs` from [the input manifest](../../tools/source.mjs) on a clean checkout. HodeTech/HodeConnect `7937775cd39571388b7abdc15ee44fdae268b1ed`, package 0.7.0, API 2.0.0 in OpenAPI 3.1.0. Migration 019. |
| Application boundary | Three isolated test scopes under `hodetech/relavium/portal-<family>/development`. Families are `identity`, `device` and `billing`. Disposable loopback mTLS endpoints share only the isolated producer lab. No other product shares its grants. |
| Discovery and custody | Expected and observed one right per key. `messages.write` validates and submits, `messages.read` looks up keys and statuses, `messages.cancel` stops the intent and `events.read` polls. Synthetic policy 1 and revision variants. The paired lab covers quota warn 1, enforce 2 and off 3. The local harness holds four distinct single-right keys for one family in one process. Each deployed worker must receive only its own grant. Only the writer discovers senders. No staff or template management identity. |
| Network and credentials | Test harness only. The producer creates disposable server and client certificates, a CA, tokens and a local sink. Portal uses an injected peer and a reserved origin. No service DNS, private route, trust bundle, live keys or persistent credentials. See [environment decisions](#environment-decisions). |
| Volume and cost | One recipient per intent, no copies. One bounded loop per family and operation class. No billable sends. Forecast volume, peak, budget, sender verification, technical capacity and alert routing are pending with Portal operations and the HodeConnect platform owner. |

## M4f delivery matrix

**Candidate** HodeConnect PR 7 · `5380b20ad756aad5bf9e99445b99a0d989e9ae8f`, REST v2. Verify SHA-256 of the full `git archive --format=tar` output `953bb94951d4bc85a601f2b65a060d4365c559ed2d65f7eddae9a57601530174` and `contracts/v2.openapi.json` bytes `910e986c465db221a78cb42680043b0cac8d5ab6aaabe4d472336a6b06013488`. Use clean physical siblings at the selected commits. For a new merge commit independently verify both digests and repeat the paired run. Never update expected values from test output.

All scopes start with `hodetech/relavium/` and end with the environment. **Four grants** means a distinct bearer per `messages.write`, `messages.read`, `messages.cancel` and `events.read` under the application mTLS identity. Only synthetic addresses are listed. **Platform setup** means approved exact scope, assigned sender address and class, direct content, advertised key/version pairs, policy and independent quota revision, retention, per-grant credential and certificate bindings with expiry. No real address is assigned.

| Application | Environment | Profile and class | Grants | Expected sender | Classification and text version | Event owner | Cancel | Rollback | Platform action |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `portal-identity` | development | `accounts` · identity | Four grants | `accounts@example.invalid` | `sign-in`, `recovery` · `"1"` | `p_mail_identity` | Replacement, invalidation, closure or expiry | Disable selection, retire proofs, reconcile old keys | Platform setup and short-lived code capacity |
| `portal-device` | development | `devices` · notification | Four grants | `devices@example.invalid` | `device-connected`, `device-disconnected` · `"1"` | `p_mail_device` | Preserve order, stop on authority loss or expiry | Drain existing events in order, retain checkpoint | Platform setup and independent device alerts |
| `portal-billing` | development | `billing` · transactional | Four grants | `billing@example.invalid` | `receipt`, `recharge-paid`, `recharge-failed`, `renewal-failed`, `renewal-reminder` · `"1"` | `p_mail_billing` | Recheck recipient, purchase, refund hold, renewal and deadline | Freeze new selections, keep pending stops and reconciliation | Platform setup and verified release barrier |
| Support | local simulation | No assigned profile | None | None | No M4f classification | Private `p_support` sink | Recheck member, order and staff grants at capture | Pause capture and keep tickets | Supply M8 authenticated inbound and routing contract |

**Current scopes.** Keep the three original applications, leases and cursors. Apply Portal 024 and 025 after 019–023. HodeConnect migration 013 belongs only to the producer. Rotate within the same scope. During rollback keep compatible readers and reconcile late status, cancellation and evidence before reopening. No capture replay.

**Combined scope.** Rejected under the [M4f decision](../decisions/0013-hodemail.md#m4f-scope-amendment). It requires approved equal retention and access, a single stream owner and a persistent scope–message–family mapping for events arriving before receipts. Preserve old credentials and independent queues until the historical applications are drained.

**Private connection.** The [offline target validator](../../apps/api/src/mail/transport.ts) accepts only a matching assignment with explicit generation and lifetime, canonical private HTTPS origin, private IPv4 and port 443. It creates no socket. The only connected adapter permits development loopback with verified TLS 1.3. At P00-07 obtain authorization for each environment, bind separate database namespaces, real mailbox and account authorities, pin the approved destination and DNS name on the private product route, and load credentials from the approved custodian. Complete the platform's signed `check` generation for every certificate and key before `active`. Repeat discovery, validation, cancellation, credential renewal, restoration, load, alerting and controlled delivery with explicit permission. A test endpoint cannot substitute for the assigned origin.

## Workflow decisions

The table and common controls below together apply to **each** workflow. The previous path is private capture, with no external sender. Per-family `mail.stream.enabled` defaults to false. Select only new events. No customer-facing switch or automatic fallback exists.

| Family and trigger | Business identity and authority | Copy revision 1 · validated fields and expiry |
| --- | --- | --- |
| Identity · sign-in | New challenge ticket for an explicit request. A new user may enroll. An existing disabled member may not receive a code. | Six digits as text, five minutes from issuance, CLI distinction and non-sharing guidance. |
| Identity · recovery | Separate challenge ticket, active existing user, same non-disclosing public response. | Independent recovery copy includes session consequences. Same time and attempt limits. |
| Device · connected | Immutable notice ID and active member owning the connection | Sanitized label of 1–48 characters, short reference and device link. 24 hours from the change. |
| Device · disconnected | Distinct disconnect ID, same member and predecessor check | Same fields, explicit disconnection. Never include a proof. Same 24-hour bound. |
| Billing · receipt | Personal scope and paid order. Verify ownership and dispute state. | Original document locator, no payment details or attachment. 24 hours from the decision. |
| Billing · recharge paid | Personal scope and automatic order, one combined receipt | Authorized receipt destination and explicit automatic funding title. 24 hours. |
| Billing · recharge failed | Personal scope and unsuccessful automatic order | Billing action link without instrument details. 24 hours. |
| Billing · renewal failed | Personal scope and unsuccessful renewal order | Distinct failure copy and billing action link. 24 hours. |
| Billing · renewal reminder | Scope, contract order, term end, 3/30/7-day offset and authorizing settings revision. Recheck authority, automatic renewal, refund hold, schedule and price. | Paid plan enum, UTC date, positive USD cents formatted to two decimals, protected management link. Expire at the end of the applicable one-day window. |

### Common controls

- **Recipient and sender.** Only server-derived synthetic addresses. Read current language before freezing a notice. Use the requested EN/TR language for a challenge. No language or channel fallback. Each opaque recipient maps to `to[0]`. The required [sender profiles and classes](../../apps/api/src/mail/config.ts) use `accounts` / identity, `devices` / notification and `billing` / transactional. No reply profile, copies, free-form sender, labels, external reference, asset or supplier scheduling. Transactional messages grant no marketing permission.
- **Content and data.** Portal owns direct plain-text subject, copy, links and language. Managed template creation, versions, translation fallback and publishing are inapplicable. Match `direct`, effective locale, sender profile, policy, recipient count, role, index and expiry before accepting the receipt. A receipt cannot prove address or body content. The [synthetic samples](../../tests/fixtures/hodeconnect-lab.mjs) cover both languages. Addresses, codes, labels and order links are restricted. No card data, workflow content or staff notes.
- **Storage.** [PostgreSQL](../../packages/database/migrations/019-hodeconnect.sql) holds event, API version, random key, recipient, absolute deadline, attempts, lease, receipt and state. Encrypt with the family vault before dispatch, binding the ciphertext to the event. Use an independent identity signing secret across participating API instances. Purge the envelope on acceptance, durable stop or expiry sweep. Restore clears all code envelopes. Keep late receipt checks possible through minimum metadata. Retain business deduplication through restore. Live retention and key rotation require approval.
- **Transport.** Five seconds per call, 32 KiB request and 1 MiB response limits. No redirect or automatic HTTP retry. Up to four submission attempts within the original deadline. Wait exponentially with jitter and honor longer server delays. Park persistent failures for review. Use only the JSON body `{"key":"<original UUID>"}` for lookup and submission cancellation. Single-message cancellation has no request body. Exclude message content. Match a cancellation of an accepted message by submission and message ID. Learn final state independently. See [failure and recovery](../reference/hodeconnect.md#failure-and-recovery).
- **Events.** One consumer per scope, 50 events per page, five-second empty-page delay. Store unmatched events, highest message revision and cursor atomically. A database restore starts a new generation. A cursor gap retains the generation. The only secondary effect is a review record keyed by family, event and reason. No customer-visible grant or financial mutation follows.

## Operations and monitoring

| Decision | Local policy and production owner |
| --- | --- |
| Health and alerts | [Worker health](../../apps/api/src/mail/worker.ts) groups pending age, ambiguous acceptance, cancellation, latency, state, issue, gaps, unmatched events and review counts. [Client discovery](../../apps/api/src/mail/rest.ts) reports the earliest credential horizon. Monitor the last committed event page separately from message volume. |
| Initial response targets | Proposed for rehearsal review only. Investigate codes waiting 30 seconds, notices waiting five minutes, missing page progress for one minute, any unknown result, unresolved gap, scope error or lost telemetry immediately on detection. Confirm thresholds against real traffic with operations. |
| Quota and reports | Monitor blocked requests separately from warned and admitted volume. Count accepted intents separately from recipient outcomes. Use UTC, producer admission time for volume and evidence time for delivery. Reconcile recipient totals and actual supplier cost with the platform owner before close. Never infer delivery from acceptance or zero failures from missing data. |
| Recovery owner | Portal operations pauses new selection and reviews the existing keys. Platform investigates provider uncertainty, retention, suppression and identity drift. Start recovery within the seven-day event window and the discovered receipt retention of 32 days. Preserve unresolved evidence. Never reuse a key for a new decision. |
| Logging | No raw client payload logging. Retain only bounded diagnostic categories and aggregate health outside restricted database evidence. Never log bodies, credentials, addresses, cursors, keys, customer IDs or private links. Restricted access, retention, deletion proof and independent paging require operational qualification. |

## Verification

### PR 7 product contract verification

**2026-12-27 · Portal engineering · Isolated**. Consumer `5457a35527fb73b0497a5e92982c0619f15242e1` against [the exact candidate and both verified digests](#m4f-delivery-matrix). The existing HodeConnect checkout at `99c036a` had the same product schema and a different source revision. It remained untouched. Two clean physical siblings supplied the pair. Node 22.23.1, Portal pnpm 10.34.10, producer pnpm 12.18.0, Python 3.12, offline dependencies, local Docker, disposable PostgreSQL, loopback mTLS and a synthetic mailbox.

| Check | Observation | Verdict |
| --- | --- | --- |
| Previous Portal `d462d90` against `5380b20` | Exit 1 as expected. The old [launcher](../../tools/hodeconnect.mjs) refused the commit mismatch before setup. | PASS |
| Direct contract regression | The previous reader allowed a 65-character local part, hidden header controls and an ambiguous case variant. [REST checks](../../tests/hodeconnect-rest.ts) now reject these before submission. The single-recipient and EN/TR constraints remain. | PASS |
| `node tools/hodeconnect.mjs ../HodeConnect` | Exit 0, 7/7. Identity had no default lifetime. Lost 202 and early events produced one sink item. Tested exact scope and mTLS rejection, device and billing, same key across scopes, pause isolation, lost cancellation, quota changes and late proof without a new status revision. | PASS |
| Producer in a separate verified archive | `pnpm verify` and `pnpm test:integration` exited 0. 295 tests, 10 additional checks and seven integration tests passed. Producer migrations stayed in its own lab. | PASS |
| `pnpm ci` | Exit 1. The pnpm built-in is unimplemented in this toolchain. | FAIL |
| `pnpm run ci` and `pnpm run check:preview` | Exit 0 each. Includes storage, ledger, device revocation, billing deduplication, per-scope recovery, account and EN/TR browser tests. | PASS |
| Connected operation | Real grants, routes, provider delivery and inbound support remain outside this qualification. | NOT RUN |

**Review and rollback.** Inspect `d462d90..5457a35` across the launcher, [route](../../apps/api/src/mail/config.ts), [rendering](../../apps/api/src/mail/content.ts), [reader](../../apps/api/src/mail/rest.ts) and [paired fixture](../../tests/fixtures/hodeconnect-lab.mjs). Try a valid alternate profile, a duplicate case variant and a missing deadline. An uncertain request must retain its key, bytes and original scope. For rollback Portal operations pauses new selections, reconciles existing keys with compatible readers and restores the previous matched client, commit and both pins together. Recheck the old pair before reopening. No database change or replay through another sender is required. The existing contract review workflow covers these checks.

### M4f local qualification

**Previous candidate** HodeConnect `3d318314961e6823193362546b8082c391443c13`, REST v2. Verify the SHA-256 of the producer Git tar archive `0f118f6f382d2460241e241d1b288afbc5eaf1a36381fbec14faba083b251736` and extracted `contracts/v2.openapi.json` `12be93e7d30f95e460d43f186c764a755900e35f1edeb3140cd13913e61318eb`. Run against a local clean sibling only. Compare contract and implementation and repeat the pair on any merge SHA.

| Revision and environment | Observation | Verdict |
| --- | --- | --- |
| Portal `2bd8610` clean archive · old pin then candidate pin alone | Both paired runs exited 0 with 3/3 cases. | PASS |
| Portal `2bd8610` · focused discovery | Rejected extra profiles and positive off revisions. | FAIL |
| Portal `6f59313` · [expanded fixture](p08-evidence.md#hodeconnect-m4f) | Repeated profile discovery and the seven paired cases. See the [candidate recheck](#verification) for subsequent changes. | PASS |
| Candidate archive · initial `pnpm verify` | Exit 1 with the system Python missing `jsonschema`. No producer checkout changes. | FAIL |
| Candidate archive · Node 22.23.1, pnpm 12.18.0, Python 3.12 with pinned dependencies, local Docker | `pnpm verify` exited 0 with 286 tests and 10 additional checks. `pnpm test:integration` exited 0 with seven tests. | PASS |
| Portal · [P08 results](p08-evidence.md#hodeconnect-m4f) | Consumer `328a219d24d1beba68a25b0aba50e957252d184a`. Seven paired tests passed on the unchanged rerun after a local database startup timeout. See the linked record for commands and exclusions. | PASS |

### Earlier qualification through PR 8

**Darwin arm64 · 2026-12-27 · Portal engineering.** Run the [local procedure](../runbooks/development-environment.md#hodeconnect-paired-rehearsal). The producer and Portal checks use separate temporary writers.

| Check and environment | Observed result | Verdict |
| --- | --- | --- |
| HodeConnect · `pnpm test:integration` with system Python | The second client's local TLS exercise failed under LibreSSL. No TLS checks were disabled. | FAIL |
| HodeConnect · `PATH=/opt/homebrew/bin:$PATH pnpm test:integration` | OpenSSL-backed Python, Node 22.23.1, pnpm 12.18.0 and Docker. All seven tests passed, including unrelated trust rejection. | PASS |
| Portal · `node tools/hodeconnect.mjs ../HodeConnect` | All three loopback mTLS suites passed against the producer server. Validated 18 purpose/language combinations. One synthetic submission per scope, identical retry, lookup, status, cancellation, pre-acceptance barrier and event readback. | PASS |
| Portal · `pnpm test:ledger` | [Worker cases](../../tests/hodeconnect.ts) passed against private PostgreSQL. Includes rollback, unknown recovery, locale change during validation, duplicate requests, lease takeover, authority and locale changes, lost 202, 429/503, disabled writing, revoked or changed reminders, failed cancellation, expiry, grant renewal, pre-receipt events, page races, 410 and cold restore with a lower revision and missing status. | PASS |
| Portal · `pnpm run coverage` on `32d0cc2` | Lint, types, stack, five builds, synthetic services, storage, ledger and account suites including EN/TR browser runs at 320 and 1180 pixels passed. Measured 18,349 of 19,035 application and package lines (96.40%). | PASS |
| Portal · `pnpm run check:preview` on `32d0cc2` | The clean build verified all six public preview files and both languages. The earlier uncommitted tree correctly failed the clean-source requirement. | PASS |
| Portal · [PR 8](p07-evidence.md#pr-8-review) · paired test at `9a74247` | Three scopes passed with a fresh offline build of the pinned producer. Each scope submitted one of the exact samples validated in the 18 renders and repeated the same key. | PASS |
| Portal · `pnpm run coverage` and `pnpm run check:preview` at `4bad070` | Measured 18,856 of 19,614 application and package lines (96.14%). Checked all five billing purposes, accepted recipient revocation, renewed consent, repeated cancellation after a late refusal, prior-generation complaints, stalled pages, concurrent recovery and all six preview files. | PASS |
| Portal · `pnpm lint`, `pnpm typecheck` and `pnpm test:ledger` at `9af6551` | Reproduced a missing renewal failure notice after a processor cancellation and verified the fix. An unsent order produces no such notice. | PASS |
| Portal · `pnpm run coverage` and `pnpm run check:preview` at `fe6db6c` | 18,936 of 19,699 measured application and package lines (96.13%). Repeated the subscription, finance, mail, access and browser suites with separate staff review output and decision buttons. | PASS |
| Portal and HodeConnect · paired rerun at `fe6db6c` | Three paired scopes passed. The seven producer checks also passed in a separate offline installation from the pinned archive. | PASS |
| Portal · `ca8b7a8` · `pnpm run coverage` and `pnpm run check:preview` | 18,981 of 19,739 measured application and package lines (96.16%). The regression with an incomplete 202 reconciled by key with exactly one submission. Malformed status evidence still fails closed. | PASS |
| Portal · `ca8b7a8` · paired rerun | The clean-tree check rejected a modified sibling. All three loopback suites passed from disposable clean copies of the two pinned revisions with offline dependencies. | PASS |
| Portal · `33b215e` · `pnpm run coverage` and `pnpm run check:preview` | This run hit one more line than the independent [Master run](p07-evidence.md#pr-8-merge-verification) on the same inputs. The original profiles do not establish which line differed. 19,078 of 19,847 measured application and package lines (96.13%). Includes the [Sonar review](p07-evidence.md#sonar-review-at-743e900), private database recovery and both browser languages. | PASS |
| Portal · `33b215e` · paired rerun | All three REST v2 loopback suites passed against the pinned HodeConnect revision in disposable clean copies with offline dependencies. | PASS |
| Portal · Master `9a42318` · merge replay | Repeated the three paired REST v2 suites against the pinned producer in disposable clean copies. The isolated ledger, account and recovery suites passed on the merge commit. | PASS |
| Portal · earlier documentation review | 139 Markdown files, 3,723 local link occurrences, 34 distinct cross-project dependency edges, 136 product decisions and 48 journey references checked. The delivery form and profile tables rendered consistently. | PASS |

## Environment decisions

| Stage | Evidence required and owner | Verdict |
| --- | --- | --- |
| Private network and account | Portal infrastructure and HodeConnect platform must provide a restricted record for each scope. Private peer, approved route, DNS, fixed HTTPS origin, sender, grant, certificate binding and panel audit remain pending. | BLOCKED |
| Identity and recovery | Platform and Portal operations must rehearse certificate rotation and revocation, pause and rollback on that network. Proposed rotation margin two hours before expiry, subject to the platform runbook. Reconcile all subscribers before reopening. | NOT RUN |
| Feedback and capacity | Platform must qualify actual route, sender approval, suppression, feedback, trace redaction, data retention, revocation before release and supplier recovery. Commerce must confirm mandatory merchant communication ownership. | NOT RUN |
| Independent escalation | Operations must disconnect telemetry, verify an independent alert and recovery, and confirm the primary and backup responders. | NOT RUN |
| First controlled delivery | Closed. Requires P00-07, environment approval and separate release owner authorization. Agree one non-critical flow, observation window and rollback owner before enabling anything. Login requires its own later qualification. | BLOCKED |

After P00-07, have the platform team check each machine identity against its single assigned operation per the [network guide](https://github.com/HodeTech/HodeConnect/blob/5380b20ad756aad5bf9e99445b99a0d989e9ae8f/docs/integrations/network.md). A connection probe alone cannot establish the active grant. Compare `HC_EXPECTED_RIGHT` after activation for each identity before releasing a job.

The reserved configuration names for future private handoff are `HC_MAIL_ORIGIN`, `HC_EXPECTED_SCOPE`, `HC_TOKEN_FILE` and `HC_MAIL_TLS_DIR` per grant. No environment value is read by the Portal adapter. The platform owner must record trust bundle revision, maintenance window and expiry in a restricted record. A local pass provides no such record.

**Review and handoff.** The [API modules](../../apps/api/src/mail), [access](../../apps/api/src/access), [checkout](../../apps/api/src/checkout), [evidence migration](../../packages/database/migrations/024-mail-evidence.sql), [summary migration](../../packages/database/migrations/025-mail-summary.sql), [restore fence](../../packages/database/restore-access.sql) and [paired test](../../tools/hodeconnect.mjs) changed in Portal. Independent contract, implementation and handoff reviews led to tests for lease races, device order, paused receipts, API remount, cancellation after a plan change and a cancel/resume cycle. The workflow retains isolated checks and a separate connected gate. For the next review, lose a 202, change the recipient's authority and interrupt cancellation. Confirm the same key remains stopped, the evidence survives restore and no payment or account authority changes. An accepted message can leave the queue before cancellation arrives. Prove a release barrier at Mail 2 or hold that live flow.
