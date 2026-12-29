# Customer dashboard and task pages

**29 December 2026 · Codex · Private individual pilot · Starting revision d4e8b05**

Follow-up to the [first delivery](delivery.md) for [P08-01, P08-02, P08-04, P08-05 and P08-06](../p08-operations.md). The [entry decision](../entry-review.md#isolated-development) and [previous evidence](delivery.md) cover isolated inputs. Keep existing ownership, [presentation rules](../../standards/frontend-and-localization.md), [consent](../../reference/commerce.md) and command contracts. No new dependency, policy, integration, staff grant or schema is required.

## Design and verification plan

- Add Dashboard to the private customer shell. Keep first-run guidance until a successful Managed request and honor explicit device, spending and billing destinations. New visits then show plan and billing verification, actual windows, three distinct balances, device activity and a report shortcut. Never infer a running clock from success or a balance from a report.
- Keep limits independent of the period. Separate history from spending without losing the report, draft or direct links. Check stale views, empty periods, keyboard focus, retries and Back. Keep tokens in details.
- Help readers narrow the model list by capability and scope, compare applicable plan limits and reach billing tasks. Preserve quote changes, payment and refund confirmations, pending actions and recovery. A filter cannot change authority or initiate a purchase.
- Group device pairing and revocation, account preferences, support and privacy by user intent. Verify device identifiers, unsent messages, destructive actions, mobile menus, both languages and themes. The first durable effects remain existing explicit commands, including account preferences.
- Build and exercise isolated browser journeys, inspect desktop and small screens, review the diff and record any remaining gaps. The offline design example and authenticated rehearsal are separate evidence.

## Delivery and review

One customer interface change on `development` covers the shared shell, new dashboard, usage, models, device access, plans, billing, account, privacy, support and setup. [Customer design checks](../../standards/customer-portal-design.md) describe the current behavior. The earlier studies remain the baseline. The private account API, staff app, persisted history and release gates are unchanged.

| Revision | Review and correction | Recheck |
| --- | --- | --- |
| `3db16e1` | The new destination is available before first use. New visits default to Dashboard after first success. Browsing the dashboard does not load request history. | Exercise a first visit, explicit destinations, a returning visit and an unavailable snapshot. |
| `262e677` | Three independent reviewers checked the first implementation. Back could leave a hidden modal blocking spending. Hidden report reads could interfere with a saved preference. Other findings covered drafts, shortcut focus, plan choices and narrow layouts. | Open a request, go Back and Forward, save a monthly limit, then retry a failed report. Check the daily draft and the accessible day selector at enlarged text size. |
| `86485a8` | Three fresh reviewers checked the revised flows. Setup now defers to pending status and usage restrictions. An account refresh no longer refocuses a consumed shortcut. Model filters survive Back. Day selection, separate limit drafts and stable device pagination survive relevant reads. A changed revision discards a spending approval. | Inspect a pending request, return from spending, retry a report, change language and filter a second page of devices with identical names. |
| `f13d809` | An account run on `86485a8` reported day 29 instead of day 0. A delayed response reproduced a selection on the outgoing period. The slider now waits for the incoming report before accepting input. | Delay the new period by 520 ms. Check that the outgoing selector is disabled, choose the first day when ready, then switch to spending and return. |

## Local evidence on 29 December 2026

The executable revision is `f13d809`. Local macOS arm64 runs used repository tools, synthetic accounts, embedded PostgreSQL and isolated service substitutes. The offline review file uses the customer components with simulated reads and no durable writes. Its layout results apply only to that example.

| Check | Observation | Verdict |
| --- | --- | --- |
| `pnpm lint`, `pnpm typecheck`, `pnpm build` | No lint or type errors. All five build targets completed. | PASS |
| `pnpm test`, `pnpm run check:preview`, `node tools/customer-preview.mjs --check` | 61 offline examples, isolated checks, rollback, EN and TR preview checks and the customer design sample completed. | PASS |
| `pnpm test:stack`, `pnpm test:storage`, `pnpm test:ledger` | The isolated stack, storage and journal checks passed, including restore, correction retries, concurrent usage, consent and payment recovery. | PASS |
| `pnpm test:accounts` | Seed, restore and staff checks, four checkout and document flows, two hosted continuations and all four customer and device journeys passed. EN and TR were exercised at 320 and 1180 pixels. The revised tests cover setup warnings, reports and retries, shortcut focus, preserved drafts, model filters and page two of the device list. | PASS |
| Offline layout on Chromium 161 and WebKit 27.2 | 704 checks across ten destinations plus spending. TR light and EN dark at 320, 390, 760, 780, 980 and 1280 CSS pixels, plus 200% root text at 320 and 1280. TR dark and EN light at 320, 360, 412, 768, 1024 and 1920, plus 200% at 320 and 1440. No page overflow, missing title or unexpected alert. | PASS |
| Delayed reads on Chromium and WebKit | The day picker remained disabled during the period change. After selection the first day remained selected when returning to reports. At 320 pixels with 200% text all 30 chart bars retained positive width. | PASS |
| Selection and focus on Chromium and WebKit | Changing language retained the decimal value. Resuming the tab retained the focused day selector. Moving an expanded model out of recommendations preserved keyboard focus and details. The offline WebKit example used explicit Refresh to receive the replacement list. | PASS |
| Offline layout on Firefox | The local browser could not open its isolated profile before navigation. Repeat on a compatible macOS runner before making Firefox claims. | BLOCKED |
| Physical devices and screen readers | Keyboard and emulated viewports do not establish spoken output or physical touch behavior. Portal QA should repeat the primary journeys on devices at the accessibility checkpoint. | NOT RUN |
| Staged and live integrations | The isolated [P00-08 scope](../tracking.md#p00) excludes external payment, issuer, identity and model services. Service owners must repeat applicable checks once P00-07 and the service prerequisites are accepted. | NOT RUN |

## Handoff

Review `d4e8b05..f13d809` against the [register](../tracking.md#p08). In particular, follow a pending request into setup, then return from spending to a filtered model list. Check that no shortcut grants consent. The first request, saved preferences, device revocation and payment commands keep their existing owners. The customer changes need no data migration. Rebuild the prior revision as a unit for rollback.

The existing implementation and review workflow fits this change. Timing and navigation regressions belong in the [account journey](../../../tools/accounts.mjs) and [usage journey](../../../tools/usage-journey.mjs). No skill, shared contract, ADR or external handoff changed. P08 remains in progress.

## Midnight Blue and light theme

**29 December 2026 · P08-01 and P08-05 · Isolated follow-up to `79faacf`**

The owner selected the [blue palette](../../standards/customer-portal-design.md#customer-colors-after-owner-selection). In `acaf6c3` the setup commands adopted the surface colors, text and icons from the active theme. Both modes share the blue dashboard banner. The first two reviewers found a fixed green keyboard shortcut and reduced contrast during chart selection. In `8a8e8cc` the shortcut adopted the customer colors with staff fallbacks. The report keeps adjacent bars visible and outlines the selected bar. Two fresh reviewers found no further defects. The existing UI review workflow applies. The [offline regression](../../../tools/check-customer-preview.mjs) now checks command text, background, copy icons and the focused skip control in both modes.

| Check and environment | Observation | Verdict |
| --- | --- | --- |
| Local `pnpm lint`, `pnpm typecheck`, `pnpm build`, `pnpm test`, `pnpm run check:preview` and `node tools/customer-preview.mjs --check` | Matched builds, offline preview, keyboard and browser checks in English and Turkish. | PASS |
| Authenticated local `pnpm test:accounts` | Staff access, four EN/TR customer and device journeys at 320 and 1180 CSS pixels, four checkout and document journeys, two hosted simulations, seed and restore. | PASS |
| Chromium and WebKit with synthetic data | 560 document-width checks across ten destinations, two languages and both themes. No horizontal page overflow at 320, 390, 768, 1024 and 1440 CSS pixels or 640 and 1280 with 200% root text. Tested keyboard copy, simulated clipboard rejection, touch and report selection. | PASS |
| Computed command colors · light / dark | Text on its background measured 14.50 / 17.20. Icons on the hover fill measured 5.65 / 5.79. See [other color pairs](design.md#solid-color-spot-checks). | PASS |
| Physical devices, screen readers, Firefox and live environments | Keep the existing [release conditions](../tracking.md#p00). These checks are outside this local styling pass. | NOT RUN |
