# P03 · Private model publication evidence

**2026-12-22 · Codex · development · [ADR-0014](../decisions/0014-isolated-catalog.md) · [register](tracking.md#p03).** All identifiers, model examples, route rights and prices in these exercises are synthetic. No real installation, user traffic, endpoint, provider account or money. The [P00-05 inventory](p00-reconciliation.md) remains separate from shared acceptance.

## Input compatibility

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

Compare the three copies using SHA-256 `f4991883e4999e6cb693682d9168a999e7850eb1a9118a65ad8f950079852bee` over the whole file including final LF. Portal pins each row without LF independently. Only these exact inputs qualify for the private exercise. The production protocol, product ADR alignment, deployment rights and binding financial rules remain with [entry review](entry-review.md). External work is BLOCKED pending those gates.
