# Isolated execution record

[Plan](README.md) · [Checkpoint history](review.md) · [Expected cases](journeys.md) · [Controls](controls.md)

**2026-12-28 · Codex · P00-08 · UTC · Darwin arm64**

## Frozen inputs

- Clean local copy of Portal development `dcb57a37010ba3e67cfeb728d6fcc208d769f4de`. The diff from Master `b11b561` to this SHA contains eight documentation paths only. The tested commit is the pre-UAT snapshot. The working checkout holds the reports separately.
- All five local manifests agree on clean status, source, `pilot-1`, input SHA-256 `727834cdb400f29bb020ef3d74141fa13e9d40763e71cfab73a4c056362d817c` and lock SHA-256 `e8dc23a466a42db449f97353dee880f700aaf1c0be374606e27c41ae0c940d7d`. Node 22.23.1, pnpm 10.34.10, Bun 1.5.0, Turbo 2.11.17. Private profiles include pilot-2, individual-1, usage-1, gateway-1, checkout-1 and operations-1. [Migrations](../../../packages/database/migrations) 001–030. [Synthetic rates](../../../tests/fixtures/rates.ts) and [checkout schedule](../../../tests/fixtures/rail.ts) from the same SHA. No approved deployment, public or account release, market, rate or supported installed CLI was supplied.
- [Private runbook](../../runbooks/development-environment.md) with offline package resolution, no lazy Git fetches, per-run HOME, PostgreSQL Unix sockets, in-process transports, loopback labs and sandboxed Chromium. No independent host-wide network certification. Synthetic mail only. No deployment, hosted checks, external calls, live payment or releases. Browser and portfolio work used test identities. Shared suite timestamps below apply to the linked domain evidence.
- Sibling heads observed at intake were Relavium `3650cc9`, Catalog `f836647`, UptimeFinch `c8bf856` and HodeConnect `4326350`. Relavium and Catalog had existing edits. No sibling was changed. Used committed archives and explicit pins below. None of these heads was accepted as a joint candidate.

## Commands and observations

| UTC interval | Probe | Actual result | Verdict |
| --- | --- | --- | --- |
| 15:19:46–47 | R01 · `pnpm install --offline --frozen-lockfile` | Frozen local install succeeded. | PASS |
| 15:19:47–15:23:50 | R02 · `pnpm run coverage` | Exit 0 including lint, type checks, input and coverage guards, stack, five builds, tests, storage, ledger, accounts, cold restores and browser suites. Workspace 26,559/27,635 lines across 135 files (96.11%). Node tooling 5,307/5,607. This measures executed lines. | PASS |
| Within R02 | R03 · [Restored browser](../../../tools/accounts.mjs) | Customer checkout, document access, hosted continuation with synthetic issuer, staff grants and account/device transitions completed. EN/TR at 320 and 1180 px for the standard checkout and account journeys. Hosted variant TR 320 and EN 1180. | PASS |
| 15:23:50–52 | R04 · `pnpm run check:preview` | Local six-file digest comparison and static EN/TR browser checks succeeded on the tested SHA. | PASS |
| 15:23:52–15:24:00 | R05 · `node tools/customer-preview.mjs --check` | Offline customer design review completed. Separate from authenticated account data. | PASS |
| 15:24:00–08 | R06a · receiver using Homebrew Python 3.15 | Eight loader errors from missing PyYAML and yq. Local tool prerequisite, repeated with installed system Python. | BLOCKED |
| 15:24:13–23 | R06b · in `infra/hetzner/test-deploy`, `/usr/bin/python3 -B -m unittest -v` | PyYAML 6.0.3. 55 discovered, 53 executed successfully, two platform skips recorded separately. | PASS |
| 15:24:23 | R06c · native Caddy and unit verification | Native Caddy, systemd-analyze and installed service binaries required on Linux by the infrastructure owner. | BLOCKED |
| 15:20:41–15:21:00 | R07 · `sh tools/client-baseline.sh ../Relavium baseline` | Archived `e18cd3b`. 43 library and 11 selected CLI tests passed, 45 filtered. | PASS |
| 15:21:00–18 | R08 · same with `accounts` | Archived `785d85d`. Seven original accounts, eight refusals, eight further accounts matched. 28 decoder tests passed. | PASS |
| 15:21:18–15:22:17 and 15:22:17–15:23:18 | R09 · same with `prior-hosts` then `hosts` | Archived `e18cd3b` and `6697f30`. Each passed 43, 11, 175 and 3 selected checks. 45 and 313 filtered by the [launcher](../../../tools/client-check.sh). No installed release or OS credential qualification. | PASS |
| 15:20:52–15:21:04 | R10 · HodeConnect `pnpm install --offline --ignore-scripts --frozen-lockfile` then `pnpm test:integration` | Clean disposable `5380b20ad756aad5bf9e99445b99a0d989e9ae8f`, pnpm 12.18.0, local Docker socket, cached pinned PostgreSQL image, loopback only. Seven passed, zero skipped. | PASS |
| 15:21:04–18 | R11 · `node tools/hodeconnect.mjs ../HodeConnect` | Same archived producer, local TLS, disposable stores. Seven passed, including identity lost acceptance, wrong scope refusal, three application scopes, cancellation, quota changes and late evidence. | PASS |
| 15:24:08–26 | R12 · `pnpm run test:status` with local UptimeFinch path | Four [pinned readers](../../../tools/status-baseline.mjs) passed offline. New event one millisecond after 24 hours returned 202 on be95cb0, c3ab37a and 4140f82 and 422 on 9a32958. Historical difference expected. No proof of a public path. | PASS |
| 15:24:26–15:25:33 | R13 · `pnpm test:ledger -- --portfolio` | Cold restore and [portfolio](../../../tests/portfolio.ts) on memory mirror. 2,500 synthetic Free accounts with 28 historical requests each. Prior-month $1,250 alert, existing included access and new enrollment verified. One owner read took 20 ms. | PASS |
| 15:27:46 | R14 · `actionlint .github/workflows/*.yml` | Local 1.7.12, exit 0. No dispatch. | PASS |
| 15:27:46–47 | R15 · `pnpm run check:preview --baseline` | Exact historical parity check exited 1. All six paths or digests differ from the [1143552 fixture](../../../tests/fixtures/preview-1143552.json). There are intervening UI changes. Preserve this comparison as a historical difference and use R16 to check the current pair. | FAIL |
| 15:27:59–15:28:09 | R16 · separate Master b11b561 offline install, `pnpm build`, `pnpm run check:preview` | Compared the six SHA-256 and file path lines to R04. All six matched. No remote readback. | PASS |
| 15:27:47–15:28:16 | R17 · repeat private ledger on a timed copy of [isolated.mjs](../../../tools/isolated.mjs) | Measured with a monotonic clock after clean seed shutdown. Guards plus encrypted archive round trip took 1,049 ms. Through restored writer validation and shutdown took 1,643 ms inclusive. Seed and restore succeeded. Independent host loss, PITR, replication and external settlement are unmeasured. | PASS |
| 15:28:15 | R18 · independent exact calculation | Python fractions with half-even cash rounding matched all six transfer pairs below, two cash ties, fractional charge, shortfall, threshold tax, series cost, grant expiry, reset, contributions, availability and both demand totals. | PASS |
| This run | R19 · Redis 7.2.17 mirror | Matching binaries unavailable in the prepared local environment. Repeat the optional Unix-socket exercise from the runbook when available. R13 uses a memory substitute. | BLOCKED |
| This run | R20 · hosted quality gate and Helsinki | No hosted scanner or dispatch requested. [Earlier review](../p09-evidence.md#pr-10-merge-verification) reported 69 SQL literal findings and a visibility hold. Reassess the target and obtain required owner action before external delivery. | NOT RUN |

## Additional same-account experiments

**Codex · 2026-12-28 UTC.** These are extra test-harness observations outside standard CI. A second disposable copy used the same SHA and frozen package graph. Product sources, migrations and contracts were unchanged. No customer identifiers or receipts were retained. Use [the isolated launcher](../../../tools/isolated.mjs) and a fresh socket for each repetition. Each procedure started after applying all 30 migrations to an empty cluster.

| UTC | Probe | Observed | Verdict |
| --- | --- | --- | --- |
| 15:23:31–36 | T01 · first clock selection | A January 2026 call was denied. That test clock precedes the December 2026 [fixture publication](../../../tests/fixtures/deployments.ts). The [live projection](../../../apps/api/src/publication/release.ts) refuses it. This setup cannot test a successful call. | BLOCKED |
| 15:23:50–52 | T02 · valid month-end | Repeated January 31, 2027 at 09:00 UTC with purchase one second later. Ten paid combinations retained one prior Free call and started one term with next boundary February 28, 2027 or January 31, 2028 at 09:00:01 UTC. One subsequent paid call each. | PASS |
| 15:26:12–14 | T03 · joined adapters | Ten accounts through private account API, approval, gateway, billing, device read, staff read, second call and revoke. Both plan and renewal matched. | PASS |
| 15:26:54–56 | T04 · matrix setup | Initial label used only plan and term. First ten passed, next fixture correctly refused a duplicate staff resource label. Added locale and issuer to synthetic label and restarted on a fresh store. | BLOCKED |
| 15:27:10–17 | T05 · 60 combinations | All 60 completed. 120 successful sends, 60 original sales, zero extra sends on duplicate, stale-plan or revoked-device requests. Matching customer and staff histories. No unresolved attempt in the final read. | PASS |

### Reproduce T05

1. Run [isolatedDatabase](../../../tools/isolated.mjs) with the pinned Bun, `--no-env-file --no-install` and the [environment guard](../../../tests/environment.ts). Use the [ledger wiring](../../../tests/ledger.ts) for connections, test clock and memory mirror. Use the [staff directory](../../../tests/fixtures/staff.ts) with a synthetic owner. Loop over GitHub, Google and local email verification, EN and TR, each paid plan, and 1 and 12 months. Use a fresh identity per cell. Scope the staff resource label by all four dimensions.
2. Use [lab](../../../tests/fixtures/identity.ts) with ledger enabled, its simulated issuer or captured local verification, and the returned authenticated customer context. Require the initial Free state, selected language and no first success. Start a pilot-2 device using the [local terminal procedure](../../../tests/devices.ts). Advance only the synthetic poll due time as that test does. Check pending, review, approve and poll. Require one visible connection.
3. Reuse the [gateway fixture](../../../tests/gateway.ts) setup at lines 73–216 in a temporary test. Make setup available to the test, seed the scoped gateway, account and receipts roles against the existing member using [the fixture pattern](../../../tests/fixtures/ledger.ts), omit its second term opening and use the approved device for the host. Use the current local UTC clock, source 101, policy 102, synthetic rate 1 and the fixture's memory transport. Run one included stream. Replay the operation. Require one success, one denial, one Free row, no payment, first success visible and a five-hour reset from the included send.
4. Bind [checkout](../../../apps/api/src/checkout/service.ts) only to that owner, with the [memory rail](../../../tests/fixtures/rail.ts) and zero test tax. Through the account API save a German business profile and synthetic payment method, preview and confirm in USD. Compare the five illustrative monthly amounts from [checkPlan](../../../tests/checkout.ts) and ten monthly amounts for annual prepayment. Poll before confirmation by the rail. Require pending and Free. Apply a synthetic success and poll twice. Require one handoff and one matching paid order. Inspect the account period, [staff subscription](../../../tests/management.ts) and approved device limits. Match plan and sequence, customer renewal to staff term end, and zero monthly usage before the next call.
5. Explicitly repair the local gateway mirror using the same scoped writer after the term change. This is fixture coordination. The test does not prove autonomous cache propagation. A stale Free request must be denied. A fresh paid request must succeed. Read the customer activity API for the UTC day and repeat with a stale sequence, expecting 409. One known input and output token appear only in detail. Expect two requests with the original classifications. Compare [staff timeline](../../../apps/api/src/access/operations.ts), including the prior Free cost row unchanged, one matching payment and sales cents, paid plan and no open attempt. Revoke all devices. Require limits refusal and no new dispatch.
6. These are in-process service journeys. They do not exercise an installed CLI, real provider, actual merchant, delivery, customer-driven switching between clients or selectable production inventory. The other branches of J01–05, J08 and J18 are in the domain records. T02–T04 are earlier attempts, excluded from T05 counts.

## Scheduler rehearsal

**L01 · 2026-12-28T15:21:55Z–15:21:56Z · Codex.** A standalone Bun fixture called the real [scheduler](../../../apps/gateway/src/schedule.ts) and five [in-process stream labs](../../../tests/fixtures/lab.ts). Each lab has 64 slots. Two logical paths A and B used one coordinator. Draining a path before offers simulated its absence. Explicit requests to it were unavailable. Each path had synthetic limits of 300 streams, 600 starts per minute and 6,000 units per minute with ten units per request. One shared deployment, no external destination. No automatic route failover was exercised.

Build a round-robin offer list by taking one request per account per round until the configured normal or peak count is exhausted, for 30 One, 40 Plus, 20 Pro, 8 Ultra and 2 Max. Cycle the five request classes. Select successive batches cyclically, split over available paths. For each size acquire all slots before starting, rotate across the five labs, require all streams active together, advance a virtual clock 30 seconds, consume both parts of every stream and close. Repeat 60 times. Compare starts, replies, active count, queued, cancelled and busy results. For overload use one batch, deployment limit 40, abort every waiter before starting any accepted request.

| Mode | Paths run separately | 50 / 150 / 300 successful per path configuration over 60 rounds | Overload offered → started / queued then cancelled / busy | Verdict |
| --- | --- | --- | --- | --- |
| Normal | A+B, A, B | 3,000 / 9,000 / 18,000 each | 720 → 40 / 512 / 168 each | PASS |
| Peak | A+B, A, B | 3,000 / 9,000 / 18,000 each | 1,760 → 40 / 512 / 1,208 each | PASS |

The 18 ordinary runs completed 180,000 synthetic streams without a waiter or missing reply. All six overload runs accounted for every offer and drained to zero. This verifies scheduling and bounded queues with artificial limits. No wall-clock throughput, provider capacity, p95 latency, ledger posting, failover, sustained resource headroom, real cost or production cap follows from this experiment. Apply [the complete thresholds](../../runbooks/production-readiness.md#qualification-thresholds) to real qualification.

## Arithmetic cross-checks

R18 used paid value divided by term months times the sum of full unused months and the smaller residual time or monthly-rights fraction. Round once at the final display or cash boundary. At 24/30 and 90% left on $20 the result is $16 transferable and $34 due. At 70% left it is $14 and $36. At 23/30 and 90% left it is $15.33 and $34.67. Eleven unused months plus 24/30 of a $200 annual term yield $196.67 and $303.33 on a $500 target. Half time and 80% of $16 yield $8 and $42. At 90% time and 60% usage left on $20 the smaller amount is $12, leaving $38 due on a $50 target.

Half-even gives $10.00 and $10.02 for $10.005 and $10.015. A $0.12 per million unit rate at 2.4× implies 28.8 client micro-cents per unit. A $5 load with 20% tax consumes $6. Three $0.0001 attempts plus $0.0297 elsewhere reach $0.03. An included 13:55 start resets at 18:55. $16 less $1 and $6 yields $9, then $7 after a $2 refund. The $2,500 exercise yields $900 after expenses. Five overlapping minutes produce 45 route minutes. A 30-day 99.9% budget is 2,592 seconds. See [commerce](commerce.md) and [gateway](gateway.md) for separate implementation checks.

## Merchant boundary

**T06 · 2026-12-28T15:30:39Z–15:30:40Z · Codex · PASS for safe refusal.** Full campaign purchase through the selected merchant remains blocked. On a fresh database with migrations 001–030, use [the checkout fixture](../../../tests/checkout.ts), one combinable [discount and grant](../../../tests/fixtures/campaigns.ts) and a new monthly Plus buyer on 2027-01-31 at 09:00 UTC. Preview each benefit alone, then both. Compare each validated quote with product selection in a separate [Dodo fixture](../../../tests/fixtures/dodo.ts) for the same scope and instant. Surround the checks with unpromoted control quotes. Do not confirm a purchase.

| Quote | Preview total | Product selection |
| --- | --- | --- |
| No benefits, before and after | Ordinary Plus price | Mapped |
| Discount alone | $16 | Refused |
| Credit attached to subscription | $20 | Refused |
| Discount and credit | $16 | Refused |

No order was sent, no Dodo creation and no payment history entry. This reproduces the explicit [merchant guard](../../../apps/api/src/checkout/dodo/protocol.ts) at line 88. The independent standalone grant and the synthetic combined campaign path have separate results in [commerce](commerce.md). Never silently substitute full price. P06-01 and P09-03 need approved net-charge handling and replay, refund and settlement evidence before an actual campaign sale.
