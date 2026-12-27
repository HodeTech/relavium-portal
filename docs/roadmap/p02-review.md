# PR 2 review and follow-up checks

**2026-12-22 · Portal engineering · Codex self-review · development · Darwin arm64.** The two supplied reports concern [PR 2 at 571fd16](p02-evidence.md#reviewed-head-at-571fd16). Local work also includes the customer design at 4d72c00 and isolated HodeMail preparation at e9f2a5a. Findings below were compared with both the original head and the current code. The [ADR-0012 amendment](../decisions/0012-isolated-accounts.md#amendment-for-the-pr-2-review) applies only to this local profile.

## Disposition

The first column uses the identifiers from the two reviews. The first two implementation reviews corrected the initial account work in a9ecb13 and fbdb623. Device and staff corrections followed in f1b1f46 and 5542329. The [historical record](p02-evidence.md#pr-2-validation) retains the failed hosted runs, the retry at 0ae36bd and the final runner budget at 571fd16.

| Finding | Resolution and evidence |
| --- | --- |
| P1-1, P2-14 | Reconciled the [PR range, local rerun and hosted checks](p02-evidence.md#reviewed-head-at-571fd16). Split the task verdicts and corrected the link count. Separated the earlier [host comparison](p01-evidence.md#relavium-account-reader) from the reproducible 28-test reader check. |
| P2-1 | ad3b3eb carries lost observation coverage across the adjacent minute, including a first refusal and an already-open slot. [Regressions](../../tests/observation-runtime.ts) exercise new identities beyond capacity, failed pulses and rejected delivery during shutdown. |
| P2-2 | 0782321 separates verification and cooldown by purpose. In both send orders a pending recovery remains usable. Recovery invalidates earlier login attempts. Unknown results require a session check. [Identity checks](../../tests/accounts.ts) cover failed attempts on abort, issuer conflicts, recent sessions, simultaneous callbacks and cookie lifetime. |
| P2-3 | 0782321 refuses an allowed exercise replay against a new policy revision. Identical mutations retain historical receipts. The [staff suite](../../tests/staff.ts) covers role validation, ownership transfer, policy retention and separate session expiry. It exposed a staff logout failure when the provider lookup hit an absent table. Local staff logout now retires the verified session and clears the cookies directly. |
| P2-4, M2 | 0782321 adds the [custodian step](../runbooks/recovery.md#account-restore). The physical restore compares the destination, canonical state and post-fence results. The [built-service check](../../tools/account-service.mjs) separately uses same-process proofs to exclude key rotation as the reason for rejection. The launcher retains failed restores for investigation. |
| M1 | 0782321 keeps member-before-challenge locking. A [controlled concurrent update](../../tests/devices.ts) proves that a newly visible approval returns a retryable pending result and exactly one later poll receives a credential. |
| P2-5, P2-6, M4 | bf63510 restores keyboard focus after busy states, tab checks and remounts. A client that sees an already expired timestamp retries after 30 seconds. The customer redesign already put the main heading first. The warning is now a named section with an acknowledged state. A language change preserves a pending review. A changed revision invalidates disconnect confirmation. |
| P2-7, M3 | bf63510 removes inherited padding and border, preserves the label hit area and compares rendered checkbox pixels in both states. A dirty draft blocks role selection and assignment. Field errors and saved permissions have programmatic descriptions. |
| P2-8, P2-9 | bf63510 pauses the virtual clock relative to the stored deadline, then crosses expiry while the follow-up read is held. [Offline Chromium](../../tools/accounts.mjs) checks all tabs, popups, sockets, browser diagnostics and multiple cookie deletions. This surfaced a CSP diagnostic from the schema library's feature probe. Browser entry points disable dynamic compilation. Static bundles exclude private routes. |
| P2-10, P2-13 | ad3b3eb, 0782321 and bf63510 directly verify database delivery state, failure isolation, sibling sessions, approval cancellation, target binding, poll deadlines, continuation invalidation, warning chronology and built API behavior. The private entry points reject an absent isolated environment. |
| P2-11 | 0782321 checks four new logins against financial and foreign tables with SQLSTATE 42501 and verifies table, column and function grants. Locks inside 004–006 cause a bounded failure followed by a successful retry. |
| P2-12 | bf63510 rechecks an independent signed-out page during the approval failure. Two private health routes return 200 and 503 with one readiness field and no cookies. This does not exercise the production exporter or any live UptimeFinch probe. |

## Scope decisions

- **Revocation with zero connected devices remains available.** An approved grant can still be awaiting its first poll. Disconnect all must cancel it. The UI explains this consequence. The browser checks the refused poll.
- **Observation semantics remain explicit.** The [isolated scheduler](../reference/operations.md) has one host owner. Its latest closure can be unqueued. Read queue state and failures separately. The 500 ms stop budget includes an in-flight tick. A busy probe declines a refresh without replacing the last health result. A distributed lease would require a shared runtime outside this rehearsal.
- **Restricted access remains restricted.** A malformed device page still prevents a partial authority view. Staff get separate permissions on the current resource. No new journal reader, live authentication event stream or delivery scheduler was introduced. The [integration prerequisites](../reference/access-control.md#integration-prerequisites) include operator attribution, protected session storage, retention, abuse controls and durable processing. Synthetic identities, ASCII terminal labels, synthetic admission and explicit completion remain local fixtures.
- **Deployment guidance is historical.** The [successful owner probe](p01-evidence.md#helsinki-receiver-and-owner-probe) did not publish. The [publication procedure](../runbooks/helsinki-preview.md#publish-to-helsinki-test) now explicitly closes readiness after each attempt. No infrastructure or delivery setting changed.
- **Workflow check.** The [access review](../../.agents/skills/portal-review-access/SKILL.md) now explicitly tests cancellation before consumption, receipts, recent linking and policy replay. Both implementation entry points still reach the same procedure. The [entry conditions](entry-review.md#isolated-development) permit synthetic checks. Real issuers, mail delivery, passkeys and host integrations still require P00-07 and their direct inputs.

## Local verification

Node 22.23.1, pnpm 10.34.10, Bun 1.5.0, disposable PostgreSQL 16.16 and offline Chromium. The following results are local. Review edits to the documentation were present during the initial CI run.

| Check and revision | Observed result | Verdict |
| --- | --- | --- |
| P02-01 · bf63510 · `pnpm run ci` | One Free owner per principal. Recovery, concurrent callbacks, challenge isolation, inactive membership, migration rollback, cold restore and session invalidation passed. | PASS |
| P02-02 · bf63510 · same command | EN/TR at 320 and 1180 CSS pixels, stale changes, keyboard recovery, clipboard fallback and home transition after a fixture completion. | PASS |
| P02-03 · bf63510 · same command | Private approval, poll race, cancellation, code expiry, delayed decision and separate readiness responses passed. | PASS |
| P02-04 · bf63510 · same command | Six terminals, one synthetic allowance, 21-device pagination, controlled expiry, warning acknowledgement, revocation, retained notice state and ordered replay passed. | PASS |
| P02-05 · bf63510 · same command | Owner changes, withdrawal, access replay, failed refresh, staff sign-out and role editor passed. The checkbox comparison used English at 1180 and Turkish at 320 CSS pixels. | PASS |
| Failure injection · local copy of 0782321 | Incremented the restored member revision before digest comparison. The account run stopped at the custodian, with both clusters stopped and the archive present. Inspected and removed the synthetic test copy after verification. | PASS |
| Relavium reader · 0782321 | `sh tools/client-baseline.sh ../Relavium accounts` passed the envelope checks and 28 focused tests on 785d85d55. | PASS |
| Operations · bf63510 | `pnpm test:status` passed the four [pinned UptimeFinch comparisons](../reference/uptimefinch.md#isolated-comparison-with-the-relavium-reader). | PASS |
| Dependency metadata · bf63510 | Compared [lockfile](../../pnpm-lock.yaml) SHA-256 `84f64767a4906fd4a6f693c267afbef5fc246de57fb8eeb616f8b6dd40915b8f` against 36261b3. All twenty additions match installed name, version and MIT metadata, have integrity pins and declare no install hooks. | PASS |
| External advisory check | The offline package review establishes metadata only. No public registry submission or advisory clearance. | NOT RUN |
| Hosted checks at local handoff · bf63510 | No hosted result was available at this handoff. See the later PR update below. | NOT RUN |
| Live qualification | Real sign-in, CLI, Managed calls, HodeMail, deployment and operational recovery require separate evidence. | BLOCKED |

## Review of bf0e0a1

**2026-12-22 · Codex · development.** The [SonarCloud check](https://github.com/HodeTech/relavium-portal/runs/157210306352) on bf0e0a1 rated new-code reliability C against the required A. The only bug was S6959 in [ReportChart](../../apps/portal/src/report-chart.tsx). Rendering an empty series reproduced the exception. The 133 maintainability findings were separate from this gate failure.

| Check | Observation | Verdict |
| --- | --- | --- |
| SonarCloud · bf0e0a1 | New-code reliability missed the threshold. | FAIL |
| SonarCloud · 839b7aa | The [quality gate passed](https://github.com/HodeTech/relavium-portal/runs/157221802184) with no remaining bug. Two new maintainability findings prompted a follow-up to simplify the bilingual chart labels and check cookie attributes with a set. | PASS |
| Ubuntu validation · [839b7aa](https://github.com/HodeTech/relavium-portal/actions/runs/50930490831) and [9e2f62c](https://github.com/HodeTech/relavium-portal/actions/runs/50931232069) | The 240-second browser limit interrupted the fourth journey. The [previous passing run](https://github.com/HodeTech/relavium-portal/actions/runs/50927100559) took 237 seconds for staff and four customers. | FAIL |
| [Ubuntu validation](https://github.com/HodeTech/relavium-portal/actions/runs/50932389439) · 0a214fd | Closing the second tab before advancing the device clock brought the browser suite to 54 seconds with unchanged action deadlines. The temporary six-minute allowance was unnecessary. Retain the original 240-second limit. | PASS |
| Restore · bf0e0a1 · disposable copy | Reactivating a retained inactive issuer before the [custodian check](../../tools/fence.mjs) blocked reopening. The existing [snapshot](../../tests/fixtures/owners.ts) includes every account column. The separate owner comparison remains stable across an explicit re-link. | PASS |
| Charts · cf415e5 · local | [Empty EN/TR charts](../../tests/ui.ts) omit the slider and average. In the [offline preview](../../tools/check-customer-preview.mjs) all 66 requests stayed on September 6 in Santiago despite the skipped midnight. Hourly counts matched daily totals. | PASS |
| Operations · cf415e5 · local | [Regression checks](../../tests/observation-runtime.ts) reject a repeated conflicting key after its neighbor closes and invalidate a successor first created at close after overflow. | PASS |
| Accounts · cf415e5 · local | [Account tests](../../tools/accounts.mjs) covered a failed initiating-tab view after sign-in and repeated the existing signed-out login probe during an approval outage. Exact cookie attributes, active owner transfers and the inactive-staff guard passed. | PASS |

The [HodeMail qualification](verification.md#hodeconnect-acceptance) and [Helsinki procedure](../runbooks/helsinki-preview.md#publish-to-helsinki-test) changed only in documentation. No message, publication or environment change was attempted. The existing implementation and verification workflows still apply.

**Review exercise.** Use [the local runbook](../runbooks/development-environment.md#reproduce-locally). Compare a newly bound approval with a consumed receipt, recover a customer while a second login is pending and repeat an allowed exercise after removing its assignment. Confirm that no stale proof or historical exercise grants access. Do not copy application data into the report.
