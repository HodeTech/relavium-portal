# P03 · Private model publication evidence

**2026-12-22 · Codex · development · [ADR-0014](../decisions/0014-isolated-catalog.md) · [register](tracking.md#p03).** All identifiers, model examples, route rights and prices in these exercises are synthetic. No real installation, user traffic, endpoint, provider account or money. The [P00-05 inventory](p00-reconciliation.md) remains separate from shared acceptance.

Start with [PR 3 merge verification](#pr-3-merge-verification) and the [remaining evidence by task](tracking.md#p03). Earlier checks below apply to the named revisions.

## PR 3 merge verification

**2026-12-22 · Codex · P00-05 and P03-01 through P03-06 · [isolated individual pilot](entry-review.md#isolated-development).** [PR 3](https://github.com/HodeTech/relavium-portal/pull/3) merged at 09:57:34 UTC from `development` head `015a8cafeab043e141a4f9c06d6ba5713e8f48e9` into [Master `bc1d928`](https://github.com/HodeTech/relavium-portal/commit/bc1d9288a16ee849d06f4e9734dfc663f50fd5fe). Both revisions have Git tree `dba28b4c8cdf8879ab362a12b0b93eb618784720`. All eight review threads were resolved, including the [retained limits](https://github.com/HodeTech/relavium-portal/pull/3#discussion_r5015079323) and [clock difference](https://github.com/HodeTech/relavium-portal/pull/3#discussion_r5015083071) checks.

| Check and environment | Observation | Verdict |
| --- | --- | --- |
| [PR validation](https://github.com/HodeTech/relavium-portal/actions/runs/51023219332) · Ubuntu x64 | Validation and packaging passed. CodeRabbit completed successfully. The [PR quality gate](https://github.com/HodeTech/relavium-portal/runs/157528716827) passed with 16 issues reported. | PASS |
| [Master push](https://github.com/HodeTech/relavium-portal/actions/runs/51028060535) · Ubuntu x64 | The five applications, storage recovery, staff and customer journeys and static packaging passed. The receiver suite reported 55 tests with one skip. Upload and deployment were skipped. | PASS |
| [Master SonarCloud](https://github.com/HodeTech/relavium-portal/runs/157545391569) | The configured gate passed. The Master analysis reports 142 issues on its new-code baseline, 0 security hotspots and 0.0% new-code coverage. This analysis uses a different scope from the PR. | PASS |
| Clean merge · Darwin arm64 · Node 22.23.1, pnpm 10.34.10 | `pnpm run ci` and `pnpm check:preview` passed. The [reader matrix](#releases-and-readback) covers eight snapshots and six plans. The browser suite exercised English and Turkish at 320 and 1180 CSS pixels. | PASS |
| Static previews | All six file names and SHA-256 values match on Darwin and Ubuntu. The files and locally generated archive match the [PR 2 digests](p02-evidence.md#pr-2-preview-digests). The private model desk and customer inventory run only in the isolated harness. | PASS |
| Documentation · local checkouts | Checked relative links, anchors and rendered tables. All 34 cross-repository dependencies match the handoffs. The 116-task graph is acyclic with and without conditional inputs. The mapping covers 136 product decisions and all 48 walkthrough numbers. | PASS |
| Helsinki publication | No manual dispatch or host readback for this review. The package comparison establishes build equivalence only. | NOT RUN |
| Connected phase exit | The [four-reader release](p03-model-publication.md#phase-exit) still requires qualified routes, publisher and client evidence, real entitlements and gateway results under [P00-07](entry-review.md#real-integration). | BLOCKED |

The [P00-05 decision inventory](p00-reconciliation.md#review-record) is accepted. Relavium owns R5-00 amendments. Reuse the [rate examples](#intake-and-authority) for [P04-01](p04-usage-ledger.md#p04-01-version-the-price-basis) in isolation. Keep the price revision attached to each attempt when replaying old charges. Binding financial rules require P00-06.

## Input compatibility

Portal `125a40b` and corrections `343c2c9` · two independent rounds of decision and reader review. Review included conflicting rows, concatenated content and stale CLI reads. Use the committed suites below for repeatable evidence. P00-05 revisions cover legacy meter scales, request identity and interrupted settlement. Reuse [P01 storage](p01-evidence.md) and [P02 owner and staff inputs](p02-evidence.md) only in the same private harness. Repeat after any schema, authority or reader change.

| Owner | Reproduce on the recorded revision | Isolated result |
| --- | --- | --- |
| Catalog `0fb0dcc0d95ca1df7b7ce3d7bff2cd47087a97f7` | `node --experimental-strip-types --test scripts/official-fixture.test.ts` and TypeScript `--noEmit`. Regenerate all six [rows](../../../relavium-catalog/docs/reference/official-fixture.md). | PASS · C5 candidate examples only. The expanded run below passed 60, skipped Linux gzip on macOS. No live publisher qualification. |
| Relavium `7b92c4f5fcf360a48b5d545dc90eb7808317d97d` | [Private CLI reader](../../../Relavium/docs/reference/cli/official-fixture.md), public directory and managed account tests. | PASS · 36 tests. Unknown, stale and conflicting inputs refused, reserved namespace unchanged. No official runtime installation. |
| Portal `125a40b` | `pnpm test` runs [wire checks](../../tests/publication.ts) with [frozen bytes](../../tests/fixtures/catalog.ndjson). | PASS · build, tests, lint and type checks. Six approved rows, modified and unrelated content denied. |

Repeat whenever a publisher, schema, client or pin changes. The first independent contract review replayed all six vectors, found active counts 5, 6, 6, 6, 6 and 5, and prompted strict LF checkout tests and a separate same-revision conflict check. The committed fixture inputs qualify independently of the sibling roadmap. From Relavium `apps/cli` at `11bdf42d7` run `../../node_modules/.bin/vitest run src/managed/catalog.test.ts src/engine/signed-catalog/public-directory.test.ts src/managed/account.test.ts src/managed/catalog-offers.test.ts`. The earlier revision uses the first three suites. For the [stable 1/4 receipt](../../../relavium-catalog/releases/stable/README.md) use the reviewed 7ce5f5c client baseline and frozen v1 validator. In Catalog run the following. Add `export CATALOG_CHECK_GZIP_REFERENCE=1` before the test command only on the pinned Linux x64 Node 22.23.5 producer.

```sh
contract=$(mktemp -d)
cp test/fixtures/runtime-contract-v1/*.json "$contract/"
gzip -dc test/fixtures/runtime-contract-v1/catalog-contract-v1.mjs.gz > "$contract/catalog-contract-v1.mjs"
CATALOG_RUNTIME_CONTRACT_DIR="$contract" CATALOG_RUNTIME_CONTRACT_SHA256=770673fe3c26791a0ad2ba3c4f257b825b4c26b5840e4c217d7eff21bc98d79d node --experimental-strip-types --test scripts/*.test.ts site/*.test.js
```

Legacy compatibility · PASS. The Catalog comparison (`python3.11 -B scripts/compare_catalog.py curation`) completed. In the CLI public directory test harness, substitute the frozen Catalog `test/fixtures/catalog-comparison-v1/providers.json` for the response. This was a manual in-memory compatibility check. The unchanged reader claim covers only `apps/cli/src/engine/signed-catalog/public-directory.ts` in `git diff 7ce5f5c..11bdf42 -- apps/cli/src/engine/signed-catalog/public-directory.ts`. Other client files changed. The expanded Catalog run reproduced the stable receipts. These checks do not exercise a user installation.

Compare the three copies using SHA-256 `f4991883e4999e6cb693682d9168a999e7850eb1a9118a65ad8f950079852bee` over the whole file including final LF. Portal pins each row without LF independently. Only these exact inputs qualify for the private exercise. The production protocol, product ADR alignment, deployment rights and binding financial rules remain with [entry review](entry-review.md). External work is BLOCKED pending those gates.

## Intake and authority

For [P03-01 and P03-02](p03-model-publication.md) replay [the C5-06 examples](../../tests/catalog.ts) using `pnpm build` and `pnpm test:accounts`. The fixture uses the same Portal database and endpoint as the private staff console. The expanding migration waits at most two seconds for a conflicting lock. Test interrupted migration, repeated intake, a missing notification repaired at the next minute, stale approval, suspension, grant removal, competing approvals, exact-byte history, restart and the restore digest.

P04-01 input only · [synthetic rates](../../tests/fixtures/rates.ts) and [known totals](../../tests/publication.ts). Replay two revisions, cached tokens and a long context. Reject absent and ambiguous rates and self-declared prices. The fixture uses positive exact integers. The cost, reference, allowance and deduction are distinct quantities. No binding price, tax, window or funding decision follows from this result.

**Private results at eb3fb3f and a124390 · PASS.** The independent first review found cross-journal operation reuse, a mismatch between pending policy review and allowed decisions, missing memberless owner coverage, a poll delaying the next interval and ambiguous tariff identity. The revised tests exercise those cases, including competing operations, a stalled source, unchanged comparison time after a notification replay, the 128000 to 64000 restriction path and the Turkish desk at 320 pixels. The PostgreSQL seed, pre-restore digest, restored writer, keyboard approval, reload, both languages and both viewport sizes passed. Recheck any change to clocks, access, pins, rate identity or schema. Real delivery and staff identity remain BLOCKED on P00-07.

Second review tightened desk visibility to reviewers, made effective ceilings visible after a rejection, bounded both phases of periodic repair and included region in the price identity. The scheduler runs immediately and checks each second for a due minute. Shutdown removes the interval. The writer checks cancellation before committing. A cancellation after the final check can race commit, so reconcile the stored revision before retrying. The publisher must also hold review access to operate the desk. The technical feed cannot approve a commercial change.

## Releases and readback

Portal `7cc2f27` introduces the [private snapshots](../../tests/fixtures/releases.ts), [controlled requests](../../tests/catalog.ts) and [reader matrix](../../tests/releases.ts). The transport is local. Repeat the pinned input commands above with the following revisions and run the [local gates](../runbooks/development-environment.md#reproduce-locally) after changes to publication, policy, credentials, clock, database, user interface or any reader.

| Reader | Inputs to replay |
| --- | --- |
| Catalog `9bb6173d2b02f3cb8e2cefcb4669ff08109e5f96` | The [public file](../../tests/fixtures/public.ndjson) and `test/fixtures/public.ndjson` have SHA-256 `a4225f7d3d578c0e9358bd696c25c3dd52fb349b361aa9253644a46f891ef8ae`. Run the expanded Catalog command above including `scripts/public-fixture.test.ts`. |
| Relavium `11bdf42d7fde2c185d5ec0ab339db4214f3a3306` | The [Free view](../../tests/fixtures/account.ndjson) and `apps/cli/src/managed/account-offers.ndjson` have SHA-256 `1881fbfe3ca375a679d33c95b93a83bd65461f1650752221904413f8cacc8418`. Add `src/managed/catalog-offers.test.ts` to the three CLI suites. |
| Portal and gateway | The deterministic snapshots pin every revision, label and capability. In the database run, the local clock and version include additional staff actions. Substitute only those two values in corresponding fixture rows. The browser run uses pinned rows 6–8 for the withdrawal, publication and restore. Compare [probe outcomes](../../tests/fixtures/observe.ts) to the writer. Enforce active release and version when opening a stream. |

The expected release sequence is 1, 1, 2, 3, 3, 3, 4 and 5. Five initial models stay visible while the larger limit is pending. Approval and promotion allow six. A capitalization correction promotes automatically. Reducing context to 64000 and withdrawing Flash restrict the third release immediately. Five remain after correction and restoring the prior choices. Keep the same paid recommendations across all five paid plans. Never fund a choice from a displayed label.

### Review and remaining scope

Two independent review rounds covered eligibility, credentials and authority, reader agreement, rollback, freshness and accessibility. Portal `ac792ee` tightens dispatch, conflict handling and scope. `9c1b072` adds a candidate-specific comparison, handles a pre-publication observation, keeps route revocation effective until promotion and expires reader data at the next relevant time boundary.

| Task | Isolated check and remaining owner |
| --- | --- |
| P03-01 | PASS · verified feed, one row on repeated input, lost notification recovered. Catalog and Portal still need authenticated delivery and readback. |
| P03-02 | PASS · grant removal, mixed diff, stale decision, lower limit, approval and denial, EN/TR desk. Portal needs connected staff qualification. |
| P03-03 | PASS · [synthetic deployments](../../tests/fixtures/deployments.ts), per-route denials, host exclusions, separate developer and host, expiry and overlapping primaries. Actual commercial rights remain BLOCKED on P00-03 and P00-07. No alternative dispatch is enabled. |
| P03-04 | PASS · separate active and staged comparisons. Interrupted promotion retains the prior release. Stage and restore recheck authority and terms. Portal needs production publisher authentication and joint recovery qualification. |
| P03-05 | PASS · three distinct picks in each group, eligibility, invalid proposals, paid coverage, filtering, keyboard and skip. Paid accounts in the matrix are synthetic. Real entitlements, funding and consent remain with Portal P04 and the client picker with Relavium. |
| P03-06 | PASS · eight paired projections, health drift, admission and withdrawal while an admitted private stream finishes. The in-memory gateway returns one receipt per operation and marks identical retries as replays. No durable billing posting, real provider, external readback or public health check was attempted. P05-03, R5-07 and C5-08 still require their full prerequisites and operational proof. |

Relavium · PASS for the four CLI suites (37 tests), targeted lint and type check. Catalog · PASS for TypeScript, generator, receipts and projection (61 passes). Linux-only gzip reproduction · NOT RUN on Darwin. Real integration · BLOCKED by [entry conditions](entry-review.md#real-integration). Keep the static preview selected independently. No publish, merge, dispatch, external integration or production provisioning is part of this record.

**Workflow review.** The first review exposed a duplicate operation across journals and a display correction that could lift a restriction. Added those checks to [access review](../../.agents/skills/portal-review-access/SKILL.md) and [publication review](../../.agents/skills/portal-review-catalog/SKILL.md). The [main workflow](../../.agents/skills/implement-task/SKILL.md) still applies. A reviewed local candidate may run these tests. Moving the same bytes to a connected publisher must stop for P00-07 and separate publication authority.

**Reviewer prompt.** Review Portal from `c1d69e55` on development. Start with [the handoff](p00-reconciliation.md), [private contract](../reference/publication.md#private-publication), [writer](../../apps/api/src/publication/store.ts) and [stream rehearsal](../../tests/catalog.ts). Reproduce a reader discrepancy before activation, a delayed repair and a withdrawal while an admitted stream finishes. Check that the five prior models survive rollback, the retired model stays absent, and the current customer session survives a missing inventory.

## PR 3 review

**2026-12-22 · Portal · Codex · development · Darwin arm64.** Checked the two supplied reports and both inline findings against `04cb7fb`. The original local `pnpm run ci` and `pnpm check:preview` passed on that revision. Those gates did not detect the following regressions. A refers to the systematic report and B to the comprehensive report. Rows combine findings with the same cause.

| Review items | Disposition and regression |
| --- | --- |
| Inline findings, A H2, M1–2, B H1–3, M2–6, M30 | Fixed. A display-only approval could reopen a 64K limit at 256K. Preserve each reduced field independently, keep suspensions and stage only current economical IDs. Compare active and proposed snapshots independently using database time. Check repeated corrections, intervening polls, mismatches, interruption and expiry in [release tests](../../tests/releases.ts) and [writer tests](../../tests/catalog.ts). |
| A M3–8, M10–13, B M7–15 | Fixed bounded inputs, route eligibility, technical limits, regional price identity, UUID normalization, journal attribution, isolation of the designated resource, bounded inventory reads and staff authority. The desk gives evidence references, region and rate revision. Private route accounts and complete policies remain server-side under the [publication contract](../reference/publication.md#private-publication). |
| A H3, M15–17, B H4–5, M20–25, M27–29 | Fixed the count, refresh, focus, action scope, deadline, localization and error states. [Browser cases](../../tools/accounts.mjs) cover a delayed view, transient failure, same-version eligibility change, discard, restoration and reconnect. A failed optional inventory read leaves the workspace available. Session loss still clears it. |
| A M14 and section 4.6, B H6, M17–19, M34–38 | Added independent pinned observations, six-plan probes, scoped admission refusals, bounded in-memory receipts, duplicate settlement checks, distinct restoration choices, route checks and cancellation during comparison. A repeated receipt identifies the original attempt. It cannot prove durable billing. |
| A M19–22, B H7, M31–33 | Linked the [two P00-05 review rounds](p00-reconciliation.md#review-record), [custodian procedure](../runbooks/model-publication.md#initialize-a-fresh-rehearsal), exact test commands and evidence limits. Removed unrepeatable totals. P00-05 acceptance covers the list of changes only. |
| A L1–10, L12–14, L17–19, L22–30, L32–35 and B low findings | Updated bilingual guidance, model units, keyboard focus, non-color filter state, withdrawal and suspension labels, shared timing and ranking, schema checks and evidence links. Tested overlapping and regional rates. Removed the interruption function after the test. |

### Scope decisions

- A H1, M9, L11, B M16 and M26. Keep publication, worker scheduling, model invalidation and gateway dispatch in the offline harness per [ADR-0014](../decisions/0014-isolated-catalog.md). Hide unavailable private features. The P02 account constraint remains Free. Paid tests exercise projections only. Live wiring, HTTP traffic limits and deployment require P00-07.
- A M5, B M1 and M7. The private inventory deliberately requires EU eligibility. A general-only deployment cannot enter this baseline. A verified withdrawal remains cumulative, even after a later proposal. No automatic ID reuse, tariff selection, general spelling inference or partial restoration was introduced.
- A L15, L20–21 and B M9. The missed count is cumulative. The review resource is immutable. Preserve append-only history throughout the disposable rehearsal as required by ADR-0014. Production compaction, retention, durable operation storage and late provider settlement have separate owners. Both staff journals already serialize operation checks under the same policy lock.
- A L16, L31. [Current work](current.md#parallel-hodeconnect-work) already requires local capture and links to ADR-0013. Product names such as Free stay consistent across languages. Time fields, price units, clock boundaries and the recovery instructions are in the [private profile](../reference/publication.md#private-rehearsal-boundaries-after-pr-3-review). A dedicated public contract or a live projection for earlier clients would require a separate compatibility decision.
- The controlled release tests vary time across start and expiry. The database and browser scenarios use the real PostgreSQL clock with pinned 2026–2036 examples. Refresh the vectors jointly before that window ends. Windows was outside this run. The CLI and Catalog bytes must stay identical across checkouts.

### Verification after review

Two independent review rounds covered the publication writer and both workspaces. The first found that an older matching observation could replace a newer failure. The second found a policy expiry case in which even an empty result appeared current. [Publication review](../../.agents/skills/portal-review-catalog/SKILL.md) now checks phase and order. The [journal regression](../../tests/catalog.ts) permits a fresh local comparison, refuses a staged sample on the active path and preserves a newer mismatch against an older sample. Connecting the publisher remains BLOCKED on P00-07 and release authority.

- Portal `356bbd3` · PASS for `pnpm run ci` and `pnpm check:preview`. After `3af7be9`, a repeated browser run exposed a race when reopening the editor before a discard completed. Wait for the old stage to disappear.
- Portal `7b7b5c6` · PASS for `pnpm run ci` after the wait and expiry changes. The standalone preview check refused a build with uncommitted documentation as designed. Repeat both commands on the clean PR head.
- Portal `5d65e1f7fcbb0aaba09787d23c3942201a12ac58` · PASS for `pnpm typecheck`, `pnpm build` and `pnpm test:accounts` including the final labels, both languages and 320 and 1180 px. Build input SHA-256 `b2882dfcb74f07d48de1cfd2211705b0628d8948c757f05d926ef1089696f892`. The documentation follow-up keeps these inputs. The [PR checks](https://github.com/HodeTech/relavium-portal/pull/3/checks) identify each checked head including documentation.
- Relavium `11bdf42d7` and Catalog `9bb6173` · PASS for the four CLI suites (37 tests), the expanded Catalog replay (61 passes) and byte comparisons against the pinned inputs above. Linux-only gzip check · NOT RUN on Darwin.

**Follow-up on [the six automated comments](https://github.com/HodeTech/relavium-portal/pull/3#pullrequestreview-6456895211).** Portal `10c3557` · PASS for clean local CI, both previews, GitHub validation and SonarCloud. The next revision retains the operator rollback target through a capitalization change, hides a failed list through retry and uses the database time sample on both private screens. Exercise a one-hour offset in either direction and a delayed retry in [the browser harness](../../tools/accounts.mjs). The [runbook](../runbooks/model-publication.md#initialize-a-fresh-rehearsal) distinguishes a missing stage from a failed measurement. An uncooperative reader stays bounded. Check a replacement and late settlement in [account tests](../../tests/accounts.ts).

Follow-up Portal inputs at `015a8ca` · `ccbbf0d85caa09d92ba7c0ebf119a6e7ca089eb509ce389e8d00ff3dfbb59349`. Replay `pnpm run ci` and `pnpm check:preview` on the matching clean revision. Verify the exact commit and result in the linked PR checks. This change affects only the paired private readers. CLI and Catalog examples remain byte-identical.
