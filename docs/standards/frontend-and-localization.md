# Customer and staff interfaces

**Product Phase 2 · Build Phase 5 · 2026-12-19 · Design baseline**

## Design around the next decision

- Before the first successful Managed call default to the setup guide. Keep every other menu available. After success use the account dashboard. Test both states across browser and CLI sessions.
- Show the current owner and plan before any purchase or change. Distinguish loading, empty, pending, unavailable, stale, denied and settled states. A confirmation page reads the server result. A redirect alone grants no benefit.
- Show applicable window percentages, reset instants and the next eligible funding action. Keep grant sources distinct. Token counts belong only in request details when known. Never expose provider cost or margin in a customer view.
- For [F17](../reference/money-and-entitlements.md#five-hour-boundary), show an unopened applicable interval as 0% used and “Starts with your first included request” or “İlk paket içi kullanımınızda başlayacak”. After expiry show “Starts with your next included request” or “Sonraki paket içi kullanımınızda başlayacak”. Use a countdown only for a known reset. Do not present unavailable data as 0% or show absent limits.
- For [F14](../reference/commerce.md#subscription-refund-review), display the frozen amount, paused actions, resulting plan and estimated next price. Offer “Keep refund request” or “İade talebimi koru” and “Withdraw refund request” or “İade talebimi geri çek”. Confirm withdrawal independently and explain that the restored plan remains if payment fails. Require a fresh price and separate payment confirmation. Announce a concurrent decision and refresh both entry points.
- On payment, plan, consent or privileged changes, preview the affected owner, current and proposed terms, amount, effective date, renewal and cancellation implications. Reconfirm a changed quote. Present safe pending recovery after interruption. A control described as a status check can only read. When an explicit retry can perform the original action for the first time, name that effect, the intended target and the visibility of a message. Preserve the [submitted identity](../decisions/0023-private-decision-recovery.md) through task changes. Never replay a command when mounting a view.
- In admin, separate pending technical evidence from released values. Show the source revision and material diff. Require a reason for financial or access interventions. Recheck authority on submission.

## Accessibility and languages

English is the initial customer language. Provide Turkish throughout customer pages and automated customer mail. Store language separately from billing country, preferred estimate currency and time zone. Render full localized messages with plural and date rules. Check long translated labels, daylight changes, financial rounding and local decimal separators.

Keep the USD amount authoritative. Label the local amount as approximate before interaction. Use the [approved explanation](../analysis/private/product-decisions.md#119-checkout-currency) with keyboard, touch and pointer access. Retain a customer's chosen currency over suggestions. An unavailable quote must not obscure the charge.

Require semantic headings and labels, visible focus, keyboard-complete dialogs, announced async outcomes, comprehensible errors and status cues beyond color. Verify narrow screens, zoom, return focus after closing, and a readable alternative to chart-only data. Avoid repeated announcements for each streamed token. Test disabled actions and recovery with a screen reader.

## Campaign decisions

Label staff date inputs and summaries in UTC. Preserve milliseconds on unrelated edits. Show each plan's cut and the lowest contribution, with enough precision to distinguish zero from a loss. Localize counts and durations. Identify the exact invalid field, move focus to it and announce updated provisional results. A live edit must explain and confirm the pause. Recheck both grants before showing a pending live edit.

Keep a usage credit outside the price calculation. Show its separate lifetime, recipient, eligibility and the effect of confirmation in English and Turkish. An offer review reserves nothing. On changed terms, explain how to review again or continue at the ordinary price. Keep billing history accessible during an interrupted credit check.

## Customer workspace

The [customer shell](../../apps/portal/src/portal.tsx) owns navigation and page focus. Keep the account type, owner and plan visible before actions. The current rehearsal supports only personal accounts. Review the [organization navigation proposal](customer-workspaces.md) before introducing a scope switcher. On compact displays, use a modal menu with a close button and Escape. Selecting a destination moves focus to its heading. Closing without a selection returns focus to the trigger. Keep the device approval path directly reachable.

Use the [customer palette and layout](../../apps/portal/src/customer.css) for text, secondary text, interactive elements, surfaces, warnings and focus rings in both themes. The initial theme follows the device. Theme overrides last for the page lifetime. The language and display currency follow account preferences. Pair the [Portal mark](../../packages/ui/src/portal-mark.tsx) with the Relavium Access name. Keep decorative icons outside the reading order. Use [the design review](customer-portal-design.md) for the rationale, local font sources and comparison with other developer products.

Verify touch targets after a message appears or disappears. In particular, deny clipboard access on the installation command and immediately copy the login command. The second tap must reach the intended control. Repeat with a keyboard and enlarged text.

Keep current plan usage independent of report filters. Pair each remaining duration with a local reset timestamp. Show the local reporting period and label the model breakdown in requests. Keep the selected period, model and totals stable across chart types. Expose the selected time and counts to keyboard users. Distinguish repeated hours when clocks change. See the [usage study](customer-portal-design.md#usage-review-after-owner-feedback) for the boundaries of the sample.

Keep the [offline design fixture](../runbooks/development-environment.md#customer-design-preview) separate from account responses. A connected device, a successful request and a known allowance are independent observations. Report only what the current read supplies.
