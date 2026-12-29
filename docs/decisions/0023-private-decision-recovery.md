# Portal ADR-0023 — Keep a private financial receipt separate from a retry

**2026-12-29 · Accepted for isolated Portal P07 and P08.** Portal engineering (Codex), under the owner's delegated decision authority for the [experience review](../roadmap/ux-2026-12-29/actions.md). The [isolation decision](0007-isolated-development.md), [financial lifecycle](0020-isolated-lifecycle.md) and [staff authority](0021-isolated-operations.md) still apply.

## Context

[AD-01 and AD-02](../roadmap/ux-2026-12-29/admin.md#ad-01--p1--retain-the-original-financial-decision) show two distinct interruptions. An operator may have sent a decision and lost the reply, or the first request may never have reached its writer. Closing a form cannot distinguish these cases. Replaying even an idempotent decision can perform the action for the first time.

## Decision

Add a private [receipt read](../reference/commerce.md#private-decision-receipt) for the staff financial desk. Bind every result to the current authorized actor, resource, action kind and original decision. Never read through a path that performs billing maintenance. Absence of a receipt is an unknown result. A different operation, policy revision or denial of access cannot prove that an earlier decision failed.

Keep submitted intents in memory above task panels. Retry only after an explicit choice describing the original effect and using the same identity. On expiry hide private data pending authentication. On explicit sign-out or actor replacement discard private state. Grant loss hides the affected detail and prevents replay. Customer and staff messages, management commands and campaign changes keep their existing authorized same-intent recovery protocols. A status label must never initiate such a write.

Keep only an opaque financial recovery marker in tab storage, scoped to the originating operator and resource. Exclude message bodies, typed references, amounts, orders, personal labels, credentials and payment information. Ignore browser state as evidence of success or authority. Recheck access and the receipt after reload. If the original payload is lost, direct the operator to reconcile the original ID before a new decision. Do not reconstruct a financial instruction from storage. Use only allowlisted destination names in browser navigation. Keep detail and draft state out of history and URLs.

## Consequences and alternatives

An automatic retry can apply a decision without renewed intent. A component-only reminder disappears on reload. Persisting full forms would expose private data. The additional read uses the existing scoped journal and a separate authenticated projection. It adds a round trip only on recovery. A lost marker or missing original payload can require manual reconciliation. This design supplies no cross-device pending queue.

Deploy the optional reader before enabling the corresponding private browser. Unknown requests on an older service fail closed. Existing commands, stored decisions and their consumers keep their shape. Roll back the UI first, stop new submissions and reconcile unresolved IDs with the compatible reader before reverting the reader. No change to database history, public API, financial terms or delivery authority. Revisit the recovery boundary before a connected staff environment.
