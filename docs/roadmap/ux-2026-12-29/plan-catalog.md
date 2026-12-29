# Plan comparison, billing and approved terms

**29 December 2026 · Isolated personal pilot · Starting point 1d0997a**

Scope covers [P06-02 and P06-04](../p06-checkout.md), [P08-01, P08-05 and P08-06](../p08-operations.md) and the [private plan contract](../../decisions/0024-private-plan-catalog.md). Follow [entry review](../entry-review.md#isolated-development) and [commerce](../../reference/commerce.md). P00-08 is accepted. P00-07 is planned. Use synthetic accounts only.

## Implementation and review plan

1. Treat the paired UI and service changes as one delivery. Verify staff authority, approved release timing and customer isolation. Bind preview, payment, scheduled renewal, service limits and historical transfers to the applicable terms. Confirm old input handling, changed consent, replay, restoration and publication boundaries. Keep the selected cadence and filter through navigation.
2. Present each paid plan with comparable limits, precise annual savings, a per-month equivalent and the amount due up front. Distinguish first-month promotions, taxes, exchange estimates and purchased balances. Group billing by task and verify links, profile, methods, recharge, receipts and returns.
3. Exercise authenticated local journeys and inspect Turkish and English, small screens, enlarged text, keyboard and alternative themes. Review the committed changes twice with independent readers. Keep visual alternatives outside the shipping theme until the owner selects one.

## Delivery and independent review

Review the implementation range `1d0997a..0eb5641` on development. The local work is ready for owner review. Keep [integration and release work](../tracking.md#p00) open. The related [campaign work](../p09-campaigns.md) covers the effect of repricing on first-month discounts.

| Revision | Review and corrections |
| --- | --- |
| `30abf5d` | Paired the price and usage readers with the editor, comparison, billing and historical service terms. |
| `fea7f91` | The first independent review identified outdated campaign costs, an allowance rounding to zero, potential disagreement between a capture and the paid term, and customer form and renewal states. Bound the price review, rejected zero windows, compared settlement releases and corrected the affected UI paths. |
| `37fd68f` | A new review group checked checkout, admin, campaigns and customer flows. Rechecked the clock after the last lookup before submission. Removed the original catalog ceiling from discount eligibility, the fixed ten-month promise at consent and the silent loss of edited fields on navigation. The checkout reviewer reported the timing and unrelated-plan issues before the review session ended early. The coordinating review reproduced both paths in the isolated suite. |
| `0eb5641` | A new authenticated test caught a further draft reset. A language preference advances the member revision. Keep the unsaved value and close a stale consent. The test switches decimal separators twice. |

## Verification on 29 December 2026

Use only synthetic fixtures and the [isolated environment](../../runbooks/development-environment.md#isolation-check). Local observations refer to the code ending at `0eb5641`. Run the artifact checks again at the final documentation commit because the manifest includes HEAD and worktree state.

| Environment and check | Observation | Verdict |
| --- | --- | --- |
| Local lint, types and packaging | `pnpm lint`, `pnpm typecheck` and `pnpm build` completed for the paired workspaces. | PASS |
| Isolated stack, compatibility and storage | `pnpm test:stack`, `pnpm test` and `pnpm test:storage` checked readiness, prior artifacts, EN/TR previews, repeated corrections and restore. | PASS |
| Isolated financial services | `pnpm test:ledger` exercised actual approved terms in the [checkout tests](../../../tests/management.ts), the activation instant, unrelated releases, historical amounts, required reapproval, purchased limits, campaigns, lifecycle, concurrent use and restore. | PASS |
| Authenticated isolated accounts and staff | `pnpm test:accounts` checked migration lock refusal, restore, staff access changes, the plan editor, campaign review, Turkish and English checkout at 320 and 1180 CSS pixels, both hosted continuations, and four account and device journeys. | PASS |
| Local customer design sample | `node tools/customer-preview.mjs --check` and separate offline previews with synthetic data. The previews do not establish service authorization. | PASS |
| Chromium and WebKit offline review | 168 page layout checks across Plans and Billing, the four concepts and two original themes. No document overflow at 320, 390, 768, 1050 and 1500 CSS pixels or at 640 and 1280 with 200% root text. Checked cadence by keyboard, filter, preview, draft navigation, language change, receipt list and document. | PASS |
| Offline editor and customer comparison | Used the application editor and comparison components in a local demonstration. With USD 24 monthly, USD 288 annually showed no discount. USD 180 annually saved USD 108 of USD 288, or 37.5%. Both checkout previews used the annual total. | PASS |
| Firefox offline layout | The installed browser failed to open its isolated profile. Repeat on a compatible runner. | BLOCKED |
| Physical touch, spoken feedback and comprehension with customers | Complete with QA before candidate acceptance. | NOT RUN |
| Real processor, issuer, notification delivery, supported CLI and live operations | Await the relevant owners, P00-07 and integration inputs. No external calls, production rollout or connected acceptance. | NOT RUN |

## Repeat and handoff

1. Follow [the private protocol](../../reference/commerce.md#approved-private-prices). Stop local writers before applying [031](../../../packages/database/migrations/031-plan-catalog.sql) and [032](../../../packages/database/migrations/032-campaign-pricing.sql) in order after 030. Use matching customer, staff, checkout, worker and gateway builds. A zero-sized active or planned window requires correction before migration. Preserve stored approvals, orders, held benefits and journal rows when recovering.
2. Compare a paid tier before, at and after its approved UTC boundary. Reject the old unsubmitted quote. Capture a previously submitted one and verify the old amount, usage limits and receipt. Test the next renewal with a limit-only revision and require explicit approval. Verify a concurrent price change on another plan leaves a valid submission alone.
3. Use the [campaign regression](../../../tests/campaign-recovery.ts) to compare a USD 12 discount against a new USD 20 monthly price. At full usage the USD 8 charge leaves a loss of USD 2.50 against a USD 10 allowance and a USD 0.50 example fee. Require acknowledgement. Preserve the submitted charge if the price drops again.
4. In [the account journeys](../../../tools/accounts.mjs) compare a billing profile draft before and after cancelling navigation. Switch the language twice with a fractional recharge. A verified method or tax change invalidates a pending consent. Review the desktop and narrow journeys in both languages.

The [money](../../../.agents/skills/portal-review-money/SKILL.md) and [UI](../../../.agents/skills/portal-review-ui/SKILL.md) review procedures now include the missing boundary and draft checks. The [implementation entry](../../../.agents/skills/implement-task/SKILL.md) and [compatibility entry](../../../.agents/skills/portal-implement-task/SKILL.md) retain the same scope. An isolated simulation can run under P00-08. A vendor sandbox still waits for P00-07. This delivery left palette selection open. The owner subsequently chose [Midnight Blue and a matching light theme](customer-redesign.md#midnight-blue-and-light-theme).
