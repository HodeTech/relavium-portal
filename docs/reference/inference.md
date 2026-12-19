# Dispatch, interruption and settlement

**Product Phase 2 · Build Phase 5 · 2026-12-19 · Design baseline**

## Identifiers and states

The operation identifies the customer's logical request in one billing context. Preserve it across reconnects. An attempt identifies one physical upstream submission, including its deployment, permission, price and provider reference. Record the association before dispatch. A changed credential cannot bypass the same replacement rules. Record actual dispatch time and funding source for the [F17 clock](money-and-entitlements.md#five-hour-boundary). A reservation or successful response alone cannot establish its start.

| State | Allowed effect | Recovery |
| --- | --- | --- |
| Waiting | Check queue time and priority. No spend or provider dispatch. | Cancel or expire free of charge. Revalidate authority at the front. |
| Reserved | Protect worst-case authorized exposure without starting a window. Record payer, windows, eligible sources, effective route and price. | Release on proven abort. A timer alone cannot prove non-dispatch. |
| Dispatching or active | Persist attempt identity and pass only approved content to the selected deployment. | Propagate cancellation and deadlines. Keep provider cost evidence even for billed failures. Bind included usage to the dispatch window through settlement. |
| Unknown | Keep exposure protected. Inform the host and reconcile. | Status lookup only. Never automatically retry or fall back while execution is uncertain. |
| Proven non-execution or safe failure | Require proof of non-execution or a documented terminal failure explicitly safe for replacement. | Resolve its costs. Only a policy-permitted replacement with renewed admission can start a new attempt. |
| Terminal failure without replacement authority | Retain evidence of the failure and resolve attributable costs. | Close the operation without fallback. |
| Settled | Apply final usage once and release unused hold. | Return the stored outcome to an authorized repeat. Append corrections with their own identities. |

Never replay a physical submission. A lookup or reconnect cannot dispatch. If evidence later proves non-execution or a replacement-safe terminal failure, reconcile the first attempt and release only unused exposure. A separate fallback decision can authorize a new attempt under the same operation, within the original wait and attempt limits. Recheck [current permissions](service-contracts.md#spending-permissions), price, remaining caps and holds. A timeout or a terminal label alone is insufficient. Retain cost for each billed attempt once and deduplicate each customer posting separately.

## Admission checklist

1. Recheck active device, selected owner, release, operation support and region. Enforce [queue rules](../analysis/private/product-decisions.md#1617-queues-and-throughput) across all devices. Do not extend the queue ceiling on retry.
2. Compare an enforceable customer amount or verified plan basis with local policy. A strict budget with no compatible price or cap refuses. Never disclose procurement cost. A host refusal cannot be waived by server funds.
3. Include input, highest permitted output, applicable context band, cache writes, reasoning, tools, media units and location. Do not count the same tokens twice. If a smaller output could fit, show the change before consent. Never silently add paid scope.
4. Confirm the durable request and protected reservation before dispatch. On partial failure stop, read back and reconcile. No assumed transaction spans coordination storage and the durable store.
5. On Free, automatic paid fallback follows [decisions 37–38](../analysis/private/product-decisions.md#37-paid-fallback-for-free-accounts). Manual paid selection has a separate rule. A failed route cannot bypass data class, user policy or limits.
6. Require a supported cache directive, consent and known applicable rates. Respect explicit off. Preserve measured reads and writes separately from ordinary input. Compare uncached, cold, warm and expired cases without storing content.

## Stream and job observations

Order acknowledgement, progress, usage and one terminal outcome. Never synthesize success from partial output. Keep an interrupted estimate visibly provisional until attributable evidence arrives. The host can retrieve state by authorized reference without replaying content. Async polling, cancellation and completion stay bound to the original operation. Local storage owns media output. A billed failure and a customer remedy are distinct facts.

See [host budget rules](../../../Relavium/docs/reference/shared-core/provider-and-model-resolution.md#budget-and-billing-admission), [financial semantics](money-and-entitlements.md) and [events](events-and-errors.md).
