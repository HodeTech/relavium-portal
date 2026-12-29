# Customer Portal design review

**2026-12-22 · Checkout update 2026-12-25 · Individual pilot · Local implementation and offline design study**

The goal is to help a person decide what to do next in the CLI. A new user needs a short route from installation to a successful request. A returning user needs to know which account is active, how close each applicable limit is, and when it resets. A user handling an unexpected device needs an identifiable target and a safe way to decline.

This study explains the [interface standard](frontend-and-localization.md#customer-workspace). The [product name](../product-scope.md#relavium-access), [account agreement](../reference/access-control.md), [window rules](../reference/money-and-entitlements.md#five-hour-boundary) and [P08 prerequisites](../roadmap/p08-operations.md) still govern behavior. No new service, commercial policy, dependency on an external identity or permission to publish follows from this study.

The [customer workspace study](customer-workspaces.md) separates the current individual app from proposed member, management and billing views for organizations. The personal badge identifies both account type and plan. Avoid adding an inactive workspace picker when the only authenticated scope is personal.

## Evidence and limits

The review used three types of evidence. Each supports a different claim.

- **Brand sources.** Rendered the [website](../../../Relavium/site/index.html) from Relavium `785d85d55`. Rendered the current [Catalog template](../../../relavium-catalog/site/index.html) with its local styles, fonts and mark from `3ad6da5`. The old Catalog build named `brand-final` still showed the blue identity, so it was excluded. The current source controls this comparison. Public host parity and the Catalog data feed were outside this check.
- **Comparable products.** Reviewed the first-party material linked below, including OpenAI's published monthly-limit, history and date picker examples. On 22 December the owner also authorized a visual inspection of two open portals in Brave. The [direct observations](#observations-in-brave) apply only to those views. The study contains no customer figures, identifiers or captures from either portal.
- **Implementation.** Compared the previous local prototype with the revised UI in offline Chromium. The [authenticated workspace](../../apps/portal/src/main.tsx) uses the private account service. The [standalone file](../../apps/portal/review/customer.tsx) substitutes a local individual with three sample devices and illustrative values. Human comprehension and completion time have yet to be measured with pilot users.

## What transferred from comparable products

| Decision for the user | Evidence | Application in Portal | Boundary |
| --- | --- | --- | --- |
| Can I start another task? | [Claude usage guidance](https://support.claude.com/en/articles/9797557-usage-limit-best-practices) places current and weekly consumption and reset information together. | Give each window a name, an explicit used percentage, an equal-size meter and its own local reset date. Stack them on compact displays. | The sample covers the three applicable Free windows. An unknown clock must never become a full allowance. |
| How much did I use on one day? | The [OpenAI usage examples](https://help.openai.com/en/articles/20001478-reviewing-work-and-codex-usage-and-using-personal-analytics-in-chatgpt-desktop) show a current limit separately from a history chart with a period selector. The images illustrate supported workplace plans. | Place the period control near the totals. Show days across a range and hours within one day. Preserve the daily table and request timestamps. | Portal consistently shows percentage used. Daily request counts cannot determine remaining budget. |
| What did my plan cover? | [GitHub Copilot usage](https://docs.github.com/en/copilot/how-tos/manage-and-track-spending/monitor-ai-usage) separates included and additional consumption and provides a model breakdown. | The daily table labels the sample as included requests. Billing has its own destination. | A balance deduction needs its source and settled amount. No token or monetary estimate is derived from a bar. |
| Which records does the filter cover? | [Vercel usage reporting](https://vercel.com/docs/pricing/manage-and-optimize-usage) ties detailed reports to a selected scope and period. Its summary and filtered results can have different scopes. | Show account and plan above the report. A preset or a custom interval changes the report total, graph and table together. | Current limits and device activity keep their own time bases. No unrelated project filters appear for an individual. |
| Which access am I ending? | [GitHub session management](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/viewing-and-managing-your-sessions) exposes device sessions and individual revocation. | The summary offers a route to management. The management screen identifies the selected device, its reference and last activity. Cancel receives focus first. | CLI access, local files, personal provider keys and the web session have distinct effects. |
| Can I change a subscription here? | [Stripe's customer portal](https://docs.stripe.com/customer-management) groups self-service billing and supports a product-specific identity. | Keep Plans and Billing reachable throughout setup. Explain the active Free plan and the absence of invoices. | Only the [injected private checkout](../reference/commerce.md#isolated-checkout) offers a simulated charge. Keep the public preview and unbound account read-only. |

## Observations in Brave

This follow-up resolves the [earlier inspection gap](../roadmap/p02-evidence.md#customer-usage-exploration). It records the structure visible in the owner's views. There was no product integration, data export or change to either account's settings.

| View | Observed behavior | Design choice and rationale |
| --- | --- | --- |
| OpenCode Home | A monthly cumulative curve distinguished activity from a forecast. Requests appeared alongside it, with the model split below. | Give the request total and its distribution a common time range. A forecast would require historical metering, reset rules and a defensible estimate of uncertainty. A request count alone cannot predict allowance exhaustion. |
| OpenCode Usage | Three parallel windows showed time remaining. Credits were separate. Presets, dates, period figures and hourly or daily activity appeared together. | Keep a single strip of three meters. Pair time remaining with a local reset timestamp so a person planning a long task can check the actual hour. The snapshot time appears by the sample label. The report below has its own date and model filters. |
| OpenAI Platform Home | Short period choices and grouped metrics kept comparison near the top of the page. | Place total, mean and peak above the plot. Use one period button to keep the mobile toolbar short. |
| OpenAI Platform Analytics, Overview and Usage | Grouped filters, chart type controls, a legend and detail tabs allowed different readings of the selected activity. | Keep the selection stable while switching between stacked model counts and a total line. Use a model row as a filter. Keep the individual pilot free of organization controls and confine token details to the request that supplied them. |

## Usage review after owner feedback

The earlier design gave the device list roughly one third of the area next to the chart. It answered how many requests were sent, but a reader could not trace a spike to a model or a single request. The owner also wanted an alternative to the robot logo. These are the changes evaluated in the [new review](../roadmap/p02-evidence.md#customer-usage-exploration).

- [OpenCode Go](https://opencode.ai/docs/console/go/) describes three windows with distinct resets. [OpenCode usage export](https://opencode.ai/docs/console/api/usage-export/) groups usage by day and model among other dimensions. Portal keeps current windows outside the historical filter. Both sections use a date, but only the history can be filtered. OpenCode's allowance values and time rules have no bearing on Portal.
- The [OpenAI dashboard guide and date picker](https://help.openai.com/en/articles/20001072-exporting-monthly-usage-details-from-the-api-usage-dashboard) illustrate date shortcuts, custom ranges and activity exports. Portal's local example offers Today, Yesterday, 7, 14 and 30 days, plus an inclusive start and end inside its 30-day history. It names the browser time zone under the results.
- The [local report](../../apps/portal/src/report.tsx) uses one [synthetic, chronological Free history](../../apps/portal/review/history.ts). Each bar is split by model. The line shows the total in each interval. Both use the same counts as the summary. Adjacent percentages divide model requests by all requests in the selected period and round independently. They do not measure allowance use. Use a pointer, touch or arrow keys to inspect an interval.
- The [chart](../../apps/portal/src/report-chart.tsx) groups multiple days by local calendar date. One selected day switches to elapsed hours from local midnight. A clock change may yield 23 or 25 hours. Offset labels disambiguate repeated hours. Today stops at the snapshot, including the current partial hour. The mean includes all displayed intervals, even those with zero activity. The first maximum wins a tie. If all counts are zero, there is no peak. Select the peak date to inspect its hours and return to the prior range without losing the model or chart type. Selecting a new period explicitly replaces that range. The daily table and CSV keep their daily unit.
- Choosing a model updates the chart, total, history, daily table, funding summary and CSV. The single-model view shows average and longest request durations and the number of days with activity. A zero-result selection has a recovery action and disables download.
- The [detail panel](../../apps/portal/src/report-details.tsx) has three views. Request history shows six entries per page. Daily breakdown opens a single day's requests and returns focus to its date. Funding shows included requests and the three deductions separately. All sample requests are included, so all three deductions are zero. The balance values describe deductions within the selected interval. A paid example would need a different input with settled amounts.
- Opening a request reveals a synthetic reference, time, model, duration, funding and available token counts. Missing counts display an explicit unavailable state. The offline CSV includes only the local date, synthetic model name and number of included requests. It contains no account identifier, request content or token data. It is generated locally. A future real export requires service-side authorization and a separately verified reporting contract.

## From website to working interface

The [site stylesheet](../../../Relavium/site/styles.css) pairs warm paper with pine ink, a serif headline, a rust endpoint and compact controls. The [Catalog stylesheet](../../../relavium-catalog/site/styles.css) carries these into a denser reference tool through a smaller header, fine rules, compact grouping and tabular information. The website can spend space introducing a story. A daily workspace has recurring tasks and benefits from stable locations.

The first draft used a landscape, repeated plan labels and boxes. The next version removed those elements but used a large editorial title and a full-width toolbar. The current workspace has one full-height navigation rail on wide displays. Language, theme and sign-out sit at the foot of that rail. The header and menu dialog take over below 61 rem. Current account and plan stay by the title. Device management remains one click away and its summary follows the report.

### Customer colors after owner selection

On 29 December 2026 the owner chose Midnight Blue and a matching light palette for the individual portal. The [customer theme](../../apps/portal/src/customer.css) governs the installation commands, copy controls, skip button and selection as well as the shell. The [dashboard](../../apps/portal/src/dashboard.css) uses a navy to blue gradient in both modes. Keep alert and brand accents distinguishable. Device preferences and the existing page-level theme switch still determine the active mode.

| Element | Light role | Dark role | Reason |
| --- | --- | --- | --- |
| Canvas and primary ink | `#f3f7fc` and `#10243f` | `#0b1324` and `#f1f7ff` | Use the canvas inside command boxes on raised cards. |
| Cards and rail | `#ffffff` | `#121f35` and `#0e192d` | Distinguish content and navigation from the page. |
| Secondary text and dividers | `#4c6380` and `#d8e3f1` | `#a4b8d5` and `#283c59` | Keep explanatory text legible. |
| Active item | `#095d9e` on `#dcebfd` | `#70c5ff` on `#163f62` | Pair the accent with weight, fill and an explicit accessible state. |
| Warm accent | `#a6441a` | `#ffbd80` | Identify the mark and the environment indicator. |
| Keyboard focus | `#136fc5` | `#94d5ff` | Keep focus separate from selection. Use white on the dashboard banner. |

See the [verification record](../roadmap/ux-2026-12-29/customer-redesign.md#midnight-blue-and-light-theme) for tested views and limitations.

### The Portal mark

The [original robot](../../../Relavium/assets/brand/relavium.svg) and [Catalog variant](../../../relavium-catalog/assets/brand/README.md) use a face and antenna. The first Portal adaptation added an arch that read like a headset. The new [Access monogram](../../packages/ui/src/portal-mark.tsx) uses an open R with a separate rust diagonal. It keeps the pine ink and rounded outline without the fine lines of the robot. The [private staff frame](../../packages/ui/src/private.tsx) shares that mark and retains an explicit Admin label even in the compact header. This local implementation leaves the main website and Catalog unchanged.

On the customer side the mark uses a transparent 40-unit view box, 34 CSS pixels in the rail and 32 in the compact header. The adjacent wordmark reads **Relavium Access**. Avoid duplicating the name in the decorative SVG. The same component appears in the static customer sample.

### Type and delivery

DM Sans carries signed-in headings, labels and tabular numerals. Fraunces remains on sign-in and static sample headings. Reducing the size of the main heading makes space for the report controls. The terminal uses the local monospace stack.

The [font recipe](../../apps/portal/brand/README.md) records local sources, subsets and licenses. In the fixed three-file build, WOFF2 data travels inside the script. This adds bytes to the initial response and prevents independent font caching. It preserves the current receiver, content policy and offline behavior. The static customer reader and the authenticated view share this cost. The asset reduction and final measurements are in the [font study](../roadmap/p02-evidence.md#customer-design-refinement) and [current measurements](../roadmap/p02-evidence.md#customer-usage-exploration). Recheck transfer costs if the delivery format changes.

## Interaction checks by screen

| Surface | Primary action and context | Failure or recovery to exercise |
| --- | --- | --- |
| Sign-in and recovery | Use one form column. Keep email verification separate from device approval. Explain the recovery effect before requesting a code. | Invalid input, failed delivery, resend, expired code and return to email. A standalone design file disables credential entry. |
| First use | Four steps lead from install to the first request. Keep both command strings selectable. | Deny clipboard permission and tap the next control immediately. Check that the reserved feedback line prevents a moving target. |
| Dashboard | Show current plan, billing status when enabled, applicable limits, separate balances, up to three devices with references and a report shortcut. | Open it from setup, then verify a new visit after first success. Suppress unverified balances and keep a pending lookup visible. Explicit device and billing destinations still win. |
| Usage | Keep the plan and windows independent of Reports and Spending settings. Explain what a period includes. | Open a report, inspect one day by keyboard, switch to spending, then return to the same dates and history page. Check the spending deep link, recovery and focus. |
| Models | Group recommendations separately. Combine search, capability and plan inclusion. | Clear filters after no results, then simulate an outdated inventory and an unverified spending preference. |
| Connected devices | Distinguish review, consent, completion in the terminal and revocation. Preserve device references when names repeat. | A stale, expired or revoked request cannot be approved. Cancel returns focus to the initiating control. A new revision invalidates the old confirmation. |
| Account | Separate language from currency. Keep sign-in links under the current owner. | Change a preference in another session, review the new server state and retry deliberately. USD remains authoritative. |
| Plans and billing | Identify the individual plan, shared limits across personal devices, and billing scope. Offer routes to Usage, Connected devices and invoices. | In the bound private journey, compare USD plans and optional estimates. Confirm the recipient, tax, renewal and total. Show pending until verification. Recheck document access for every download. |
| Privacy and support | Explain local custody and selected context. Offer focused help topics and font notices. | Confirm that the rehearsal promises no message delivery and that a user can reach device controls without opening a case. |

## Review boundaries

Keep [the offline procedures](../runbooks/development-environment.md#customer-design-preview) and the authenticated tests separate. Use keyboard, touch, increased text size and both languages. A viewport sweep detects overflow, while human inspection checks reading order, whitespace and the legibility of the logo. The service agreement must supply limits, dates, settlement history and each permission before the reports can become account data. Confirmation of first success alone cannot supply those fields. [P00-07](../roadmap/entry-review.md#real-integration) remains a prerequisite for connected work.

For the next human review, try three tasks without prompting. Identify the next reset, find a particular day's request count, then locate and cancel removal of one device. Record any confusion between current usage and historical totals, or between device approval and paid consent. Use synthetic accounts only.
