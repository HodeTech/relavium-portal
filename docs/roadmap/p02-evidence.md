# P02 isolated evidence

Start with the [merge verification](#pr-2-merge-verification) and [remaining evidence by task](tracking.md#p02). Earlier results below apply to their named revisions.

## PR 2 merge verification

**2026-12-22 · Codex · P02-01 through P02-05 · [isolated individual pilot](entry-review.md#isolated-development).** [PR 2](https://github.com/HodeTech/relavium-portal/pull/2) merged at 00:31:11 UTC from `development` head `21d82850feb587e3045a698bc4ba0dbaa4c81cce` into [Master `cfd2c51`](https://github.com/HodeTech/relavium-portal/commit/cfd2c51c2ee145a8679b1dbe1e42485df4bd384f). Both revisions have Git tree `b751a645233140205309932c122bd7c37a5c02be`. The merge includes the [account reviews](#account-review-round-one), [device and staff reviews](#device-and-staff-review-round-one), [customer design](#personal-context-and-organization-design-review), [mail preparation](#hodemail-preparation) and [PR corrections](p02-review.md).

| Check and environment | Observation | Verdict |
| --- | --- | --- |
| [PR validation](https://github.com/HodeTech/relavium-portal/actions/runs/50933397612) · Ubuntu x64 | Validation and packaging passed. Closing the second tab before advancing the device clock kept the browser suite within the original 240-second limit. All four EN/TR journeys completed. | PASS |
| [PR SonarCloud](https://github.com/HodeTech/relavium-portal/runs/157231813305) · `21d8285` | Quality gate passed after the [empty chart correction](p02-review.md#review-of-bf0e0a1). | PASS |
| [Master push](https://github.com/HodeTech/relavium-portal/actions/runs/50935781736) · Ubuntu x64 | The five applications, cold restore, built API, staff access, device and customer journeys at 320 and 1180 CSS pixels and static packaging passed. The Python suite reported 55 tests with one skip. Upload and deployment were skipped. | PASS |
| [Master SonarCloud](https://github.com/HodeTech/relavium-portal/runs/157240028206) · `cfd2c51` | Quality gate passed. The summary still reports 129 new issues and 0.0% new-code coverage. PASS applies only to the configured gate. | PASS |
| Clean merge · Darwin arm64 · Node 22.23.1, pnpm 10.34.10 | [Local CI](../runbooks/development-environment.md#reproduce-locally) and `pnpm check:preview` passed with a disposable database, synthetic identities, captured messages and offline Chromium. Both [pilot JSON files](p01-evidence.md#verified-implementation-and-digests) match the PR 1 digests. | PASS |
| Static package · Darwin arm64 and Ubuntu x64 | All six file names and SHA-256 values below match the Master runner log. The archive digest is from the local [packager](../../infra/hetzner/test-deploy/package_preview.py). | PASS |
| Documentation follow-up · local checkouts | Verified relative links and rendered the changed tables. All 34 cross-repository dependencies match the handoffs. The 116-task graph remains acyclic with and without conditional inputs. The decision index covers 136 questions and the 48 scenario numbers match the product record. | PASS |
| Helsinki publication · `cfd2c51` | Readiness was `probe` and there was no manual run for this revision at review time. No host readback or publication. Recheck the [current release and owner approval](../runbooks/helsinki-preview.md#publish-to-helsinki-test) before any change. | NOT RUN |
| Integrated phase exit | [P01 inputs](p01-evidence.md#remaining-p01-acceptance) and [P00-07](entry-review.md#real-integration) remain open. Portal, Relavium and HodeMail must provide the [remaining evidence](tracking.md#p02) before full acceptance. | BLOCKED |

### PR 2 preview digests

The [private account and staff entries](../decisions/0012-isolated-accounts.md#amendment-for-the-pr-2-review) run in the test harness. The package contains only the two synthetic static previews. These values identify the candidate built from `cfd2c51` and cannot establish what Helsinki serves.

```text
56abe42f6c786cc596ebf5859a878284e2c8773575df2de9dd37cc4b0404b001 admin/assets/index-Cfxz9rQy.css
5b94b7354942936e0fb3966de86ad0ad4c77047f866004666daa0a8dc87936c9 admin/assets/index-D6r1iTZC.js
5118147e8210ee9cf15080975b168001713e32855737ebd7d63ea0cfb7cabd09 admin/index.html
2ccdcafc064e7ca2b0f22b6ce5db3485fa0e0cfa3481763cf6a597864bbb87ec portal/assets/index-BXKF4LgV.js
56abe42f6c786cc596ebf5859a878284e2c8773575df2de9dd37cc4b0404b001 portal/assets/index-Cfxz9rQy.css
28d9e272c8e28b4411246c842cdc15e2859c2b7895a23ef748c4f719f84b00ca portal/index.html
d69e531381fa95256687db26217b484d494c8573837b25a4a275b8fb73e770eb test.tar
```

## Inputs

**2026-12-21 · Codex · development · Darwin arm64 · disposable PostgreSQL and offline Chromium.** [Isolation scope](entry-review.md#isolated-development) and [tasks](p02-accounts.md). English and Turkish, synthetic identities and local message capture only.

| Check | Observed | Verdict |
| --- | --- | --- |
| P01-03/04/06 local inputs at 36261b3 · pnpm run ci | Repeated [reviewed inputs](p01-evidence.md#isolated-foundation-follow-up) before P02. 61 examples, configuration isolation, builds, offline reversal, scoped grants, concurrent corrections, cold restore and private readiness passed. Consume only these local behaviors. | PASS |
| Real integration | P00-07 and full direct inputs pending. Owners must repeat with qualified providers, mail, CLI, staff authentication and integrated services before acceptance. | NOT RUN |
| Better Auth 1.7.31 · throwaway Bun candidate on 36261b3 | Initial adapter read needed optional credential columns. | FAIL |
| Reproduction of original candidate retest · private PostgreSQL 16.16 · unpinned scratch build | Applied 001–004, allowed only null credential fields, exercised email sign-in, unique issuer link, separate signed Admin cookie context, invalid origin 403 and sign-out invalidation. The scratch command and artifact were not retained. Use the [committed account suite](../../tests/accounts.ts) and the pinned PR checks below for repeatable evidence. | NOT RUN |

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
| P02-01 · fbdb623 · pnpm run ci | After two reviews, issuer ownership, immutable journal, cold recovery and restored Bun reader passed. | PASS |
| P02-02 · fbdb623 · pnpm run ci and pnpm run check:preview | EN/TR at 320 and 1180 and unchanged preview isolation. Later tasks consume only these local inputs. | PASS |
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

Historical implementation baseline through 5542329. [PR 2](#pr-2-validation) also includes the preceding foundation changes and subsequent validation fixes.

**2026-12-21 · Portal engineering · 36261b3..5542329 · Darwin arm64 · Node 22.23.1, pnpm 10.34.10, Bun 1.5.0, PostgreSQL 16.16 and Playwright Chromium.** Follow the [local runbook](../runbooks/development-environment.md#reproduce-locally). Repeat after any change to the build, migration, trust boundary or consumer. The [register](tracking.md#p02) retains the full prerequisites.

| Check and environment | Result and remaining owner | Verdict |
| --- | --- | --- |
| Local CI and preview · f1b1f46 | `pnpm run ci` and `pnpm run check:preview` passed before the second round of corrections. | PASS |
| Local CI and preview · 5542329 | `pnpm run ci` and `pnpm run check:preview` passed. Five builds, 61 examples, P01 storage and private rehearsal, migrations 004–006, encrypted restore, built API and static previews. | PASS |
| P02-01 · 5542329 · isolated | [Account checks](../../tests/accounts.ts) cover three synthetic entries, one Free owner, preferences, stale edits, recovery and session loss. | PASS |
| P02-02 · 5542329 · isolated | [Browser checks](../../tools/accounts.mjs) exercise the home transition after an explicit completion fixture in EN/TR at 320 and 1180 CSS pixels. A live Managed call remains untested. | PASS |
| P02-03 · 5542329 · isolated | [Host checks](../../tests/devices.ts) cover retries and decisions. The readiness comparison used two in-memory checks of visible controls only. | PASS |
| P02-04 · 5542329 · isolated | Six sessions, one synthetic unit, a 21-device page test, retirement, ordered captured notices and warning before recovery. | PASS |
| P02-05 · 5542329 · isolated | [Staff tests](../../tests/staff.ts) and two browser contexts cover owner role edits, denied assignment, resource isolation, in-session withdrawal and policy history. English owner at both widths and Turkish staff at 320. | PASS |
| UptimeFinch · 5542329 · offline | `pnpm run test:status` passed for the four [pinned readers](../reference/uptimefinch.md#isolated-comparison-with-the-relavium-reader), including the 24-hour cutoff on 9a32958c. No live observations. | PASS |
| Linux runner · 5542329 | No result recorded for this intermediate revision. See the later hosted checks below. | NOT RUN |
| Connected staging | Portal and the infrastructure owner must qualify the deployment after authorization. | NOT RUN |
| Real identity and delivery | Portal must complete P01 inputs and [P00-07](entry-review.md#real-integration), qualify actual GitHub, Google, mailbox delivery, session custody, passkey enrollment, verification and recovery. | BLOCKED |
| Integrated CLI and usage | Relavium owns R5-04/05 and protected host sessions. Check the shipped guide, BYOK continuity, owner recovery and revocation with the real client. Portal must replace the synthetic unit and explicit completion input with P04/P05 evidence before claiming metering or first-request behavior in service. | NOT RUN |

**Documentation check.** The earlier link count lacked a reproducible input set. See the revision-specific recount below. The five P02 dependency lists match the register. The 116-row graph remains acyclic with and without conditional integration edges. P10-04, P10-05 and P10-06 retain 93, 94 and 95 ancestors. The product index covers questions 1–136. These are documentation checks only.

**Workflow check.** Review previously missed an unconsumed approval and a draft differing from the persisted grant. Added those cases to [access review](../../.agents/skills/portal-review-access/SKILL.md) and linked the runnable suite. The [primary](../../.agents/skills/implement-task/SKILL.md) and [compatibility](../../.agents/skills/portal-implement-task/SKILL.md) entries still share one procedure. P00-08 permits the local capture exercise with these inputs. Switching to an actual identity sandbox requires P00-07.

**Review request.** Inspect the [API](../../apps/api/src/access), [migrations](../../packages/database/migrations) and [browser scenarios](../../tools/accounts.mjs). Replay an approved but unconsumed grant through cancellation, recover an owner with a live session, then remove a staff assignment while that staff member has the case open. Confirm no new session, duplicated allowance or unauthorized action. Keep customer data and codes out of review evidence.

## PR 2 validation

**2026-12-21 · Codex · development.** Follow [PR 2](https://github.com/HodeTech/relavium-portal/pull/2) for the exact head and hosted checks. The handoff table above records an intermediate revision. The earlier review covered `116c7c0...571fd16`.

| Check | Observation | Verdict |
| --- | --- | --- |
| [Ubuntu validation](https://github.com/HodeTech/relavium-portal/actions/runs/50877429950) · 9a7e96a | The browser timed out on a touch action during a deliberately delayed device decision. | FAIL |
| [SonarCloud](https://github.com/HodeTech/relavium-portal/runs/157040385777) · 9a7e96a | New-code reliability missed the required A. Reviewed the pending-delivery promise and the scope of restored session removal. | FAIL |
| Follow-up · 0ae36bd · Darwin arm64 · `pnpm build` and `pnpm test:accounts` | Apply the restore fence twice. One active device retires with one notice and owner history survives. Check keyboard focus and approval during the delayed view, retain ordinary touch approval, and use a promise for every send delay. | PASS |
| [Ubuntu validation](https://github.com/HodeTech/relavium-portal/actions/runs/50878094807) · 0ae36bd | Chrome advanced beyond delayed approval. The 90-second child limit stopped the sequential browser suite. Allow four minutes for this suite only, retain the per-action deadlines and report each completed journey. | FAIL |
| [SonarCloud](https://github.com/HodeTech/relavium-portal/runs/157042709318) · 0ae36bd | Quality gate passed. The check still reported 63 new issues and 0% coverage on new code. | PASS |

### Reviewed head at 571fd16

**Intermediate head rechecked 2026-12-22.** [Base to head](https://github.com/HodeTech/relavium-portal/compare/116c7c0...571fd16). The hosted results belong only to this head. The local runs used a separate checkout with the locked dependencies installed offline.

| Check | Observation | Verdict |
| --- | --- | --- |
| [Ubuntu validation](https://github.com/HodeTech/relavium-portal/actions/runs/50878842803) · 571fd16 | Validate and package passed, including the sequential browser suite. The optional Helsinki job was skipped. | PASS |
| [SonarCloud](https://github.com/HodeTech/relavium-portal/runs/157045194193) · 571fd16 | The quality gate passed. The summary reports 63 new issues, zero accepted issues and 0.0% coverage on new code. It does not demonstrate resolution of those issues. | PASS |
| Local CI · 571fd16 · Darwin arm64 | `pnpm run ci` completed including PostgreSQL recovery and EN/TR Chromium journeys. | PASS |
| Static previews · 571fd16 · Darwin arm64 | `pnpm check:preview` verified the offline pair. No host operations. | PASS |
| UptimeFinch · 571fd16 · Darwin arm64 | `pnpm test:status` with the local UptimeFinch checkout passed all four pinned consumers through 9a32958c. | PASS |
| Documentation and whitespace · 571fd16 | `git diff --check 116c7c0...571fd16` passed. In 23 Markdown files listed by the same diff, counted 951 inline destinations, including 889 local links. Resolved relative targets and Markdown anchors against the head, local product record and available siblings. Zero unresolved. External URLs excluded from validation. | PASS |

See the [review and follow-up checks](p02-review.md) for the later local work.

## Local customer workspace follow-up

**2026-12-21 · Codex self-review · Darwin arm64 · local edits on 571fd16 · Portal input fingerprint d199aacf731b.** [Interface guidance](../standards/frontend-and-localization.md#customer-workspace) and [offline review procedure](../runbooks/development-environment.md#customer-design-preview). The local changes are outside the hosted PR checks above.

| Check | Observation | Verdict |
| --- | --- | --- |
| First clipboard rehearsal · English · 320 CSS pixels | Dismissing the first command's manual-copy hint moved the second button by 40 pixels between pointer down and click. The second tap missed. | FAIL |
| Revised [browser suite](../../tools/accounts.mjs) · `pnpm run ci` | Reserved space for feedback. Both clipboard outcomes, mobile menu dismissal and focus return, keyboard, touch, theme changes, unavailable usage, confirmed first success, account recovery, device approval and revocation passed in both languages at 320 and 1180 CSS pixels. The static readers and staff checks also passed. | PASS |
| Local design file · offline Chromium | Checked nine views in each language at 12 widths from 320 to 1600 pixels with root text at 16, 24 and 32 pixels. No horizontal page overflow. Matched 7, 14 and 30 day totals to the accessible table, checked keyboard selection, local sample device removal and reset, and observed no external requests. | PASS |
| Other browsers, physical touch devices and manual screen reader review | Browser automation covers Chromium emulation and accessible roles only. | NOT RUN |
| Live accounts, usage, billing, support and publication | The offline example supplies its own usage data. No real connection or hosted rollout was attempted. Follow the existing integration and P08 prerequisites. | NOT RUN |

**Review request.** Compare [the account entry](../../apps/portal/src/main.tsx) with [the design fixture](../../apps/portal/review/customer.tsx). Check that only the latter supplies chart values. Revisit the guide from the dashboard and repeat the interrupted copy sequence on a narrow screen. The implementation workflow still applies. The development runbook now documents the additional review command.

## Customer design refinement

**2026-12-21 · Codex self-review · local development edits on 571fd16 · Darwin arm64 · final Portal input fingerprint 43aa6bb9d633.** [Comparison and rationale](../standards/customer-portal-design.md) and [reproduction](../runbooks/development-environment.md#customer-design-preview).

| Check | Observation | Verdict |
| --- | --- | --- |
| Initial full site font inputs · 52ecb16e6bb6 | Vite reported a 512.67 kB script above its 500 kB warning threshold. The four font files contained 116,860 bytes. | FAIL |
| Revised [font inputs](../../apps/portal/brand/README.md) · local build | The four files total 59,348 bytes. The script is 435.97 kB, 171.43 kB gzip. CSS is 20.43 kB, 5.27 kB gzip. No threshold change. Earlier system-font design measured 108.38 kB gzip for JS. | PASS |
| `pnpm run ci` · local application | Lint, strict types, isolation guards, stack, build, static previews, storage and account suites passed. The account browser checked the customer mark and all four loaded faces, then exercised both languages at 320 and 1180 CSS pixels. | PASS |
| Initial preview checker | The test abbreviated the Turkish disconnect confirmation and timed out. Corrected the expected accessible name to match the existing device action. | FAIL |
| `node tools/customer-preview.mjs --check` · revised [checker](../../tools/check-customer-preview.mjs) | Verified offline requests, matched bar and table counts and totals for three date ranges, keyboard endpoints and touch selection, equal bar tracks, cancellation, device reset and disabled credential inputs in EN/TR. | PASS |
| Final offline file · layout sweep | Nine views including sign-in in EN/TR at 320, 360, 390, 520, 680, 705, 820, 896, 975, 976, 1024, 1180, 1366 and 1600 CSS pixels with 16, 24 and 32 pixel root text. No horizontal overflow in the page or checked content groups. Inspected the light and dark themes and mobile menu. | PASS |
| Independent usability research, manual assistive technology, physical devices, other browser engines, hosted CI and live integration | The current design study and service simulations do not establish these outcomes. | NOT RUN |

**Workflow review.** Added the optional local check to the development runbook. The implementation workflow and release authority are unchanged. For review, switch the chart period and confirm that the historical total changes independently of the current limit bars. The account service still has no production metering feed.

## Customer usage exploration

**2026-12-21 · Darwin arm64 · Codex self-review · local edits on 571fd16 · Portal input fingerprint 0ebfa62de54b.** [Design analysis](../standards/customer-portal-design.md#usage-review-after-owner-feedback) · [Run locally](../runbooks/development-environment.md#customer-design-preview). Isolated customer presentation only. P08 and real integrations retain their prerequisites.

| Check | Observation | Verdict |
| --- | --- | --- |
| Initial visual review · local Chromium | Axis numbers wrapped to a single digit per line and filter styles obscured the date dialog's primary action in dark mode. | FAIL |
| Revised visual review · local Chromium | Kept numeric labels on one line and scoped the filter styles to the toolbar. Checked the custom interval dialog at 320 pixels in dark mode. Replaced the single-model 100% readout with daily average, active days and peak day. | PASS |
| Local `pnpm run ci` | Checked 115 files, strict types, isolated stack, builds, static readers, storage, staff and customer journeys. EN/TR account journeys passed at 320 and 1180 pixels. Customer JS 435.70 kB, 171.43 kB gzip. CSS 21.37 kB, 5.40 kB gzip. Checked that the output excludes example models and the sample export filename. | PASS |
| [Offline standalone checker](../../tools/check-customer-preview.mjs) | 482, 801 and 1,504 requests over 7, 14 and 30 days. Bar segments, day totals and model counts agreed. Verified custom dates, invalid interval, model drill-down, daily history, focus return, token availability, filtered CSV, zero matches and recovery. Both languages, both widths, no external requests. | PASS |
| Final offline layout sweep · local Chromium | Fourteen states including custom dates, single model, daily table, funding, request details and account screens. EN/TR at the 14 widths and three text sizes from the [previous sweep](#customer-design-refinement). No horizontal overflow in 1,176 checks of the page and selected content groups. | PASS |
| Owner's two open browser tabs | Desktop application discovery and browser transport were unavailable. Used first-party documentation and the published OpenAI date-picker image. | BLOCKED |
| Physical touch devices, manual screen-reader review, other engines, live usage, publication, and hosted CI | Local checks only. The synthetic Free records cannot qualify accounting, billing, model availability or actual export authority. | NOT RUN |

**Workflow review.** The same local commands apply. Extended the optional preview checker and updated its runbook. For owner review, filter to one model, open one day and a request, then return and compare the daily totals. The current plan meters must stay unchanged.

## Customer report and reference follow-up

**2026-12-22 · Darwin arm64 · Codex self-review · local development edits on 571fd16 · Portal input fingerprint edba5b7b3636.** [Observed layouts and rationale](../standards/customer-portal-design.md#observations-in-brave) · [Local procedure](../runbooks/development-environment.md#customer-design-preview). This check covers an isolated design fixture. P02 acceptance, P08 and release authority are unchanged.

| Check | Observation | Verdict |
| --- | --- | --- |
| Owner-authorized visual review in Brave | Inspected the two requested portals with AppleScript and local screen captures after the earlier connection failure. Reviewed Home and Usage in OpenCode and Home, Analytics Overview and Usage in OpenAI Platform. Removed the temporary reference captures. No account values or screenshots from these services are included in the study or example. | PASS |
| Local `pnpm run ci` | Lint, types, isolation, stack, builds, static readers, storage and account suites passed. EN/TR account journeys passed at 320 and 1180 pixels. Customer JS 435.87 kB, 171.52 kB gzip. CSS 21.37 kB, 5.40 kB gzip. Verified the Portal manifest and absence of the sample model names and export prefix in its assets. | PASS |
| `node tools/customer-preview.mjs --check` | Compared daily bar segments and line points with the table for 7, 14 and 30 days in both languages. Checked selected-model durations, unchanged plan resets, a filtered daily CSV, hourly sums, zero matches and keyboard navigation. At 13:35 Istanbul time the example showed 14 hours including the partial hour. The main offline journey made no external requests. | PASS |
| New York clock · local Chromium | On 8 March and 1 November 2026 the chart showed 23 and 25 distinct hourly labels respectively. Repeated local hours had distinct offsets. At midnight the new day began with a single interval. | PASS |
| Final layout sweep · offline Chromium | Fifteen states in both languages, including the line view and single model view. Repeated the [14 widths and three text sizes](#customer-design-refinement). No horizontal overflow in 1,260 checks of the page and selected groups. Visually inspected light and dark screens, phone layout, model details and hourly reporting. | PASS |
| Physical devices, manual screen reader, other browser engines, live metering, hosted CI and publication | Outside this isolated review. No customer service gained a usage feed. | NOT RUN |

**Workflow review.** The existing implementation and review skills still apply. Added deterministic time-zone and chart comparisons to the [preview checker](../../tools/check-customer-preview.mjs) and documented their scope. For owner review, select yesterday as both endpoints, change the chart type and choose one model. The period, request sum across hours and daily table should agree. Account limits should remain fixed.

## Personal context and organization design review

**2026-12-22 · Darwin arm64 · Codex self-review · local development edits on 571fd16 · Portal input fingerprint b758fe3f71e5.** [Personal design](../standards/customer-portal-design.md) · [Workspace proposal](../standards/customer-workspaces.md) · [Preview procedure](../runbooks/development-environment.md#customer-design-preview).

| Check | Observation | Verdict |
| --- | --- | --- |
| Personal navigation · local `pnpm run ci` | Checked lint, types, isolation, build and all local suites including the [account journey](../../tools/accounts.mjs). Verified the authenticated email, personal plan label and unavailable usage at 320 and 1180 pixels in EN/TR. Portal JS 436.86 kB, 171.78 kB gzip. CSS 21.48 kB, 5.44 kB gzip. | PASS |
| Offline file · `node tools/customer-preview.mjs --check` | The [checker](../../tools/check-customer-preview.mjs) exercised plan links to invoices and CLI devices. Yesterday showed 66 requests across 24 hours. Opening the peak day showed 88 across the partial day, 38 for the selected model. Returning restored focus, period and chart type across EN/TR and both widths. | PASS |
| Local Chromium · personal layout | Repeated the [14 widths and three text sizes](#customer-design-refinement) in both languages for 17 states including yesterday and filtered peak inspection. No horizontal overflow in the page and checked groups across 1,428 combinations. | PASS |
| Separate owner-facing navigation study · local Chromium | Compared 11 synthetic scenarios and 27 menu destinations, including a seat holder with management access, an administrator without a seat, a removed member, a funding delegate and a technical contact. Verified menu labels, keyboard selection, replacement of the visible example and 270 layout combinations. These static examples contain all scenarios and provide no isolation or service enforcement. | PASS |
| Organization authorization, connected services, independent usability testing, assistive technology, physical devices and other browser engines | The organization screens are design proposals. P11 and P12 retain the prerequisite and acceptance checks in the [register](tracking.md#p11). | NOT RUN |

**Workflow review.** Extended the existing local checks and updated the preview procedure. The skills and release boundaries still apply. For review follow the same individual across two organization examples. Compare a management-only user with a user who also holds a paid seat. Check that a removed member has no automatic switch to personal spending.

## HodeMail preparation

**Historical evidence.** Use the [HodeConnect REST v2 form](hodeconnect-delivery.md) for current implementation and verification.

**2026-12-22 · Darwin arm64 · Codex self-review · development on 4d72c00 · Portal input fingerprint 6a86c98223cf.** [ADR-0013](../decisions/0013-hodemail.md) · [Consumer profile](../reference/hodeconnect.md) · [Handoffs](handoffs.md#hodeconnect-in-parallel). The [pinned producer](https://github.com/HodeTech/HodeMail/blob/4e8769e141cc0029605d08d69b1ac1204ecb4c3f/contracts/openapi.yaml) is a local API contract. No service connection was attempted.

| Check | Observation | Verdict |
| --- | --- | --- |
| Portal · `pnpm run ci` | Passed lint, types, isolated stack, builds, contract examples, storage and account journeys. [Sign-in and recovery](../../tests/accounts.ts) use separate local purposes. Unknown sender, subject, locale and template overrides were rejected. A rate-limited repeat produced no second capture. | PASS |
| Portal · [browser suite](../../tools/accounts.mjs) within local CI | English and Turkish at 320 and 1180 pixels. Confirmed sign-in and recovery field labels, local language mapping, five-minute sign-in intent and ordered connected and disconnected notices without a code. Existing device replay, revocation and restore checks passed. | PASS |
| HodeMail 4e8769e · offline `checks/contract.py` | Producer checks passed for OpenAPI 0.2.0, three examples, 31 invalid cases, five responses, both guides and 370 local links. No provider or mailbox involved. | PASS |
| Consumer comparison · offline schema validation | Applied the producer Submission schema in both locales to its own sign-in and renewal examples. Five-minute text-code inputs passed. Numeric codes, extra subject, provider, HTML, recovery and device keys were rejected. This checks field compatibility only. | PASS |
| Renewal v2 · [decision 123](../analysis/private/product-decisions.md#123-individual-renewal-reminders) | Adding the expected USD charge failed schema validation and the pinned renderer omits the amount. P07-03 needs a compatible new template and approved billing destination before integrated acceptance. | BLOCKED |
| Live email qualification | P00-07, approved processing and environment, critical login qualification and message-family evidence remain open. Recovery, device, documents, support and promotional delivery cannot be inferred from S01–S03. | NOT RUN |

To repeat the producer checks offline, use the pinned HodeMail checkout and its prepared environment. Run `.venv/bin/python -B checks/contract.py` there. For the consumer comparison, validate fresh copies of `contracts/examples/sign-in.json` and `renewal.json` against `components.schemas.Submission` with JSON Schema 2020-12 and format checks. Repeat for `en-US` and `tr-TR`. Change one field at a time from a passing example, including `template.variables.expectedUsd` as a decimal string for renewal. Recheck the renderer before revising the blocked verdict.

**Workflow review.** The existing isolation workflow remains applicable. Keep rendering in the test fixture and inspect [mail acceptance](verification.md#hodeconnect-acceptance) before relying on delivery. Review the same code challenge and device notice through a lost response and a restore when a real outbox is authorized. Current capture is in memory and cannot prove that handoff.
