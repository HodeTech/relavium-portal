# P03 · Private model publication evidence

**2026-12-22 · Codex · development · [ADR-0014](../decisions/0014-isolated-catalog.md) · [register](tracking.md#p03).** All identifiers, model examples, route rights and prices in these exercises are synthetic. No real installation, user traffic, endpoint, provider account or money. The [P00-05 inventory](p00-reconciliation.md) remains separate from shared acceptance.

## Input compatibility

| Owner | Reproduce on the recorded revision | Isolated result |
| --- | --- | --- |
| Catalog `b2335a38efc8b7fb389bca2954294f6a5904547c` | `node --experimental-strip-types --test scripts/official-fixture.test.ts` and TypeScript `--noEmit`. Regenerate all six [rows](../../../relavium-catalog/docs/reference/official-fixture.md). | PASS · C5 candidate examples only. Broader script and site run passed 58, skipped Linux gzip and two optional runtime artifact checks. No live publisher qualification. |
| Relavium `839c8049a53cb29c5bd8d5beeb0c8b6c597427c1` | [Private CLI reader](../../../Relavium/docs/reference/cli/official-fixture.md), public directory and managed account tests. | PASS · 36 tests. Unknown, stale and conflicting inputs refused, reserved namespace unchanged. No official runtime installation. |
| Portal | `pnpm test` runs [wire checks](../../tests/publication.ts) with [frozen bytes](../../tests/fixtures/catalog.ndjson). | PASS · single-file test, lint and type checks. Six approved rows, modified and unrelated content denied. |

Compare the three copies using SHA-256 `f4991883e4999e6cb693682d9168a999e7850eb1a9118a65ad8f950079852bee` over the whole file including final LF. Portal pins each row without LF independently. Only these exact inputs qualify for the private exercise. The production protocol, product ADR alignment, deployment rights and binding financial rules remain with [entry review](entry-review.md). External work is BLOCKED pending those gates.
