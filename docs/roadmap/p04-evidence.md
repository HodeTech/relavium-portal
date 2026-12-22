# P04 · Private usage ledger evidence

**2026-12-22 · Codex · development · `23cd366..1dfbbf3` · [register](tracking.md#p04)**

[ADR-0015](../decisions/0015-isolated-ledger.md) covers the technical decisions delegated for this exercise. [P00-08](entry-review.md#isolated-development) authorizes local substitutes. Read the [journal and limits profile](../reference/usage-ledger.md) for the time basis, units, interfaces, operator powers and recovery procedure. No real identities, external callbacks, model traffic, funds, publication or host changes.

## Inputs and scope

The implementation uses the Portal tree following [PR 3](p03-evidence.md#pr-3-merge-verification). The local checks use Node 22.23.1, pnpm 10.34.10, the pinned Bun and PostgreSQL binaries on Darwin arm64, a private socket, UTC fixture clocks, captured notices and offline Chromium. Run from a stable checkout with the [development runbook](../runbooks/development-environment.md#reproduce-locally). Use synthetic attempt and scope identifiers only.

| Input at the Portal baseline | Isolated check | Verdict |
| --- | --- | --- |
| [P01-04](p01-evidence.md#storage-and-environments) and [P01-06](p01-evidence.md#safeguards-and-local-receiver) | Rechecked role bindings, protected history, restore fence, cancellation and local observation. Their full operational checks remain separate. | PASS |
| [P02-01](p02-evidence.md#account-and-onboarding) and [P02-05](p02-evidence.md#device-and-staff-inputs) | Rechecked personal scope, session checks, device loss and current staff authority on private services. | PASS |
| [P04-01 preliminary input](p03-evidence.md#intake-and-authority) | Used the versioned synthetic regional tariff and known quantities. Checked the approved 2.40× basis independently of illustrative P03 deductions. | PASS |

## Pricing and funding

| Task | Reproduction and observed result | Verdict |
| --- | --- | --- |
| P04-01 | [Rate replay](../../tests/money.ts) produced 128,000 then 256,000 provider micro-USD for the same input, 512,004 above the context threshold and 62 provider versus 112 reference for cached mixed usage. The original result stayed fixed. Missing, overlapping and expired prices stopped admission. | PASS |
| P04-02 | [Funding checks](../../tests/money.ts) and [database races](../../tests/ledger.ts) kept one purchased lot, correction and refund effect per intent. Conflicting redelivery failed. A grant could not become a purchase refund. A correction restored the purchased value without rewriting the charge. | PASS |
| P04-03 | Checked all six plan shapes, Free 0.50 / 0.125 / 0.01875 and Plus 10 / 3.50 / 0.875 USD ceilings, leap dates, renewal, pause, restoration and exact boundaries. Fifteen reserved Pro calls across two devices produced one shared start and 3,000,000 held provider micro-USD. | PASS |
| P04-04 | $12 of each balance funded $5 provider cost. Grants followed expiry and issue order. A later settlement split 48 customer units into 20 goodwill, 10 promotional and 18 purchased. No cap reset on top-up. Included usage returned on reset. | PASS |
| P04-05 | Two gateways competed for one $12 purchase. Only one could reserve the maximum. After a lost cache acknowledgement, the writer retained the reservation and refused a divergent mirror. One committed send, proof of non-execution, one replacement and duplicate receipts led to one $6 deduction. A separate unknown submission survived cold recovery and settled against its original interval. | PASS |

## Controls and operator views

| Task | Reproduction and observed result | Verdict |
| --- | --- | --- |
| P04-06 | [Controls](../../tests/limits.ts), [device actions](../../tests/devices.ts) and [browser checks](../../tools/accounts.mjs) covered partial and full holds, consent replay, old and conflicting edits, disabling and restoring limits, scoped reads across device rotation and [80% and 100% examples](../reference/usage-1.json). Verified late grant expiry, uncertain lookup and the minimum mixed deduction. EN/TR private views ran at 320 and 1180 px with keyboard confirmation, a Free account and a synthetic Max view. | PASS |
| P04-07 | The [reducer](../../tests/limits.ts) simulated 2,500 Free accounts at $0.20 and $0.50. $400 approached the target, $500 reached it and $1,250 exceeded it. A [separate database rehearsal](../../tests/portfolio.ts) loaded 2,500 scopes with 85 journal entries each, 70,000 settlements and a historical $1,250 alert. The owner saw the alert. An existing scope retained included access and a new account enrolled on that writer. | PASS |
| P04-08 · explicit test profile only | [Max replay](../../tests/limits.ts) separated a burst from an identified series and preserved pending exposure across midnight. The [private writer](../../tests/ledger.ts) retained a Pro incident across restart and cache repair. Unrelated scopes and reconciliation remained available. The wrong actor and a stale case failed. Owner review restored access once. A stopped-loop decision requires matching queued work to be cleared. | PASS |

## Review and verification

Each step had a committed implementation, two independent rounds with fresh agents and a correction commit after each round. Portal owns the fixes. These checks do not replace owner PR review.

| Step | First round | Second round |
| --- | --- | --- |
| Ledger · `d55e52c` | Money, storage and metering review. `0683467` constrained replacement authority, preserved renewal clocks and exact corrections, fixed mirror disagreement and strengthened the restore fence. | New money and storage reviews. `94ffa97` retained economic redelivery aliases, separated producer roles and kept independent funding available during an uncertain included start. |
| Limits and operations · `bf66d43` | UI, API and controls review. `1ce435c` preserved pre-expansion receipts, bound edits to the viewed term and revision, retained rejected operations and added owner-only incident evidence and audit. | New contract, UI and reporting reviews. `1dfbbf3` corrected paid and mixed-funding disclosure, grant deadlines, prefunded accounts, full holds, accessible confirmation, cross-journal staff operation reuse and stopped-loop recovery. Added a separate reporting projection and load check. |

| Check and revision | Observation | Verdict |
| --- | --- | --- |
| Intermediate step 2 reader | A seed and restore run spanned a changed settlement format. Byte replay refused the old result. Preserved the original receipt shape and added a 010-to-011 compatibility check. | FAIL |
| Initial load check during round two | The fixture first double-encoded its row set. Correcting the binding exposed a report timeout. An isolated read-only execution plan measured 47.68 s for the historical join alone. This was an operator availability failure. | FAIL |
| `pnpm test:ledger -- /absolute/path/to/redis-7.2.17/src --portfolio` · tree committed as `1dfbbf3` | Disposable Redis on a Unix socket, PostgreSQL, restart, old receipts, split attribution, idempotent backfill and enrollment passed. The new full owner read took 20 ms in one local run under the unchanged three-second statement limit. The two timings measure different operations. Neither is a production latency claim. | PASS |
| `pnpm run ci` · `1dfbbf3` | Lint, types and input checks, private stack, five builds, contract and consumer tests, storage, ledger with in-process mirror, account migrations, recovery and browser journeys. | PASS |
| `pnpm check:preview` and `node tools/customer-preview.mjs --check` · `1dfbbf3` | Local static package and independent customer design regression. Private entries stayed outside the public builds. | PASS |
| Binding financial acceptance | Owner and Portal must close [P00-06](p00-entry-conditions.md#p00-06-settle-financial-edge-cases) and reconcile signed examples. The UTC calendar, precision and conservative refusal cases remain rehearsal choices. | BLOCKED |
| Operational intervention | Relavium and Portal need the [R5-00 policy](p00-reconciliation.md) and a repeat of P04-08 against approved evidence. No automated live threshold exists. | BLOCKED |
| Connected, staged and production checks | [P00-07](entry-review.md#real-integration) and the applicable prerequisites remain outstanding. No live client, Redis failover, provider, merchant, HodeMail, deployment or external alert was exercised. See [remaining task evidence](tracking.md#p04). | NOT RUN |

The documentation check covered local links and anchors, rendered tables, 116 tasks including conditional prerequisites, 34 cross-repository edges, 136 product mappings and 48 scenario numbers. The 13 skill entries and the compatibility entry resolved. These are structural checks only.

## Owner policy comparison

**2026-12-23 · Codex · Portal `cee324b` · Node 22.23.1 · isolated synthetic accounts.** After [K1–K6 approval](../decisions/0016-individual-pilot-policy.md), reran [money examples](../../tests/money.ts) and [limits](../../tests/limits.ts). Both passed for the original behavior. Compared the [new examples](verification.md#individual-pilot-policy-checks) with the existing writer. These observations preserve the original verdicts and identify the checks to repeat.

- **P04-01/03.** January 31 clamped and returned to March 31 for 2027 and 2028. The [private account desk](../../apps/api/src/ledger/desks.ts) takes the identity creation time. Verify first membership activation independently. The current fixed units cannot represent the fractional K2 example.
- **P04-04.** With $0.03 of included room, the writer refused a $0.05 maximum. After exhaustion a $0.02 grant plus $0.10 purchased succeeded and $0.09 purchased room refused the same request. [Equal timestamps](../../apps/api/src/ledger/funds.ts) still refused both a grant tie and a purchase tie. Verify durable posting order before accepting K3.
- **P04-08.** Three $0.0001 attempts did not qualify for the explicit [fixture](../../apps/api/src/ledger/controls.ts) alone. With $0.0297 of unrelated activity, the same three references qualified on explicit submission. No automatic incident occurred. Portal and Relavium must repeat the scoped containment and recovery checks after R5-00.

## Workflow and handoff

The previous review checklist missed an existing receipt crossing schema expansion and a partial grant crossing the smallest charge. Added both checks plus cache acknowledgement loss to [money review](../../.agents/skills/portal-review-money/SKILL.md) and placed the verified commands in the runbook. The implementation entry point and scope gates remain unchanged. As a scope check, a verified synthetic balance permits private scheduling exercises. A binding rate still waits for P00-06 and a real provider still needs P00-03 and P00-07.

**Local review prompt.** Review `23cd366..1dfbbf3` with the [P04 plan](p04-usage-ledger.md). Trace one held operation from dispatch uncertainty through recovery and settlement. Compare the selected funding and customer explanation when a grant covers only part of a charge. Try to reopen the wrong incident and reconcile the historical report to the original lots. Verify the [handoff](handoffs.md) before R5-11 and P08-01. Resume at [current work](current.md).
