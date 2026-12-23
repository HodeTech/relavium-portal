# Dispatch, interruption and settlement

**Product Phase 2 · Build Phase 5 · 2026-12-23 · Design baseline and private profile**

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

## Private gateway profile

[ADR-0017](../decisions/0017-isolated-gateway.md) defines the Portal-only `gateway-1` [contract](../../packages/contracts/src/gateway.ts) and [examples](../../tests/gateway.ts). Only the isolated harness composes these services. Keep the existing pilot messages, static previews and public listeners unchanged. A future transport must negotiate its own supported version before use.

### Before sending

- The caller supplies a strict intent and a separate, transient byte array. Each synthetic byte represents one input unit. Accept text, streamed text and qualified text-to-image jobs with up to four output images and no tool or reasoning units. Bound input and each output chunk to 1 MiB, total forwarded output per transfer to 10 MiB and the request deadline to one hour. Reject extra fields, unsupported shapes and stale offers. Real tokenization, media inspection and provider-specific limits need route qualification.
- [Admission](../../apps/api/src/ledger/admission.ts) checks the paired device, personal scope, current term, plan and spending revision. A trusted profile supplies the operation series, active release, publication readback, country, data class, regional permission, feature proofs, availability and restrictions. A client cannot set them by submitting a matching label. A stale or disallowed primary stops selection. An unavailable primary can use only an eligible authorized alternative. Prefer an included choice before paid fallback. Omitting an available, compatible Free choice from the alternatives cannot enable automatic paid fallback. Never silently select an unlisted alternative. A different paid model always needs fallback authority on Free, even after a manual paid selection.
- One [scheduler](../../apps/gateway/src/schedule.ts) shares capacity across all fixture sessions. Enforce account, deployment and pool limits together. Reserve request and token capacity for preparation and count submissions for 60 seconds. Before admission, charge the larger of input size and 64 KiB against a transient body budget of 8 MiB per scope and 32 MiB overall. The queue admits up to 64 waiting entries per scope and 512 overall. Priority ages every five seconds. Report a wait reason and estimated delay. Declining capacity preserves active work. An expired queue entry cannot start a new attempt.
- [Dispatch](../../apps/gateway/src/dispatch.ts) takes a financial hold only after capacity is available. Commit intent, then hold the member, device and session locks through final authorization and synchronous transport invocation at the same synthetic clock instant. Release locks before awaiting the provider. A changed instant aborts before send. This deterministic fixture needs a qualified time and concurrency protocol before any distributed use. Open a [dummy vault capability](../../apps/gateway/src/custody.ts) only for the selected deployment in its pool at send. A missing or throwing resolver establishes local non-execution. A transport failure after handoff requires lookup. A new generation inherits the pool budget and established cooldown. Only the current generation may extend that delay, capped at 300 seconds. A late authentication failure can quarantine only its own generation.

### Host behavior and recovery

Report waiting, the attempted model and address on acknowledgement, progress, measured usage when available and one terminal event to a connected host. Each physical attempt has its own address. Expose customer amounts in tenths of a micro-USD. Pending paid exposure is an upper bound. Keep provider rates, control references and bytes out of durable host results. The five-minute cache hint requires explicit selection on measured chat routes. Price the highest applicable input class before sending. Count tools toward context. At settlement split inclusive input into ordinary input, cache writes and cache reads. Separate hidden reasoning from visible output. A transport reply must echo the attempt. A throwing host may interrupt delivery while the verified cost still settles.

Keep the operation before calling `run`. Save the attempt from the acknowledgement. After interruption or timeout call `status` with the original scope, operation and attempt. When the acknowledgement itself was lost, the private service can recover the current attempt by scope and operation for the original device. This recovery path does not relax [pilot-2 requirements](service-contracts.md#isolated-pilot-1). Use the complete address for `poll`, including cancellation. An active call uses its abort signal. Polling while it is active returns status. Polling a pending job checks the original upstream with a 30-second bound. Stage at most 10 MiB for one terminal response in memory. Discard provisional, cancelled, oversized or incomplete transfers. Forward only a verified successful result to the still-authorized device after settlement. A local timeout stops waiting. Do not start another control while the first still runs. Never promise playback or infer delivery from a settled bill.

Apply the [replacement rules](usage-ledger.md#held-and-uncertain-work) within the original call only. An unknown outcome keeps its hold. Status can repair expired unsent work. Use `empty` only for a new fixture. On `restart`, keep admission closed for at least 300 seconds and require the trusted supervisor to verify all scopes have drained before `resume`. A completed transport releases its slot even when billing remains unresolved. A newly constructed dispatcher on the same scheduler shares outstanding slots. Run the [daily comparison](../runbooks/reconciliation.md#private-gateway-comparison) separately. Observations and receiver availability confer no authority to send or settle.
