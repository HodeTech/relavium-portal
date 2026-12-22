# P03 · Private model publication evidence

**2026-12-22 · Codex · development · [ADR-0014](../decisions/0014-isolated-catalog.md) · [register](tracking.md#p03).** All identifiers, model examples, route rights and prices in these exercises are synthetic. No real installation, user traffic, endpoint, provider account or money. The [P00-05 inventory](p00-reconciliation.md) remains separate from shared acceptance.

## Input compatibility

Portal `125a40b` and corrections `343c2c9` · two independent rounds of decision and reader review. The second replay confirmed all 30 mismatched row pairs, 36 concatenations and six stale CLI reads were denied. P00-05 revisions cover legacy meter scales, request identity and interrupted settlement. Reuse [P01 storage](p01-evidence.md) and [P02 owner and staff inputs](p02-evidence.md) only in the same private harness. Repeat after any schema, authority or reader change.

| Owner | Reproduce on the recorded revision | Isolated result |
| --- | --- | --- |
| Catalog `0fb0dcc0d95ca1df7b7ce3d7bff2cd47087a97f7` | `node --experimental-strip-types --test scripts/official-fixture.test.ts` and TypeScript `--noEmit`. Regenerate all six [rows](../../../relavium-catalog/docs/reference/official-fixture.md). | PASS · C5 candidate examples only. The expanded run below passed 60, skipped Linux gzip on macOS. No live publisher qualification. |
| Relavium `7b92c4f5fcf360a48b5d545dc90eb7808317d97d` | [Private CLI reader](../../../Relavium/docs/reference/cli/official-fixture.md), public directory and managed account tests. | PASS · 36 tests. Unknown, stale and conflicting inputs refused, reserved namespace unchanged. No official runtime installation. |
| Portal `125a40b` | `pnpm test` runs [wire checks](../../tests/publication.ts) with [frozen bytes](../../tests/fixtures/catalog.ndjson). | PASS · build, tests, lint and type checks. Six approved rows, modified and unrelated content denied. |

Repeat whenever a publisher, schema, client or pin changes. The first independent contract review replayed all six vectors, found active counts 5, 6, 6, 6, 6 and 5, and prompted strict LF checkout tests and a separate same-revision conflict check. Use the Relavium command above with `src/managed/account.test.ts` added. Catalog's local C5 plan is independent of these committed test inputs. For the [stable 1/4 receipt](../../../relavium-catalog/releases/stable/README.md) use the reviewed 7ce5f5c client baseline and frozen v1 validator. In Catalog run

```sh
contract=$(mktemp -d)
cp test/fixtures/runtime-contract-v1/*.json "$contract/"
gzip -dc test/fixtures/runtime-contract-v1/catalog-contract-v1.mjs.gz > "$contract/catalog-contract-v1.mjs"
CATALOG_RUNTIME_CONTRACT_DIR="$contract" CATALOG_RUNTIME_CONTRACT_SHA256=770673fe3c26791a0ad2ba3c4f257b825b4c26b5840e4c217d7eff21bc98d79d node --experimental-strip-types --test scripts/*.test.ts site/*.test.js
```

Legacy compatibility · PASS. The Catalog comparison (`python3.11 -B scripts/compare_catalog.py curation`) completed. In the CLI public directory test harness, substitute the frozen Catalog `test/fixtures/catalog-comparison-v1/providers.json` for the response. All 20 entries matched the full array in an in-memory replay. The reader and shared provider definition and signed setup schemas have zero diff against 7ce5f5c. The expanded Catalog run reproduced the stable receipts. These checks do not exercise a user installation.

Compare the three copies using SHA-256 `f4991883e4999e6cb693682d9168a999e7850eb1a9118a65ad8f950079852bee` over the whole file including final LF. Portal pins each row without LF independently. Only these exact inputs qualify for the private exercise. The production protocol, product ADR alignment, deployment rights and binding financial rules remain with [entry review](entry-review.md). External work is BLOCKED pending those gates.

## Intake and authority

For [P03-01 and P03-02](p03-model-publication.md) replay [the C5-06 examples](../../tests/catalog.ts) using `pnpm build` and `pnpm test:accounts`. The fixture uses the same Portal database and endpoint as the private staff console. The expanding migration waits at most two seconds for a conflicting lock. Test interrupted migration, repeated intake, a missing notification repaired at the next minute, stale approval, suspension, grant removal, competing approvals, exact-byte history, restart and the restore digest.

P04-01 input only · [synthetic rates](../../tests/fixtures/rates.ts) and [known totals](../../tests/publication.ts). Replay two revisions, cached tokens and a long context. Reject absent and ambiguous rates and self-declared prices. The fixture uses positive exact integers. The cost, reference, allowance and deduction are distinct quantities. No binding price, tax, window or funding decision follows from this result.

**Private results at eb3fb3f and a124390 · PASS.** The independent first review found cross-journal operation reuse, a mismatch between pending policy review and allowed decisions, missing memberless owner coverage, a poll delaying the next interval and ambiguous tariff identity. The revised tests exercise those cases, including competing operations, a stalled source, unchanged comparison time after a notification replay, the 128000 to 64000 restriction path and the Turkish desk at 320 pixels. The PostgreSQL seed, pre-restore digest, restored writer, keyboard approval, reload, both languages and both viewport sizes passed. Recheck any change to clocks, access, pins, rate identity or schema. Real delivery and staff identity remain BLOCKED on P00-07.

Second review tightened desk visibility to reviewers, made effective ceilings visible after a rejection, bounded both phases of periodic repair and included region in the price identity. The scheduler runs immediately and checks each second for a due minute. Abort stops it and fences a late comparison. The publisher must also hold review access to operate the desk. The technical feed cannot approve a commercial change.
