# P02 isolated evidence

**2026-12-21 · Codex · development · Darwin arm64 · disposable PostgreSQL and offline Chromium.** [Isolation scope](entry-review.md#isolated-development) and [tasks](p02-accounts.md). English and Turkish, synthetic identities and local message capture only.

## Inputs

| Check | Observed | Verdict |
| --- | --- | --- |
| P01-03/04/05/06 at 36261b3 · pnpm run ci | Repeated [reviewed inputs](p01-evidence.md#isolated-foundation-follow-up) before P02. 61 examples, configuration isolation, builds, offline reversal, scoped grants, concurrent corrections, cold restore and private readiness passed. Consume only these local behaviors. | PASS |
| Real integration | P00-07 and full direct inputs pending. Owners must repeat with qualified providers, mail, CLI, staff authentication and integrated services before acceptance. | NOT RUN |
| Better Auth 1.7.31 · throwaway Bun candidate on 36261b3 | Initial adapter read needed optional credential columns. | FAIL |
| Candidate retest · private PostgreSQL 16.16 | Applied 001–004, allowed only null credential fields, exercised email sign-in, unique issuer link, separate signed Admin cookie context, invalid origin 403 and sign-out invalidation. Use the committed suite for continuing qualification. | PASS |

## Account and onboarding

| Check | Observed | Verdict |
| --- | --- | --- |
| P02-01 local candidate · pnpm test:accounts | Applied 004 after interrupted expansion. Concurrent sign-in gave one success, one refusal. Verified issuer binding, recovery, expiry, revocation and three unique tenants and payers after restore with no posting. | PASS |
| P02-02 local candidate · pnpm build and pnpm test:accounts | Initial keyboard navigation lost focus to a late animation frame. Moved focus at layout commit. Both offline journeys passed at 1180 and 320 CSS pixels with restored service data, keyboard and touch. Only an independent completion changed the default on reload. | PASS |

### Account review round one

Three independent reviewers inspected 36261b3..adf7f40. Recovery discarded the original issuer binding. Preserve inactive ownership and test rejection under a different address. Invalidate sessions on deactivation and run [proof invalidation](../../packages/database/restore-access.sql) before post-restore reads. Test a pending code, an inactive member and explicit re-link. Compare the original worker and ledger digest across interrupted and completed expansion. Run the validated Bun API against the restored writer.

The browser reviewers identified stale language on conflict, retained navigation, a sign-out with a lost response, editable pending mail input, low active-hover contrast and an ambiguous first request. Reconcile after interrupted actions, clear other tabs during sign-out, exercise sign-out failures on both sides of the commit and test the stale currency edit in a second tab. Sanitize proof input failures.

### Account review round two

Two new reviewers inspected 36261b3..a9ecb13. Full local CI and the static preview passed on a9ecb13. The review found that clearing mail cooldowns weakened the restore, and a count comparison could miss swapped owners. Preserve send timestamps, invalidate verification rows and compare a private SHA-256 digest of identity, scope, tenant, account, payer and plan across restore and both returning clients. Append binding and recovery history in the same transaction. Keep private details out of error output.

Test both languages at both widths. Recheck a resumed or expired session, focus the default home and test an interrupted email response followed by a rejected and then correct code. These are private input checks for P02-03 through P02-05. Repeat on changing the API, browser or migration.

## Device and staff inputs

| Check | Observed | Verdict |
| --- | --- | --- |
| P02-01 and P02-02 · fbdb623 · pnpm run ci and pnpm run check:preview | Two reviews and corrections, issuer ownership, immutable journal, cold recovery, restored Bun reader, EN/TR at 320 and 1180 and unchanged preview isolation. P02-03/04/05 consume only these local inputs. | PASS |
| P02-03 private grant · pnpm build and pnpm test:accounts | A headless fixture used a controlled clock through pending, slowdown and timeout. Rejected a different account, cancellation, denial, expiry and replay. One concurrent poll got the credential. The browser tested a separate verification page. Readiness fixtures separated working login and failed approval. | PASS |
| P02-04 shared scope · same rehearsal | Six independent sessions, one synthetic admission, replacement credentials, last activity, private notifications with replay, single and all revocation, corroboration followed by warning and verification. | PASS |
| P02-05 synthetic grants · same rehearsal | Scoped payment read and support with independent denial of refund and subscription edit. Removed the role in a second browser, refused the stale action and re-read current permissions. Confirmed catalog review without publication. | PASS |

### Device and staff review round one

Three independent reviewers inspected fbdb623..672bdb5. Corrections in f1b1f46 keep cancellation available before the first poll, block approval while verification is required and match notices to identical device labels by reference. Retire expired sessions in the registry. Verify the 20-entry page boundary, last activity, recovery and restore with a live session and an outstanding approval. Exercise a failed approval component independently of login.

The owner now reviews saved permissions before assignment. Require save or discard after editing. Test conflicts, independent actions, concurrent revocation, denied receipt replay, inactive assignee removal and invalidation of staff sessions. Keep tenant scope out of refused audit entries.

### Device and staff review round two

Three new reviewers inspected fbdb623..f1b1f46. Corrections in 5542329 preserve the first terminal decision and replay an identical admission only for the same authorized device. A held notice cannot let its disconnection overtake it. Suppress outstanding notifications on deactivation. Test live directory changes, the immutable history and resource bindings across restore. Refuse staff role mutations with the correct staff actor and a fresh operation.

Require a new confirmation after a revision change. Clear a cancelled review even if the response is lost. Keep a role draft hidden during a tab recheck and restore it only for the same authority. Describe the device, account, deadline and effect to keyboard users. A clock jump initially exceeded the browser request timeout as well as the approval deadline. Rehearse only the final seconds during a delayed read and test idle expiry separately.

## Handoff

**2026-12-21 · Portal engineering · 36261b3..5542329 · Darwin arm64 · Node 22.23.1, pnpm 10.34.10, Bun 1.5.0, PostgreSQL 16.16 and Playwright Chromium.** Follow the [local runbook](../runbooks/development-environment.md#reproduce-locally). Repeat after any change to the build, migration, trust boundary or consumer. The [register](tracking.md#p02) retains the full prerequisites.

| Check and environment | Result and remaining owner | Verdict |
| --- | --- | --- |
| Local CI and preview · f1b1f46 and 5542329 | `pnpm run ci` and `pnpm run check:preview` passed. Five builds, 61 examples, P01 storage and private rehearsal, migrations 004–006, encrypted restore, built API and static previews. | PASS |
| P02-01 and P02-02 · 5542329 · isolated | [Service](../../tests/accounts.ts) and [UI](../../tools/accounts.mjs) cover all three synthetic entries, one Free owner, preferences, stale edits, recovery, session loss and confirmed home transition. Customer journeys in EN/TR at 320 and 1180 CSS pixels. | PASS |
| P02-03 and P02-04 · 5542329 · isolated | [Host and device checks](../../tests/devices.ts) and offline browser journeys cover six sessions, one unit, a 21-device page test, retries, retirement, ordered captured notices and warning before recovery. A reachable login and a simulated approval outage yielded separate readiness results. | PASS |
| P02-05 · 5542329 · isolated | [Staff tests](../../tests/staff.ts) and two browser contexts cover owner role edits, denied assignment, resource isolation, in-session withdrawal and policy history. English owner at both widths and Turkish staff at 320. | PASS |
| UptimeFinch · 5542329 · offline | `pnpm run test:status` passed for the four [pinned readers](../reference/uptimefinch.md#isolated-comparison-with-the-relavium-reader), including the 24-hour cutoff on 9a32958c. No live observations. | PASS |
| Linux runner | Portal must repeat CI on the target runner. No workflow dispatch. | NOT RUN |
| Connected staging | Portal and the infrastructure owner must qualify the deployment after authorization. | NOT RUN |
| Real identity and delivery | Portal must complete P01 inputs and [P00-07](entry-review.md#real-integration), qualify actual GitHub, Google, mailbox delivery, session custody, passkey enrollment, verification and recovery. | BLOCKED |
| Integrated CLI and usage | Relavium owns R5-04/05 and protected host sessions. Check the shipped guide, BYOK continuity, owner recovery and revocation with the real client. Portal must replace the synthetic unit and explicit completion input with P04/P05 evidence before claiming metering or first-request behavior in service. | NOT RUN |

**Documentation check.** Verified 578 local links and anchors across the 15 changed Markdown files, including the local product record and sibling checkouts. The five P02 dependency lists match the register. The 116-row graph remains acyclic with and without conditional integration edges. P10-04, P10-05 and P10-06 retain 93, 94 and 95 ancestors. The product index covers questions 1–136. These are documentation checks only.

**Workflow check.** Review previously missed an unconsumed approval and a draft differing from the persisted grant. Added those cases to [access review](../../.agents/skills/portal-review-access/SKILL.md) and linked the runnable suite. The [primary](../../.agents/skills/implement-task/SKILL.md) and [compatibility](../../.agents/skills/portal-implement-task/SKILL.md) entries still share one procedure. P00-08 permits the local capture exercise with these inputs. Switching to an actual identity sandbox requires P00-07.

**Review request.** Inspect the [API](../../apps/api/src/access), [migrations](../../packages/database/migrations) and [browser scenarios](../../tools/accounts.mjs). Replay an approved but unconsumed grant through cancellation, recover an owner with a live session, then remove a staff assignment while that staff member has the case open. Confirm no new session, duplicated allowance or unauthorized action. Keep customer data and codes out of review evidence.

## PR 2 validation

**2026-12-21 · Codex · development.** Follow [PR 2](https://github.com/HodeTech/relavium-portal/pull/2) for the exact head and hosted checks. The handoff table above records the pre-PR baseline.

| Check | Observation | Verdict |
| --- | --- | --- |
| [Ubuntu validation](https://github.com/HodeTech/relavium-portal/actions/runs/50877429950) · 9a7e96a | The browser timed out on a touch action during a deliberately delayed device decision. | FAIL |
| [SonarCloud](https://github.com/HodeTech/relavium-portal/runs/157040385777) · 9a7e96a | New-code reliability missed the required A. Reviewed the pending-delivery promise and the scope of restored session removal. | FAIL |
| Follow-up · Darwin arm64 · `pnpm build` and `pnpm test:accounts` | Apply the restore fence twice. One active device retires with one notice and owner history survives. Check keyboard focus and approval during the delayed view, retain ordinary touch approval, and use a promise for every send delay. | PASS |
| [Ubuntu validation](https://github.com/HodeTech/relavium-portal/actions/runs/50878094807) · 0ae36bd | Chrome advanced beyond delayed approval. The 90-second child limit stopped the sequential browser suite. Allow four minutes for this suite only, retain the per-action deadlines and report each completed journey. | FAIL |
| [SonarCloud](https://github.com/HodeTech/relavium-portal/runs/157042709318) · 0ae36bd | Quality gate passed. The check still reported 63 new issues and 0% coverage on new code. | PASS |
