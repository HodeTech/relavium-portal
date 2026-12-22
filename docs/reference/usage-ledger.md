# Private usage journal and limits

**2026-12-22 · Individual pilot · [ADR-0015](../decisions/0015-isolated-ledger.md) · [P04 evidence](../roadmap/p04-evidence.md)**

The [funding rules](money-and-entitlements.md), [consent contract](service-contracts.md#spending-permissions) and [attempt lifecycle](inference.md#identifiers-and-states) govern this exercise. Everything below is local to the private workspace. A fixture identity, receipt, price or safety signal conveys no real authority.

## Authority and history

[010](../../packages/database/migrations/010-ledger.sql) creates an append-only journal under the personal billing scope. [011](../../packages/database/migrations/011-limits.sql) expands the writer and adds authenticated reads, policy edits and incident decisions. Apply both before enabling the corresponding services. Roll back application code only after stopping writers and checking reader compatibility. A reader that cannot replay a new event must remain stopped. Preserve records and roll forward with a compatible reader. Never down-migrate a posted charge.

| Private writer | Allowed evidence |
| --- | --- |
| Account | Term, renewal, pause, restoration and synthetic spending policy |
| Receipts | Verified prepaid origin, filing and refund |
| Worker | Promotional or goodwill grant, explicit synthetic incident |
| Correction | Verified overcharge on a particular attempt and purchase |
| Gateway | Reservation, cancellation before submission, dispatch intent and delivery evidence, status and mirror repair |
| Authenticated customer and staff services | Owner reads and explicit choices. A current staff owner can inspect aggregates and decide an identified incident. |

[The writer](../../apps/api/src/ledger/store.ts) locks the member and checks the calling role against its own scope. New admissions require a live authorized device. The private account desk can open Free on first read even if a verified grant or purchase arrived first. No other existing term is replaced. Service producers are trusted to verify origin, intent, current release, price and proof before issuing commands. The browser supplies none of those records.

Each ordered `ledger-1` entry contains actor, time, command identity, typed input and canonical result. [Replay](../../apps/api/src/ledger/journal.ts) requires a continuous sequence, monotonic time and matching bytes. The same intent returns its receipt. Multiple deliveries for one purchase, grant, filing, refund, settlement or correction reference one effect under that owner. Changed intent conflicts. A verified correction restores purchased availability and leaves original usage and eligibility history intact. A filed unused purchase is unavailable pending review. Require zero outstanding exposure before refund. Grant expiry and refund review never turn grants into cash.

## Charging and time

Use [versioned synthetic prices](../../apps/api/src/publication/rates.ts) for the selected deployment, region and half-open effective range. Context includes input, cache reads and writes. Bound every usage dimension including reasoning, media and tools. Cover both possible context bands. Pin the actual tariff and request maximum before issuing a hold. A result supplies counts and a receipt, never its own price. The illustrative P03 allowance and deduction factors do not define a P04 charge.

- Store provider cost and reference amounts separately in integer micro-USD. Apply the [six plan ceilings](../../apps/api/src/ledger/windows.ts) to provider cost. A single included charge contributes once to each applicable window.
- Customer funds count tenths of a micro-USD. One provider micro-USD costs 24 such units at 2.40×. A $12 lot covers $5 provider cost. Keep integral postings. Round only display amounts and estimates. Use the exact original paid source for a correction.
- The synthetic calendar is UTC. Clamp each monthly anniversary from the original day, preserving seven-day periods across renewals. A paused paid term keeps its service clock independently of temporary Free use. The first confirmed included dispatch opens [F17](money-and-entitlements.md#five-hour-boundary) at the recorded send instant. A failed sent call can start the interval with no deduction. An unknown send retains its candidate instant. An expired interval never releases an unresolved hold.
- Use included capacity first. A hold alone cannot trigger a switch to paid funding. After confirmed exhaustion use eligible grants by expiration then issue, followed by oldest purchases with consent. Refuse an exact unresolved ordering tie or an included shortfall. Explicit manual and automatic paid Free routes use purchased funds under their own checks. Daily limits count all purchased spending. The monthly fallback limit counts only automatic fallback. Recheck the same sources, effective permissions and caps at dispatch.

These choices describe the original synthetic replay. [K1–K3](../decisions/0016-individual-pilot-policy.md) require a verified activation anchor, lossless tariff conversion and durable order for equal timestamps. The [policy comparison](../roadmap/p04-evidence.md#owner-policy-comparison) identifies differences in the supplied anchor, fixed test scale and tie refusal. [P00-06](../roadmap/p00-entry-conditions.md#p00-06-settle-financial-edge-cases) still requires signed examples.

## Held and uncertain work

1. Reserve a finite quantity and maximum under the original operation and a fresh attempt. A reserved attempt can be cancelled before submission. Expiry prevents a send. Record cancellation to release a proven unused hold.
2. Commit the dispatch intent before the simulated send. Only the first successful transition returns send permission. On lost acknowledgement, inspect status by operation and attempt. A repeated dispatch cannot send. A confirmed send can settle once. A missing final record retains the open exposure.
3. Only proof of non-execution can void an uncertain submission. A single authorized replacement in this exercise needs a new reservation within the original deadline. Recheck the device, intent, funding, term and quote. Reject a different payer. Keep the original attempt for audit.
4. Redis holds a conditional copy of the complete pending projection. A missing or divergent copy blocks both reservation and dispatch. Keep status and settlement available. Under the writer lock replay the durable journal, replace the scoped projection and verify readback. Repeat this after cache loss or a cache write followed by database rollback. Refuse a broken history. Compare the cold-copy digest and fence old sessions and devices before repair.

The private loop replays one scope on each transition. The cost grows with its history. Qualify bounded checkpoints, retention, replica promotion, operational latency and loss recovery separately before a connected pilot.

## Customer and host views

The private browser account `view` optionally includes `usage`. A paired device requests `limits` with its current access grant, scope and `usage-1` version. Both use [one projection](../../apps/api/src/ledger/projection.ts) and [one reader](../../packages/contracts/src/limits.ts). Keep [pilot-1](pilot-1.json) and [pilot-2](pilot-2.json) unchanged. Payment setup, auto-recharge and backup controls remain pilot-2 examples until P06-06.

- Check the expected scope, term, policy revision and sequence. Reject conflicting or older state. A clock refresh can expire grants, advance windows or roll a cap period without an edit. Re-read by the server's `refreshAt` using elapsed time since requesting the view. Keep account and staff caches private to their sessions.
- A missing window is inapplicable. Distinguish first use, waiting for the next included send, uncertain dispatch, active and exhausted. Supply a lookup pair for an uncertain start. Only known reset times have dates. Basis points represent settled usage. Holds are separate. [Examples](usage-1.json) show 80% and 100% of Free's short interval. The notices confer no permissions.
- `next` describes the smallest eligible charge. A larger request requires its own admission. `mixed` means even that minimum needs credit and purchased funds. A host can independently offer compatible local BYOK. The private Free inventory is hidden on other tiers. An expired term has no active windows and keeps device management available.
- A customer `spending` command binds the authenticated scope, member revision, term, policy revision, explicit confirmation, changed field and operation UUID. Check identity before returning a prior result. Stale choices cannot become effective on retry. A lower cap preserves settled and pending amounts. The server distinguishes disabled, allowed and blocked spending and supplies the reason. A quote, alert or device link grants no consent.

## Operator evidence

The owner-only `portfolio-1` report attributes settled provider cost to the UTC month of dispatch. Split costs by the original source using 24 parts per provider micro-USD. Count each receipt once. A trigger derives one immutable `metering.costs` row from the dispatch, settled result and original lots, checking the allocation total. The atomic 011 expansion backfills the disposable 010 population by the same function. This is a reporting projection with no spend authority. Include it in the pre-copy comparison. Qualify bounded batch migration and compare old and new totals before any shared rollout. Show the current monthly amount, a linear estimate with at least one elapsed day and prior months in the alert band, including late receipts. The isolated console flags $400, $500 and above $500. None affects enrollment or admission. External notification delivery is outside this exercise.

[Daily containment](../../apps/api/src/ledger/controls.ts) counts confirmed dispatch-day cost and all open maximums. The explicit `runaway-fixture-1` test requires three distinct sent or settled attempts in one series that day and at least 30,000 provider micro-USD of **account-wide** exposure. This explicit fixture neither detects a loop automatically nor measures [K6 series exposure](money-and-entitlements.md#daily-protection). Only that scope pauses. Keep status, cancellation, reconciliation and local BYOK available. A staff owner must review the exact case. Cancel the matching unsent work before confirming that a loop stopped. A false positive can be cleared separately. Record the decision and retain prior evidence across rollover, cache loss and restart. [R5-00](../roadmap/p00-reconciliation.md#additional-r5-00-checks) must establish the real policy before any operational use.
