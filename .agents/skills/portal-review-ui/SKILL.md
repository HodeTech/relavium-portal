---
name: portal-review-ui
description: Evaluate a Portal or admin journey for customer comprehension, English and Turkish localization, accessibility and financial consent.
---

# Portal review ui

Start with the applicable [journey](../../../docs/product-scope.md) and [presentation rules](../../../docs/standards/frontend-and-localization.md). Identify the owner, current plan, available actions and state after a failed action.

Review the same journey in both languages, with a narrow display and keyboard-only navigation. Verify the rendered workspace identity against the intended origin even when the two applications share components. Check focus after dialogs, spoken errors, incomplete loading, delayed confirmation, stale sessions and a changed billing owner. For price screens compare a German billing country with Turkish language and a TRY override. Keep the USD charge unchanged.

Compare [spending preferences](../../../docs/reference/service-contracts.md#spending-permissions) before and after a change on another device. Inspect a disabled optional cap, zero headroom, revoked backup and stale response. For a Free model outside the included list, compare [the picker](../../../apps/portal/src/models.tsx) to the effective spending state before and after opt-in. Cover sufficient funds, depletion, a daily block and revocation. Hold reads across expiry and on both sides of a change in another tab. Deliver the older response last. A stale or missing view must not promise a future prompt or imply permission to spend.

For [F14](../../../docs/roadmap/verification.md#f14-refund-withdrawal) verify one case from both entry points, keep and withdraw actions, an explicit consequence preview and a separate payment confirmation. Check exchange-rate help on a subscription and a top-up before and after the refund decision and during withdrawal. Use USD alone and a real purchase view in the isolated fixture as controls. Race approval against withdrawal. Confirm the stale view refreshes and payment failure leaves the restored plan active.

For [F17](../../../docs/roadmap/verification.md#f17-included-dispatch) compare an absent, idle, active, exhausted and uncertain clock in Portal and CLI. Check first success on purchased funds with no timer and a failed included send with a timer. Verify localized labels and that zero used differs from no remaining allowance.

With an unfinished form, cancel a task or account switch, then accept Back and use Forward. Verify the original inputs, destination, focus and absence of a read for a cancelled target. Change the reason or grants during review. Deliver a background refresh after focus has moved and check that it neither takes focus nor revives a stale approval. Test both setup orders when prerequisites move a form. Resize text while help is open. With two unsent forms, cancel the decision that would replace the other draft. Lose both an order lookup and its fallback read, then restore connectivity without losing the original retry.

For editable prices compare a nonstandard annual discount and zero savings from the editor through the final payment dialog. Change language while a decimal billing draft is open in an authenticated session. Check both separators, cancel navigation and verify the draft survives. A change in payment authority must invalidate an open consent.

For a submitted message or decision, interrupt before receipt and after commit. Compare a read-only status check with a retry that can still apply. Remove access, open a second account and restore access. Verify the original actor, resource and operation, at most one effect, and no cross-account details. Recheck the amount at the writer when an outstanding hold changes after review.

Compare what is displayed before confirmation with entitlement, invoice and CLI result. A disabled button is insufficient evidence of denial. Report location, locale, state, observed outcome and concrete acceptance case. Label mock or design evidence separately from a running UI.
