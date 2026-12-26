# P05 — Inference gateway and request safety

**Product Phase 2 · Build Phase 5 · Individual pilot · 2026-12-19**

[Roadmap](README.md) · [Status and evidence](tracking.md#p05) · [Verification](verification.md) · [Merged isolated delivery](p05-evidence.md#pr-5-merge-verification)

Only the selected model request travels through the Managed gateway. Enforce account, plan, model, operation, country, current permission and price checks on the server. Use synthetic and authorized test routes before any public release.

**Product decisions** [7–15 and 23](../analysis/private/product-decisions.md#715-and-23-individual-plans-and-usage-windows), [16–17](../analysis/private/product-decisions.md#1617-queues-and-throughput), [18–22](../analysis/private/product-decisions.md#1822-extra-usage-and-top-ups), [35](../analysis/private/product-decisions.md#35-model-access-for-included-free-usage), [36](../analysis/private/product-decisions.md#36-confirmation-for-models-outside-the-free-list), [37](../analysis/private/product-decisions.md#37-paid-fallback-for-free-accounts), [38](../analysis/private/product-decisions.md#38-spending-limit-for-paid-fallback), [73](../analysis/private/product-decisions.md#73-managed-inference-gateway-availability-target), [74](../analysis/private/product-decisions.md#74-model-provider-outages), [81](../analysis/private/product-decisions.md#81-paid-plans-in-the-public-pilot), [88](../analysis/private/product-decisions.md#88-pilot-managed-model-catalog), [103](../analysis/private/product-decisions.md#103-cli-options-at-an-included-limit), [105](../analysis/private/product-decisions.md#105-daily-spending-limit-for-extra-usage), [108](../analysis/private/product-decisions.md#108-sharing-an-individual-account).

**For this phase** [Private gateway decision](../decisions/0017-isolated-gateway.md) · [Request lifecycle](../architecture/request-lifecycle.md) · [Dispatch contract](../reference/inference.md) · [Operational measures](../reference/operations.md)

**[Isolated development](entry-review.md#isolated-development).** Use local upstreams only, dummy key references, fabricated usage and synthetic invoices. Record the P05-07 scripted host rehearsal separately from the installed CLI run. P00-07 and current per-route permission precede any actual provider binding, dispatch or joint staging run, including Free.

## Work and acceptance

Reproduce P05-01 with the [local safeguards](p01-evidence.md#safeguards-and-local-receiver) and [synthetic routes](p03-evidence.md#releases-and-readback). For P05-02 and P05-03, use the [merged P04 journal](p04-evidence.md#pr-4-merge-verification) and [hold recovery rules](../reference/usage-ledger.md#held-and-uncertain-work). Test expiry before dispatch separately from a lost reply after dispatch. The [P03 stream exercise](p03-evidence.md#releases-and-readback) covers offer withdrawal. The [PR 5 results](p05-evidence.md#pr-5-merge-verification) cover isolated admission, settlement and recovery. See the [client handoff](p05-evidence.md#client-handoff) for the missing installed run.

### P05-01 Isolate provider access

**Depends on** [P01-06](p01-foundation.md#p01-06-establish-observability-and-safeguards), [P03-03](p03-model-publication.md#p03-03-qualify-deployments-across-families).

Build gateway-only access to a KMS-backed vault with separate provider and region pools. Attach credentials only at dispatch. Support rotation and drain, bounded retries, cooldown for throttling and quarantine on authentication failure. Stay within contractual limits.

**Acceptance.** Rotate a key while streams run, isolate a revoked key and replay provider throttling. No credential appears in client payloads, admin pages, logs, jobs, payment records or alerts. Confirm approved destinations only.

### P05-02 Schedule work fairly

**Depends on** [P04-05](p04-usage-ledger.md#p04-05-reserve-and-settle-once), [P03-05](p03-model-publication.md#p03-05-apply-eligibility-and-recommendations), [P04-08](p04-usage-ledger.md#p04-08-contain-abnormal-daily-spending).

Apply per-account normal and peak concurrency across sessions, devices and agents, adapting admission to available request and token capacity. Prioritize interactive work with aging, bounded wait and cancellation. Reserve funds only when work is ready for dispatch. Evaluate [daily protection](../reference/money-and-entitlements.md#daily-protection) before sending. While R5-00 is open, keep the explicit P04 fixture isolated and compare [K6 candidates](verification.md#individual-pilot-policy-checks) without enforcement.

**Acceptance.** Exercise the approved 1/2, 3/10, 5/15, 10/20, 20/40 and 35/70 ranges and queue ceilings of 15, 30, 60, 120 and 300 seconds by request class. A load reduction preserves active work. Waiting and cancelled queue entries cost zero and never open an included window. Recheck the effective funding and interval before dispatch if a reservation spans expiry.

### P05-03 Stream and finish requests

**Depends on** [P05-01](p05-inference-gateway.md#p05-01-isolate-provider-access), [P05-02](p05-inference-gateway.md#p05-02-schedule-work-fairly).

Authenticate the device and billing owner. Revalidate the offer revision and spend basis, admit once, forward normal and streaming calls and propagate cancellation and deadlines. Capture final usage including cache and reasoning. Apply ADR-0150 hints only for a supported, authorized deployment with known write and read prices. Test explicit off, cold writes, warm reads, expiry and no hit with content-free cost evidence. Keep the engine, tool execution and run state on the client.

**Acceptance.** Exercise [F17](../reference/money-and-entitlements.md#five-hour-boundary) with 15 concurrent Pro requests at available peak capacity, a paid first call, an included retry after proven non-execution and an interrupted stream. Disconnect before response, during output and after settlement. Preserve the first included send instant and attribute late usage to its original interval. Record one result or a bounded provisional estimate. Reconnection cannot silently resubmit. Verify no request or completion bodies enter persistent jobs, logs or traces.

**UptimeFinch check.** Supply [UptimeFinch fixtures](../reference/uptimefinch.md#observation-and-disclosure) for queue delay, first useful output, generation rate, upstream throttling, timeout and interruption. One interrupted physical attempt followed by a status lookup yields one failed stream and no second dispatch.

### P05-04 Handle media and long-running jobs

**Depends on** [P05-03](p05-inference-gateway.md#p05-03-stream-and-finish-requests).

Admit only verified input and output combinations. Reserve by the correct per-modality units. Bind polling and cancellation to the original account and job. Pass bytes through to local storage. Keep provider costs for billed failures or cancellations even without completed media.

**Acceptance.** Exercise supported media, early rejection, restart and a billed cancelled job. Preserve the original request and separate actual provider cost from any customer remedy. No server media archive is created.

**UptimeFinch check.** Use separate aggregate classes for accepted and completed media jobs. A pending job cannot count as a completed result.

### P05-05 Constrain fallback and abuse response

**Depends on** [P05-03](p05-inference-gateway.md#p05-03-stream-and-finish-requests), [P04-06](p04-usage-ledger.md#p04-06-expose-account-limits-and-warnings).

Prefer eligible Free alternatives before an authorized paid fallback while included capacity remains. Record each physical attempt under the logical operation. Require definitive non-execution or a known safe terminal failure, recheck data class, route, price, caps and consent before another attempt. An unknown result allows status lookup and reconciliation only. Start both Extra Usage and paid fallback off. Require separate consent for each, sufficient purchased funds, remaining mandatory monthly fallback budget and any applicable daily cap. Charge only automatic paid alternatives against the fallback limit. Apply acceptable use review, targeted fraud controls, scoped suspension and global stop.

**Acceptance.** Revoke each applicable [spending permission](../reference/service-contracts.md#spending-permissions) in turn while queued, after reservation and before a replacement. Expect zero unauthorized spend. Prove a safe failure permits a distinct, freshly admitted attempt and preserves the first attempt’s cost. Exhaust the fallback limit, top up and verify the limit stays exhausted. A funded manual choice remains possible with Extra Usage enabled. Simulate a provider accepting a request before a timeout. Verify no second dispatch even with funded fallback enabled. Show the actual model and refuse a personal-key switch or unapproved data-region change. A stop can isolate an account or provider without touching BYOK.

### P05-06 Reconcile actual costs

**Depends on** [P05-04](p05-inference-gateway.md#p05-04-handle-media-and-long-running-jobs), [P05-05](p05-inference-gateway.md#p05-05-constrain-fallback-and-abuse-response), [P04-07](p04-usage-ledger.md#p04-07-track-free-costs-and-exceptions).

Compare usage, provider invoices and exports nightly by deployment, operation and rate revision. Revisit estimated streams, cache accounting, media, reservations with uncertain outcomes and provider delays. Escalate unexplained differences with references and correction history.

**Acceptance.** Replay a missing final frame, invoice rounding and aggregate-only evidence. Reconciliation is repeatable. No customer is charged for an unsubstantiated individual difference. Recovered balances reconcile to the original postings.

### P05-07 Prove the first Managed run

**Depends on** [P05-06](p05-inference-gateway.md#p05-06-reconcile-actual-costs), [P03-06](p03-model-publication.md#p03-06-compare-public-and-account-results), [R5-13](../../../Relavium/docs/roadmap/phases/phase-5-managed-inference.md#r5-13-qualify-the-integrated-cli).

Run the installed CLI with a clean Free account against the joint staging release. Capture the revision chain, device, approved model, final usage and CLI outcome against the ledger without content. Defer dashboard history comparison to P08-02 and P10-04. Repeat with an existing BYOK profile.

**Acceptance.** Demonstrate one local agent and workflow, one accounted call per dispatch, a safe refusal, an interrupted stream and a voluntary BYOK switch. The activity is an internal milestone only.

**UptimeFinch check.** Compare private attempt counts with the simulated UptimeFinch export, then disable the receiver and verify unchanged request, usage and BYOK behavior. Reserve integrated evidence for P10.

## Phase exit

Verify the complete Free path in isolation and repeat the installed client demonstration on approved joint staging. Confirm cost basis, cancellation behavior and privacy boundaries per route. Public traffic still waits for billing, support, operations and joint approval.
