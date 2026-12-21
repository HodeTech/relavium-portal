# Logging, performance and operations

**Product Phase 2 · Build Phase 5 · 2026-12-19 · Design baseline**

Use [measurement definitions](../reference/operations.md). For each service list the operation, safe outcome, owning team, saturation signal and response procedure. Keep availability, successful completion, customer entitlement denial and external provider failure distinct.

## Safe signals

Use an allowlist of timestamp, environment, service revision, operation class, duration, bounded reason, synthetic correlation reference and outcome. Keep request references out of metric labels. Exclude payloads, credentials, signed URLs, identity claims, exact customer identifiers and unrestricted exception strings. Check all exporters, proxies and failure paths. Use separate restricted accounting and privileged audit records for attributable evidence.

[UptimeFinch delivery](../reference/uptimefinch.md#asynchronous-delivery-proposal) requires a reviewed projection of approved aggregates. Never forward the internal telemetry stream. Only opaque mapping keys and bounded dimensions belong in the private exchange. Test exporter loss independently of request success. A public report cannot settle a pending operation.

## Performance evidence

Record workload, plan mix, request size, provider and environment limits, sample count, warm-up, latency distribution, queue abandonment and failure categories. Repeat when one gateway is unavailable. Separate capacity, elapsed time to first usable output, full response duration and cost per completed task. Check that a slow consumer cannot exhaust unrelated streams.

## Actionable alerts

Each alert names its observation window, owner, affected scope, intended initial action and clear condition. Review thresholds with operators before activation. Separate availability from upstream degradation, Free portfolio spending from personal allowances and unresolved settlements from final loss. An alert never grants permission to charge or switch funds. Follow [incident response](../runbooks/incident-response.md).
