# API, stream and event standards

**Product Phase 2 · Build Phase 5 · 2026-12-19 · Design baseline**

Start with [service ownership](../reference/service-contracts.md). A reviewed interface names producers, readers, identity, version, authority, units, supported states, error behavior and the end of its compatibility window.

## Request processing

1. Bound input size and parse untrusted data, including webhook and job payloads. Validate fields and units used for money or permissions. Treat unrecognized behavior as unsupported.
2. Derive the principal and scope. Recheck access to every referenced object. A valid identifier alone conveys no right to it.
3. Reject stale or conflicting intent before a new irreversible effect. Persist the operation reference and intended result. Repeating the request must not double spending or revive revoked privileges.
4. Apply bounded timeouts and propagate caller cancellation. Distinguish queue refusal, confirmed provider rejection and unresolved dispatch. Never retry an ambiguous payment simply because the client timed out.
5. Return a stable reason and recovery action. No raw processor, database or model error should cross into the client.

## Delivery and compatibility

Keep committed domain changes and the intent to deliver them recoverable together. A consumer must tolerate duplicate delivery and missed ordering. Compare entity versions. Resolve a gap from authoritative state. Retried delivery preserves causal identity. Isolate persistent conflicts with enough sanitized evidence to decide the next action.

Additive fields are safe only when older readers still interpret the same behavior. Introduce compatible consumers before sending a new variant. Maintain old support through rollback. Test current and prior clients, partial rollout, absent optional fields, contradictory updates and a late event following withdrawal.

Use [events and errors](../reference/events-and-errors.md), [dispatch states](../reference/inference.md) and [contract review](../templates/contract-change.md).
