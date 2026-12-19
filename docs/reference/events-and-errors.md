# Events, retries and errors

**Product Phase 2 · Build Phase 5 · 2026-12-19 · Design baseline**

## Event identity

For each durable effect retain a stable event reference, producer, contract revision, operation, original object and version, scoped owner, occurrence and receipt times, causal reference and sanitized outcome. Include a separate attempt reference when relevant. Use an allowlist of fields for each audience. Public projection events carry no account information.

| Effect | Delivery rule | Proof |
| --- | --- | --- |
| Device connected or revoked | Notify once per state transition. Recheck active state on use. | Device and access result agree. |
| Release published or withdrawn | Revision notice prompts readback. Recover missed notices by comparison. | Stale delivery cannot restore a withdrawal. |
| Usage finalized or corrected | Apply once by operation, attempt and posting purpose. Corrections reference the original. | Counts, remaining rights and internal cost reconcile. |
| Refund case decided or withdrawn | Commit one final outcome per case revision. Keep withdrawal, staff decision, payout and later purchase distinct. Notify from committed state. | A late approval after withdrawal cannot pay out. A late withdrawal after approval cannot restore service. |
| Included window opened | Correlate the qualifying send, term and interval. Consumers refresh the current authorized account state. | Duplicate or out-of-order delivery cannot move a reset or revive an expired interval. |
| Payment state changed | Deduplicate provider event and economic effect independently. | Multiple event IDs for one payment cannot activate twice. |
| Spending preference changed | Publish only the scoped revision and control reference. Refresh [effective permission](service-contracts.md#spending-permissions) before a side effect, even if notification fails. | Delayed, reversed or duplicate events cannot reinstate consent or reset caps. |
| Entitlement or permission changed | Invalidate scoped views, retain previous history. | New work uses current policy. |
| Customer message due | Recheck current delivery consent and relevance. | A cancelled renewal emits no reminder. Internal notes remain private. |

## Failure vocabulary for contract review

| Condition | Caller action | May work repeat? |
| --- | --- | --- |
| Session expired or scope revoked | Reconnect or select an authorized owner | Only after fresh authority and status check |
| Stale offer, quote or policy | Refresh and explain differences | Reconfirm changed financial terms |
| Queue timeout or proven cancellation before dispatch | Report wait or cancellation | New authorized operation within policy |
| Insufficient rights | Show funding source, relevant reset and applicable choices | Only after rights change or explicit selection |
| Provider outcome unknown | Retain the original operation reference | Status check only |
| Processor result pending | Show pending order and reconcile | Never request a duplicate purchase |
| Incompatible version | Offer supported update or local recovery | No unreviewed downgrade |
| Internal failure | Show safe localized message with opaque reference | Only when the service can prove replay safety |

Concrete codes and protocol envelopes belong to the reviewed P01-03 contract. Include actionable context and avoid upstream exception text. A retry delay conveys scheduling information only. Use [service contracts](service-contracts.md) and [event standards](../standards/api-and-events.md).
