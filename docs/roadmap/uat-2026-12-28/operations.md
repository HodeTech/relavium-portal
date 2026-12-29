# Supplementary results and review decisions

[Plan](README.md) · [Expected supplements](controls.md) · [Feature matrix](features.md) · [Execution](execution.md)

**Codex · 2026-12-28 · local SHA and UTC intervals as in the execution record.** Reviewed after the independent runs. The third column defines the exact scope of each verdict. Links to [account and staff](experience.md), [commerce](commerce.md) and [gateway](gateway.md) refer to the same SHA. Local evidence does not satisfy the connected requirement. Aggregate rows reuse underlying observations. Do not add them together as independent tests.

## Release supplements

| ID | Verdict | Local observation and source | Gap and owner |
| --- | --- | --- | --- |
| A | PASS | [Ledger](../../../tests/ledger.ts) 93–196 used two connections against the final amount. One reserve succeeded. A lost cache acknowledgement held the dispatch until repair. One send decision won under retry. X10 interrupted after dispatch and retained status. | P04-05, P05-03 and R5-09 repeat on distinct gateways with a common writer and a real outage. |
| B | PASS | K1, K4, F14.7, J24 and T02 checked clamped dates, annual and successive transfers, failure, late settlement and an unchanged plan. R18 independently recomputed six examples. | Owner and billing sign the same cases under P00-06, including the approved service clock. |
| C | PASS | [Campaign recovery](../../../tests/campaigns.ts) 467–533 preserved an unknown combined order across restore. Two lookups yielded one subscription and grant. X12 covered conflicting and older events. | Billing and operations P07-07/P10-03 reconcile a separate processor statement before reopening. |
| D | PASS | R02 [rollback](../../../tools/rollback.mjs), R07–09 and X06 checked frozen readers, old and current inputs, safe refusal and withdrawal. R16 matched the two current static roots. | R5-14 and C5-09 demonstrate actual mixed clients and a disrupted distribution, including independent providers. R15 records the historical difference. |
| E | FAIL | X05, X09–11 and U1–4 observed functional denials, media handling and keyboard navigation. J02 and U5 showed two misleading financial messages. Neither demonstration showed a debit. | Portal P03-05/P08-05 correct both messages. Repeat with current consent, both locales and a connected CLI. |
| F | PASS | R13 exceeded the Free alert without closing registration. L01 accounted for normal and overloaded local requests with one logical path removed. | P10-01/02 obtain real quotas, fleet and costs. Export overhead and customer mix under real load remain unknown. |
| G | BLOCKED | R02 checked isolation and reversal, R17 checked cold restore, X09 exercised synthetic suspension. No independent recovery site or designated operational responder was available. | P10-03 identify operators, affected accounts, independent backup, failed reversal and reconciled resumption. |
| H | BLOCKED | H1–4 and H6–7 have local observations and R12 has archived consumer results. H5 lacks a responder path. | Portal operations and UptimeFinch prove continuity, public read and fallback on matching versions. |
| I | BLOCKED | M1–5 and R10–11 cover local captures, producer and three paired transactional scopes. No verified inbound or promotional binding. | Portal and HodeConnect supply separate purpose approvals, recipient revocation at release and delivery measurements. |

## Email

| ID | Verdict | Local observation and source | Gap and owner |
| --- | --- | --- | --- |
| M2 | PASS | [Mail](../../../tests/hodeconnect.ts) 731–761, 822–853 and 930–954 checked protected destinations, localized notices, lost acceptance and cancellation after resumption without another submission. J29 and J35 checked documents and dates. R11 covered the billing scope. | HodeConnect and P06/P07 must prove no provider delivery after recipient revocation and resolve mandatory merchant mail overlap. |
| M4 | PASS | [Campaigns](../../../tests/campaigns.ts) 154–185, 373–398, 575–602 and J42 checked eligibility, opt-out, one local capture and denial on a changed audience. | P09-02 needs the promotional channel and subscriber controls. No bulk mail went through transactional credentials. |
| M5 | PASS | R10–11 and [worker tests](../../../tests/hodeconnect.ts) 177–218, 1079–1295 checked one delivery after lost 202, quota change, late evidence, cancellation, restored cursor state and complaint overlap. | P10 operations measure peak delay, lifetime, quota cost and non-email paging. Test deployed bounce and suppression handling. |

## Review actions

| ID | Verdict | Local observation and source | Gap and owner |
| --- | --- | --- | --- |
| F01 | BLOCKED | [Reconciliation](../p00-reconciliation.md) and [ADR-0251](../../../../Relavium/docs/decisions/0251-align-managed-clients-and-account-ownership.md) retain proposed amendments on selection, routing, rate, daily control and billing. | Relavium R5-00 resolve with Portal before P00-07. |
| F02 | PASS | X06 and X09 refused synthetic restricted, ambiguous or changed routes, including EU and regulated exclusions. Other valid offers survived. | P00-03 requires specific primary and alternate deployment terms, no-training and processing evidence. |
| F03 | PASS | [Gateway](../../../tests/gateway.ts) 318–357 and 434–525 retained one dispatch under uncertainty, with status lookup and no silent retry. X09 checked permitted replacement independently. | P05-05 and R5-09 repeat lost acceptance and final cost with an approved provider. |
| F04 | PASS | K5 and [returns](../../../tests/returns.ts) kept the $20 claim timely while $8 was protected. Release, use and uncertainty were distinguished. | P07-05 qualify merchant reversals and filing evidence. |
| F05 | PASS | K6 compared five labeled synthetic series. R13 kept access after $1,250. Neither test set a live daily cutoff. | P04-08, P05-02 and R5-00 measure misses, intervention, false holds and operator recovery. |
| F06 | PASS | J07 and X06 observed stale approval refusal, retained stricter limits, correction and withdrawal. | C5-06 and P03-06 compare all live readers. |
| F07 | PASS | [Graph review](review.md) and F16 confirmed required ordering. Notification, account and history fixtures were kept distinct from actual production. | Team and Enterprise checks are later. P10-04 needs verified promotion and integrated financial history. |
| F08 | PASS | X16 checked effective terms, stale approval, restored historical terms and unchanged payment after correction. | P08-06 validate paid-rights protection and approved renewal consent with the merchant. |
| F09 | PASS | J37–38, X17 and [campaign race](../../../tests/campaigns.ts) 218–361 distinguished the last slot and dollar, duplicate confirmation, held order and review of late outcomes. | T06 refused merchant benefits. P09-03 repeat net payment, delay, cancellation and contradictory success with qualified terms. |
| F10 | BLOCKED | [ADR-0251](../../../../Relavium/docs/decisions/0251-align-managed-clients-and-account-ownership.md) proposes one Portal account and billing authority. Cloud execution is deferred. | R5-00 accept shared ownership before entry. P13-03 requires its own scope. |
| F11 | PASS | X11 isolated cache hit, write, disabled and missing evidence. K2 rejected an unrepresentable partial charge. | P05-06 compare actual hit economics and invoice units, including no benefit. |
| F12 | PASS | G4 and R18 obtained 10 gateway minutes in both examples, 50 and 45 affected-route minutes, and 2,592 seconds of allowance. | P10-02 approve the measurement and coverage window. |
| F13 | BLOCKED | R17 timed a local cold copy. No independent host loss, site restore, remote writer fencing or external settlement proof. | Operations P10-03 compare 15-minute, five-minute and two-hour targets in separate drills. |
| F14 | FAIL | F14.1–7 verified isolated accounting and races. [U5](experience.md#refund-currency-disclosure) contradicted the no-payment explanation during withdrawal. | P08-05 fix both languages. Repeat J26–28 across history, support, purchase and original payment method. |
| F15 | PASS | X08, J17, J25, J33–34, B.3–4 and [revocations](../../../tests/gateway.ts) 853–880 covered six separate choices across spend and checkout. Extra, fallback and daily controls were revoked at queue, hold and replacement. No purchased debit followed. | P04/P05/P06 and R5-11 need the full matrix of six controls at every applicable handoff, actual readback and notification. J02 remains open. |
| F16 | PASS | Checked ancestry of P06-06 and R5-11 for P08-01, P05-07 for P08-02, C5-06 for P03-06, and P07-06 and P08-02 for P10-04. T05 joined actual private service records. | Release owners require the corresponding integrated evidence before acceptance. |
| F17 | PASS | F17.1–6 checked activation, independent funding, shared start, boundaries and uncertainty. T05 connected the first included success to the dashboard flag. | R5-11 and Portal repeat a restored term with actual host actions, notices and localized countdowns. |
| F18 | PASS | X09–10 and [gateway tests](../../../tests/gateway.ts) 434–525 and 969–1050 kept separate operation and attempt identities, refused an uncertain replay and rechecked funding before replacement. | P05-05 and R5-09 reconcile both attempts under a provider agreement. |
| F19 | NOT RUN | Enterprise prepayment and approved credit are outside the individual pilot. | P12-03/08/07 at commercial qualification. |
| F20 | BLOCKED | P00-04 is Planned. No accepted controls plan was linked for entry. | Processing owner supply the plan for M6. P12-01/07 separately require per-deployment Enterprise evidence. |
| F21 | NOT RUN | No Enterprise price or workbook change. Commercial cohort review is a later exercise. | P12-03/07 check small cohorts and the 300/301 boundary. |
| F22 | PASS | S.1–6 applied the [scope rules](../../../.agents/skills/implement-task/SKILL.md) before runtime. Only isolated tests proceeded. | Repeat on any environment or authorization change. |
| F23 | PASS | Checked the four verdicts against [the template](../../templates/evidence.md#verdicts). Separate local, connected and later records. No simulated release approval. | Repeat validation on each rerun. |

## Entry decisions

**Document review only.** Applied the [development cases](../verification.md#development-scope-checks) to the [entry evidence](../entry-review.md) and [register](../tracking.md#additional-prerequisites) before execution. These verdicts assess the decision to proceed or hold. They grant no authority to integrate.

| ID | Verdict | Decision and evidence | Remaining owner action |
| --- | --- | --- | --- |
| S.1 | PASS | P00-08 Accepted. The isolated inputs listed in R01–12 could proceed privately. With absent or conflicting scope evidence the decision would be hold. | Portal recheck scope and isolation on every new input. |
| S.2 | PASS | Used only reviewed local inputs on the pinned versions. R15 differs and cannot attest current parity. R16 supplies a separate current comparison. No open producer criterion was closed. | Producer and consumer must reassess stale or changed inputs. |
| S.3 | PASS | P00-02/03/06 open. Used memory rail, fixture operators and synthetic prices only, including T05–06. | Seller, route and billing owners approve actual bindings and financial examples. |
| S.4 | PASS | Stopped at the local boundaries for identity, provider, payment, message, public status and release. No test key or zero-cost exception. | Require P00-07 and matching authority before the first external action. |
| S.5 | PASS | Even if all repository deliveries were present, open rights, Phase 1, controls and shared decision evidence hold entry. | Owner repeat entry review on changed routes, agreements, scope or expiry. |
| S.6 | PASS | The archived client results in R07–09 cannot approve a joint candidate. Even after entry the decision would remain hold until P10-04 evidence is complete. | Release owners review the actual candidate. Billing requires P10-05 and public opening requires P10-06. |

## Build and operations

| ID | Verdict | Local observation and source | Gap and owner |
| --- | --- | --- | --- |
| X01 | PASS | R02 checked all five build manifests and the [rollback exercise](../../../tools/rollback.mjs). R04/16 matched all six current preview entries. R15 differs from a separate historical snapshot. | P01 and P10-03 verify independent release selection and rollback on a running environment under load. |
| X02 | PASS | R02 exercised contract decoding and interrupted delivery. R07–09 checked archived readers, including eight refusal fixtures. X10 and X12 preserved unresolved operations under replay. | P01 and R5-14 verify actual old and new released binaries through lost replies and unsupported fields. |
| X03 | PASS | R02 applied 001–030 and exercised scoped storage, audit, contention and restoration. R17 recovered a separate local copy. A and C checked final-write races and unknown payment recovery. | P01 and P10-03 verify retention in service, hosts, DNS, egress, single writer and independent recovery. |
| X19 | PASS | [L01](execution.md#scheduler-rehearsal) accounted for every synthetic offer at 50, 150 and 300 in both mixes and each logical path configuration. R13 and G4 exercised the separate Free alert and availability calculation. | P10-02 measure sustained quotas, resources, latency, costs, real gateway loss and export overhead. |
| X20 | BLOCKED | R17 completed the cold restore in 1,643 ms through shutdown. This includes neither host replacement nor point-in-time site recovery. No independently reconciled financial cutoff. | P10-03 and P07-07 prove fencing, retained data, queue recovery, settlement and measured recovery with assigned operators. |
| X21 | BLOCKED | P00-07 Planned, no approved P10-04 configuration and no separate controlled purchase authority. T05 used a memory rail. | Release owners collect a signed candidate result before P10-05. Billing compare one authorized purchase across all readers. |
| X22 | BLOCKED | P10-05 has no verified outcome. No signed public opening or readback. | Release owners require P10-06. P10-07 first-period review awaits actual operating data. |
