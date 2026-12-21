# Operational measures

**Product Phase 2 · Build Phase 5 · 2026-12-21 · Design baseline**

## Observation boundaries

Use fixed UTC observation intervals and record probe origin, sample coverage and applicable release. Pilot measurement details still require approval. Until the method is accepted, label the result provisional. No customer agreement follows from an internal objective.

| Measure | Count and scope | Action |
| --- | --- | --- |
| Gateway availability | Duration of gateway unavailability over the chosen observation window | Compare with the [internal goal](../analysis/private/product-decisions.md#73-managed-inference-gateway-availability-target). Exclude isolated upstream failures. Track missing observations. |
| End-to-end route availability | Union of gateway and affected deployment interruption intervals | Compare affected routes separately. Overlap is counted once per route. |
| Queue delay and rejection | Enqueue to admission or terminal refusal by request class | Distinguish quota, queue timeout, user cancellation and upstream capacity. |
| First token and completion | Dispatch to first useful output and terminal result | Include sample count, failure population and latency distribution. |
| Exposure and drift | Authorized holds, unresolved amounts, age and differences by provider, currency and revision | Escalate unexplained differences. A provider aggregate cannot prove a particular customer debit. |
| Release agreement | Candidate age, approval age, last successful comparison, release equality and safety overrides | Interrupt affected new access when permission is uncertain. |
| Free spending | Actual and forecast monthly included Free costs | Alert administrators. Never close enrollment or restrict eligible Free calls on portfolio thresholds. |
| Payment lag | Pending orders by age, duplicated deliveries and unmatched receipts | Reconcile status before another charge. |

**Worked example.** With 43,200 measured minutes, 10 gateway minutes lost give 99.977% availability. A separate 40-minute provider incident gives that route 50 minutes lost, or 99.884%. Five minutes of overlap reduce route downtime to 45 minutes. Gateway downtime remains 10 minutes. See [question 74](../analysis/private/product-decisions.md#74-model-provider-outages).

## External health and operating cost

Use the [UptimeFinch profile](uptimefinch.md) for signal ownership, export boundaries and the difference between public impact and internal instrumentation. Compare the same UTC intervals, release and route map. Report sample coverage beside availability. Missing samples must not inflate success. See the [test vectors](../roadmap/verification.md#uptimefinch-acceptance).

Routine probes must avoid real inference, payments and customer data. Prefer independent readiness checks and aggregated production outcomes. Any low-traffic model test requires separate authorization, a dedicated synthetic identity, cost cap, rate limit and stop condition. Keep test results identifiable and separate from user traffic, customer allowances and the Free alert. Stop synthetic calls when cost or permission is uncertain. See the [cost examples](../pilot-launch-review.md#uptimefinch).

## Capacity and recovery

The [capacity study](../pilot-launch-review.md#işletme-ve-kabul-planı) provides experiment inputs. At 300 steady streams lasting 30 seconds on average, plan for 600 requests per minute before retries. Compare per-deployment input and output quotas, measured queue tails and admission at normal and peak plan mix. A measurement at 300 simultaneous streams gives no guarantee for 300 organizations or seats.

Track recovery time from loss to verified readiness and recovery point from latest committed evidence to latest restored state. Preserve unresolved commitments outside those timing measures. Use the [recovery procedure](../runbooks/recovery.md).

## Isolated observation profile

[Local implementation](../../packages/operations/src/index.ts) for P01-06. Use only synthetic data and the single series in [pilot-1](pilot-1.json). The service factories expose `GET /health/ready`. The readiness handler returns only a no-store boolean marker. The separate `/version` handler reports the contract revision. Start unavailable. The owner supplies a background check of current local admission capability every five seconds. Measure freshness and probe duration on a monotonic clock. A false result, exception, invalid or reversed clock, 250 ms timeout or snapshot age of 15 seconds makes the service unavailable until the next positive refresh. Keep at most one unresolved check. Restart a wedged monitor under supervision. The handler reads memory and never waits for the check, an account or a supplier. Before exposure, qualify monitor origins, rate limits, actual control state and the proxy against a broken stream.

Record finalized physical attempts once under the internal scope, operation and attempt tuple in the minute containing the terminal observation. The source owns terminal selection, stable timestamps, and distinguishing a replacement from reconnect. Track local capacity refusal count and delay separately from route results. Keep queue milliseconds through admission or refusal distinct from dispatch to first useful output. Supply the latter only when observed, including interrupted streams. Keep counts and nearest-rank p50 and p95 locally. Supply oldest pending reservation and unmatched payment ages in milliseconds and a release disagreement flag at close. Reconcile against source records independently. Limit collection to 10,000 attempts and 10,000 capacity refusals per series per minute. Conflicting duplicates, invalid samples or overflow of either limit make the bucket incomplete. Count lost refusals separately. Retain only the local aggregates after closing.

The [private composition](../../tests/fixtures/observed.ts) drives readiness and closes minutes under a controlled clock. A separate worker tick drives delivery. Route by terminal time while two adjacent minutes are open. Mark both incomplete on conflicting identity across those minutes. The local `rejected` counter includes malformed, conflicting, over-limit and sealed-interval arrivals. An identical replay in an open minute changes no counters. Count each lost refusal at rejection, including those in minutes later discarded. Invalid private gauges appear as unavailable and flag both owners without stopping readiness or traffic collection.

Mark the first minute incomplete at every startup, even at a UTC boundary, since the worker cannot verify continuity after volatile loss. When a delayed close skips one or more minutes, report the number missed and mark the next open minute incomplete even if it already has samples. Count any discarded attempts and refusals as rejected. Track the last valid UTC reading across ingestion, close, tick and delivery completion. Defer closing a minute until that time is reached again. The close and its enqueue share a single validated reading.

| Signal in one closed minute | Local owner and response | Clear condition |
| --- | --- | --- |
| Complete with 20 or more eligible attempts | Gateway checks degraded at 5% failures and down at 80%. Below 5% is operational. Inspect timings and failures separately. | Fresh qualified operational minute and verified route |
| Incomplete or below 20 eligible | Unknown. Gateway investigates measurement loss, local saturation or any sparse failure. Zero proves collection only. Flag missing minutes independently. | Fresh complete qualified observations |
| Oldest pending payment or reservation at least five minutes | Reconciliation checks the order or attempt before further action. Keep unknown exposure pending. | Verified backlog under threshold |
| Release comparison differs | Publication owner verifies current approval, map and deployed revision. Withhold uncertain access. | Fresh agreement and reauthorization |
| First new lost export or unready ingress | Operations investigates coverage, restarts a stuck worker or rolls back. Use [incident response](../runbooks/incident-response.md). | Fresh independent checks and observed delivery |

These are provisional local routing rules. No paging or public evaluation is enabled. Preserve separate gateway and route downtime and unknown coverage. A confirmed outage overrides missing evidence on the other required input for its route. Retain the direct gap counts. Treat the [UptimeFinch draft](uptimefinch.md) as a separate consumer. Never infer customer spend from a signal.

Only the fixed counter projection crosses the in-memory worker boundary. Reject unknown keys. Never forward input bodies, private references, exception text, raw labels, individual timings or account data. Keep local loss counters. The worker admits 60 entries for at most 60 seconds each, sends at most twice per second, waits up to 200 ms, and makes at most three attempts with delays of two and five seconds. Drop individual permanent refusals, including 409 and 413, and count the loss. A blocked sink occupies at most one send. Stop on saturation for the new observation. Restart with an explicit coverage gap after volatile loss. Use the [local receiver](../../tests/fixtures/receiver.ts) for object-level replay, grant, mapping and receipt-time checks. No HTTP parser, credential, real storage or reader exists in this fixture.

An invalid or reversed UTC clock suspends sending and expiry until it reaches the last valid reading. Reject new entries during that gap and count their loss. Treat an acknowledgement without a reliable completion time as uncertain. Retry with the original event ID within the same attempt and expiry limits. Admit and send observations through exactly 24 hours from the start of their minute.

For 429 and 5xx responses, apply the retry delay to the entire queue even if the refused event expires. Use the normal two- or five-second delay when the receiver omits `retryAfterSeconds`. A supplied delay must be an integer from 0 through 86,400 seconds and can only extend that wait.

Pause the whole export for authentication (401), scope (403), incompatible reader (422) or an invalid or excessive retry delay (429 or 5xx). The private status reports only the reason code and counters. The writer already validates the single series, so treat an ambiguous 422 as a possible map or version rollback. Preserve queued observations within the original expiry and attempt limits. Keep counting expiry and overflow while paused. Restore a compatible pair, reverting the writer first, reconcile eligible intervals, then explicitly call `resume` with the reported reason. Never regenerate missing events by replaying user traffic.

The [correction audit](../../packages/database/migrations/003-audit.sql) projects committed privileged corrections directly from append-only postings. A scoped, non-superuser audit login reviews corrections under `p_audit` using the security-invoker view. The fixture superuser provisions these logins. Trace `scope`, `actor` (the service principal), `posted_at`, `operation`, `action`, `reason`, `target`, `result` and `outcome` through the original posting. Retried effects have one record. Rollback cannot leave a success record. Ordinary services and the correction role have no audit view access. Keep denial evidence in the isolated checks. Bind individual operators, independently retained denied attempts and review access before introducing a real staff surface.
