# Proposed menu and interface design

[Findings](README.md) · [Action plan](actions.md) · [Measured states](evidence.md) · [Customer standard](../../standards/frontend-and-localization.md) · [Existing design rationale](../../standards/customer-portal-design.md)

These are design proposals for the individual pilot. The existing [scope](../../product-scope.md), [spending decisions](../../decisions/0003-spend-authority.md), [staff authority](../../reference/access-control.md) and [private operating rules](../../decisions/0021-isolated-operations.md) remain in force. Prototype the structure first. Changes to service fields, persistence or authorization require separate review.

## Two jobs, one product

The customer opens the portal to decide whether another request is covered, understand a deduction or make a deliberate account change. Start with the current situation and put the next useful action beside it. A staff member opens Admin to resolve a specific case. Start with assigned work and tools the actor can use. The staff header must still read **Admin** when scrolled. Never carry a customer selection or login across the two origins.

The [customer brand component](../../../apps/portal/src/art.tsx) uses the [two-tone mark](../../../packages/ui/src/portal-mark.tsx), while the [Admin frame](../../../packages/ui/src/private.tsx) draws its own monochrome symbol with different geometry. Use one master mark and preserve an explicit Admin label independent of color. Recheck both at 20 px, the compact wordmark at 320 px and high-contrast mode.

**Keep** the customer mark, restrained paper and green palette, outline icons with labels, language switch, explicit owner and plan, and keyboard dismissal. The main visual weakness is uneven hierarchy. The [offline design sample](../../../apps/portal/review/customer.tsx) places windows, totals, chart, model key and history in a coherent scan path. The [private service reader](../../../apps/portal/src/activity.tsx) has different data, period buttons and much longer disclosures. Borrow the sample's organization only where the service supports it. Never show sample figures, fabricated windows, a fake export or an unsupported filter.

## Customer destinations

Retain the [nine available destinations](../../../apps/portal/src/portal.tsx) and make the grouping explicit. The initial landing choice is state-dependent. Avoid a second “Home” that duplicates the landing page. The labels below are proposed English / Turkish copy for comparison with the current navigation. Keep genuine paths reachable during setup.

| Group | Destination | First visible decision and next layer |
| --- | --- | --- |
| Workspace / Çalışma alanı | Usage / Kullanım | Current plan and term, applicable window percentages and reset, next funding source with conditions, then jump links to Reports, Spending settings and Devices. Keep “last checked” and stale state visible. |
| Workspace | Models / Modeller | Search, included-only filter, last check and compact recommendation with eligibility. Distinguish browsing here from choosing in the CLI. Keep cost implications attached to the model. |
| Workspace | CLI devices / CLI cihazları | Review a pending connection above the list. Bind the short reference to device, owner and last activity. Separate one-device removal and all-device removal. |
| Workspace | Get started / Başlangıç | First landing until a successful Managed request. Mark only verified steps as complete. Keep install, connection, model and first request separate. Offer a direct route to model browsing when available. |
| Plan and payments / Plan ve ödemeler | Plans / Planlar | Current term, expiry or renewal, next pending obligation and a direct comparison. Show monthly or yearly totals and the same dimensions per tier. Unselected offers and mail preferences must not push price comparison below the first task. |
| Plan and payments | Billing / Ödemeler ve faturalar | If setup is required, lead with the missing profile or method. Otherwise lead with available purchased funds and a recent-payment shortcut. Give top-up, profile, methods, automatic purchases and history individual targets. |
| Account and help / Hesap ve yardım | Account / Hesap | Owner, sign-in methods and recovery consequences, language and estimate currency. Keep currency suggestions distinct from country and charge. |
| Account and help | Privacy / Gizlilik | Explain what a selected Managed request shares and what stays local. Group notices and licenses below the answer. Link to relevant support. |
| Account and help | Support / Destek | Restore a submitted but unresolved item first, then existing requests and a distinct new request. Put self-service help below the form with real separation. Distinguish sending a reply from changing a financial record. |

**Within Usage.** Leave compact current limits and a spending shortcut above the dated report. Present summary, trend, funding and a paginated request list as peers. On a small screen offer one expanded detail at a time with its name and result count. Preserve period, selected attempt and source position on return. Put a user-triggered refresh on the affected region. Explicitly distinguish enabled permission, available balance and eligibility for a particular request. Display “Enabled · balance too low” / “Açık · bakiye yetersiz” together. A failed read replaces the eligibility statement with a dated, unverified state and a safe refresh action.

**Within Billing.** A payment document opens from history or a validated link. Close returns to that payment after checking the current owner. A return request is a separate action. Show current plan, amount and currency, deadline and what changes now, on approval and on withdrawal. Use an independent read of the order when returning from checkout. A message or redirected URL alone grants nothing.

## Admin destinations

The [current console](../../../apps/admin/src/staff.tsx) renders separate desks in sequence. In the 1180 px owner capture the first viewport reached part of the inbox. Most tasks had no direct entry. Repeated “Approve refund” and “Suspend account” controls in permission testing visually resemble effective actions. Route the operator by task. Each destination has an independent heading and returns to its source. The exact grant checks and exceptions are in [the role inventory](admin.md#role-and-scope-map).

| Group | Destinations and local navigation | Default and guard |
| --- | --- | --- |
| Start here · My work / İşlerim | Assigned and unresolved support, pending decisions, operating alerts | Only use verified counts and authorized queues. If there is one useful destination, land on it. No-access users get an explanation and refresh or sign-out. No global totals for restricted actors. |
| Customer operations / Müşteri işlemleri | Accounts → Overview, usage, payments and refunds, adjustments, subscription, access | One verified target header follows an explicit handoff. Each panel checks its own grant. Denial clears its data. Display the minimum permitted summary. Discard stale approval when changing account. |
| Customer operations | Inbox → request, assignment, reply, internal note, status | Show recipient and visibility in the composer. Link to a permitted account review. Assignment conveys no financial capability. |
| Product / Ürün | Model review → deployment evidence, restrictions, recommendations, release history. Plans → draft, impact, activation | Separate incoming, staged and active revisions. Distinguish immediate restrictions from a release. Changes to contract terms never express customer consent. |
| Campaigns / Kampanyalar | List → draft, audience, budget, preview and publish. Expenses and contribution report | Render each subtask only with its required grants. Keep pending state, selected campaign count, UTC and loss acknowledgement at the decision. |
| Reports / Raporlar | Activity by plan and model, revenue, cost, margin, Free budget, incident investigations, owner mail activity | Preserve provider-only and owner-only boundaries. Always label whole-period, page-only, estimate and unsettled data. Surface authorized operational alerts without exposing another account. |
| Administration / Yönetim | Roles, assignments, permission checks | Separate real changes from permission rehearsal. Use an explicit grant diff and target for assignments. Make checking a single permission distinct from doing the operation. |

**Default routes are recommendations.** The owner needs an overview of exceptions, a support operator needs the queue, and a reviewer needs the candidate list. Derive entries from current capabilities, never literal role names. If multiple resources match, require a verified selection before any write. A proposed combined queue needs an authoritative producer or separate links to existing queues. Do not synthesize a “clear” state from missing results.

## Shared patterns and visual direction

| Pattern | Design instruction | Concrete review |
| --- | --- | --- |
| Frame and grid | Use the same mark geometry, spacing and body font in both apps. Keep the permanent Admin qualifier and a distinct work context. Customer uses a quiet rail, staff uses a denser task rail. Use a page header with one dominant next action. | At desktop widths compare masthead, title, owner, selected item and focus side by side. No nested full-page cards in Admin. On compact layouts one Menu opens an accessible modal. A visible close control, Escape and focus restoration must work after resize. |
| Type and rhythm | Prototype a 4 px spacing scale. Start with 8 px within a control, 16 between fields, 24 between related groups and 32 between sections. Body 15–16 px, metadata 13–14, section heading 18–20, page title 28–32. Use scalable units and limit prose to about 65 characters per line. | Compare the end of a support form and the FAQ title. Separate actions from the next task. Keep a consistent reading order at double text size. Never shrink money or dates to avoid wrapping. |
| Amounts and tables | Use tabular numbers with aligned decimals. Group currency and amount. Put long badges on their own line. Use explicit row and column headers, meaningful totals and a compact list alternative. Reserve monospace for commands and short references. | Check all six funding presets and the widest translated badge. Show negative contribution with a sign and status. Keep authoritative USD and approximate display value visually distinct. Test long IDs, localized decimals and repeated dates. |
| Priority and color | Reserve the solid accent for the active task. Secondary actions are outlined, tertiary actions are links where they navigate. Use danger only for real risk, with a verb and consequence. Retain a text label and icon for paused, failed and pending. | In grayscale, distinguish selected, focused, unavailable and rejected. Compare a disabled blocked action and a safe way out. Never use two equally dominant opposing buttons in a financial confirmation. |
| Loading and empty states | Keep the heading and structure stable. Load only the affected region. Empty states tell the user why and what is possible. A permission failure reveals no stale data. | Compare first use, no results, offline, no permission, changed account, unknown outcome and service failure. Do not turn unknown allowance into zero or a missing receipt into payment failure. |
| Forms | Associate label, hint, error and fix. Validate related fields together while retaining unrelated errors. Mark the first invalid item and put a summary link above a long form. Keep visible focus outside the error. | Test decimal and date errors, long labels and native fields on small screens. Reserve a 44 × 44 CSS px hit area for common compact actions as a design target. Do not allow invisible overlays to absorb the next tap. |
| Consequential actions | Show who, what, amount or scope, current state, proposed state, when and reversibility in one review region. Focus its title or safe choice. Keep cancellation and confirmation nearby. | Two Enter presses must not accelerate through a destructive decision. Test held response, dropped reply, changed grant and restored session. Prevent an incidental close from creating another operation. |
| Recovery and navigation | Allowlist ordinary destinations for Back and Forward. Restore safe filters and originating focus. Recheck owner, freshness and previous decision before resuming. Explain when a retry can send the original action. | No email, secret, form contents or account identifiers in new navigation history. Scope changes clear private state. Provide a controlled way to return to the originally selected case after a verified read. |
| Reports and motion | Use a labeled scale and units. Put a table or equivalent list next to a chart. Keep the selection across summaries. Use reduced motion preferences and no animated fake progress. | Test keyboard selection, repeated local hours, missing data, text resizing, high contrast and a slow read. No essential information exclusively in tooltips, color or animated transitions. |

### Solid color spot checks

Updated the customer pairs after the [Midnight Blue selection](customer-redesign.md#midnight-blue-and-light-theme). Calculated relative luminance from the defined sRGB values. These are contrast ratios for the named pairs, without opacity, gradients or overlays. They guide refinement and do not certify accessibility.

| Source | Pair | Ratio |
| --- | --- | ---: |
| [Customer](../../../apps/portal/src/customer.css) | Muted on paper · light / dark | 5.74 / 9.18 |
| Customer | Focus on paper · light / dark | 4.75 / 11.67 |
| Customer | Accent on selected · light / dark | 5.65 / 5.79 |
| Customer | Control outline on light paper / dark sheet | 3.82 / 3.96 |
| [Admin](../../../packages/ui/src/private.css) | Body on white / secondary green on white | 14.14 / 7.01 |
| Admin | Focus on white / control outline on white | 6.15 / 3.02 |

Retain the strong text and focus contrast. The Admin outline has little margin on white. Test it against tinted panels, focus and error states before adjusting it. The interface still needs real spoken, device and high-contrast review.
