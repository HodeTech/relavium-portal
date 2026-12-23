---
name: portal-review-gateway
description: Review Portal model admission, streaming, queued work, cache pricing, interrupted dispatch, media and fallback outcomes.
---

# Portal review gateway

Trace one [logical operation](../../../docs/reference/inference.md) across queue, hold, physical attempt, result and settlement. Identify where the provider could first accept the request. Check cancellation on each side of that point.

Test an exhausted window, unknown price under a strict cap, unauthorized data class, changed deployment, duplicate submission and timeout after acceptance. A status lookup must not dispatch a replacement. Require evidence of non-execution or a documented replacement-safe failure before a separate fallback decision. Verify distinct attempt IDs, new admission, current permission, valid rates and enough protected exposure. Retain prior costs once. Revoke consent before the new attempt and expect no dispatch.

Apply [F17](../../../docs/reference/money-and-entitlements.md#five-hour-boundary) to the effective funding source at send time. Verify a successful prepaid call, grant, promotion, paid fallback, BYOK, reservation or pre-send abort leaves an unopened clock idle. An included send opens it even if the response fails. Check one shared start under concurrent calls, exact expiry, an idle gap and attribution of late completion to the original interval.

Repeat a manual paid selection with a different paid alternative and no remaining automatic allowance. Require refusal of that switch. Advance time between committed intent and transport start. Recreate the dispatcher during an active stream and check that neither a second send nor an early capacity release occurs. Revoke the device before status or cancellation. Repeat a closed-day comparison after a late receipt at the exact cutoff and verify both the original snapshot and the later correction.

Pair each revocation test with an allowed request and check the denial reason under the new policy revision. Order the final authority check and transport invocation against a committed revocation. Poll during that handoff and confirm that control cannot close the attempt. Throw from a host progress callback and verify the receipt still settles once.

For unknown dispatch protect the hold and candidate time until evidence resolves delivery. Check reconnect without replay or a second debit. Compare Portal and CLI after a [paid term is restored](../../../docs/reference/commerce.md#subscription-refund-review).

Check measured cache writes and reads against a cold request. Cover missing usage, an interrupted stream and a billed cancelled job. Inspect the [review cases](../../../docs/roadmap/review-actions.md) for the corresponding evidence. Return a timeline with attempt count, safe customer outcome, pending exposure and missing tests.
