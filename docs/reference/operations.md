# Operational measures

**Product Phase 2 · Build Phase 5 · 2026-12-19 · Design baseline**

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

Use the [StatusTide profile](statustide.md) for signal ownership, export boundaries and the difference between public impact and internal instrumentation. Compare the same UTC intervals, release and route map. Report sample coverage beside availability. Missing samples must not inflate success. See the [test vectors](../roadmap/verification.md#statustide-acceptance).

Routine probes must avoid real inference, payments and customer data. Prefer independent readiness checks and aggregated production outcomes. Any low-traffic model test requires separate authorization, a dedicated synthetic identity, cost cap, rate limit and stop condition. Keep test results identifiable and separate from user traffic, customer allowances and the Free alert. Stop synthetic calls when cost or permission is uncertain. See the [cost examples](../pilot-launch-review.md#statustide).

## Capacity and recovery

The [capacity study](../pilot-launch-review.md#işletme-ve-kabul-planı) provides experiment inputs. At 300 steady streams lasting 30 seconds on average, plan for 600 requests per minute before retries. Compare per-deployment input and output quotas, measured queue tails and admission at normal and peak plan mix. A measurement at 300 simultaneous streams gives no guarantee for 300 organizations or seats.

Track recovery time from loss to verified readiness and recovery point from latest committed evidence to latest restored state. Preserve unresolved commitments outside those timing measures. Use the [recovery procedure](../runbooks/recovery.md).
