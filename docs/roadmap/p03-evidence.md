# P03 · Private model publication evidence

**2026-12-22 · Codex · development · [ADR-0014](../decisions/0014-isolated-catalog.md) · [register](tracking.md#p03).** All identifiers, model examples, route rights and prices in these exercises are synthetic. No real installation, user traffic, endpoint, provider account or money. The [P00-05 inventory](p00-reconciliation.md) remains separate from shared acceptance.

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
