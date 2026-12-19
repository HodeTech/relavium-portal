# Service contract inventory

**Product Phase 2 · Build Phase 5 · 2026-12-19 · Design baseline**

These are required semantics for P01-03. Names below describe operations. Endpoint paths, transport encodings, version numbers and client libraries are pending joint review. There is no live API in this checkout.

| Operation and caller | Required inputs and authority | Successful result | Refusal or recovery |
| --- | --- | --- | --- |
| Start device approval · CLI | Client identity, host label and supported versions | Short-lived verification address, user code and polling instructions. Separate private polling proof. | Expiry, cancellation or slowdown. Restart with a fresh challenge. |
| Decide device approval · customer | Authenticated identity, reviewed device and challenge | One scoped decision | Replay cannot grant another device. An email code cannot approve a device. |
| Poll and consume approval · originating CLI | Private proof, challenge and polling interval | Single device-bound session following approval | Pending or slowdown grants nothing. Denial, expiry, revocation or replay cannot issue a new session. |
| List and disconnect · customer | Account and owned device or explicit all-device action | Updated list and revoked sessions | Deny another owner. Reconnect requires approval. |
| Read published offers · Catalog | Anonymous public revision request | [Public projection](publication.md) | Retain a dated safe display or unavailable state. |
| Read account offers and usage · host or customer | Session, selected owner and supported revision | Release reference, eligibility, funding choices, [window states](money-and-entitlements.md#five-hour-boundary), usage and known reset instants | Refresh on outdated context. No silent paid transition. |
| Read or change spending permissions · customer | Current payer, specific control and revision for writes | [Effective permissions and limits](#spending-permissions) | No grant on stale update, funding or failed confirmation. |
| Admit and observe · host | Explicit model choice, operation identity, context and approved limits | Stream or job reference, outcome and authorized usage | [Inference recovery](inference.md) on interruption or duplicate. |
| Preview or confirm change · customer | Plan, cadence, quote revision, owner and payment consent | Order reference and current state | Refresh changed terms. Status lookup for pending charge. |
| Preview or confirm subscription refund · personal billing owner | Original payment, owned term, current preview revision and explicit confirmation for a mutation | [One case](commerce.md#subscription-refund-review) for support and history, frozen amount and Free rights on confirmation | Return an updated preview on changed terms. Preserve timely filing while evidence is pending. |
| Withdraw subscription refund · personal billing owner | Pending case, owner, expected revision, operation identity and explicit withdrawal consent | Final withdrawal receipt, restored entitlement and current schedules. Only a separately confirmed order can charge the customer. | Deny mismatched scope. On a lost response look up the case. For a stale or decided case refresh its status without repeating an effect. |
| Fund Enterprise Managed use · commercial release | Organization billing grant, order, amount and currency | [Prepayment](money-and-entitlements.md#enterprise-prepayment) receipt, status and scoped statement of available, held and settled amounts | Reject a mismatched organization. Pending confirmation grants no funds. No automatic postpayment. |
| Review financial action · staff | Action grant, target, reason and expected revision | Audited policy result | Deny stale authority, duplicate effect or policy override. |
| Apply merchant event · verified integration | Verified external identity and matched transaction | Durable receipt and reconciliation status | Isolate conflicting outcomes. No rights from browser return alone. |
| Send support message · customer or staff | Scoped conversation and optionally owned record | Thread reference, time and delivery status | Keep internal notes outside all customer projections. |

For F17, return the server's current interval state and its reference for the selected account and term. Never substitute the first successful call, login time or client time for an absent start. For F14, distinguish case state, payout state, current plan and any later subscription order. Require a compatible reader for a new action. Older readers must refresh or direct the customer to Portal if they cannot represent the current state safely.

## Spending permissions

P01-03 defines a versioned read and separate actions to configure, enable, change or revoke each applicable control. Return the saved choice, effective state, reason, linked method reference where applicable, revision and effective instant. For limits include currency, period, reset instant, committed spend, pending exposure and remaining capacity. A disabled optional cap differs from a zero remainder. The CLI reads the authorized projection and can direct the owner to Portal. A selection, warning or retry grants no consent.

| Individual control | Action and scope | Enforcement |
| --- | --- | --- |
| [Extra Usage](../analysis/private/product-decisions.md#1822-extra-usage-and-top-ups) | Explicit opt-in to spend purchased funds, initially off | Disable to block new purchased spending including fallback. Keep grant eligibility, funds and other preferences intact. |
| [Allow Paid Model Fallback](../analysis/private/product-decisions.md#37-paid-fallback-for-free-accounts) | Separate Free opt-in, initially off. Enable only with a monthly limit. | Require remaining included capacity, unavailable selected and eligible Free alternatives, both consents, sufficient purchased funds and room under all applicable caps. |
| [Monthly fallback budget](../analysis/private/product-decisions.md#38-spending-limit-for-paid-fallback) | Set with activation or revise. Removing it must also explicitly stop fallback. | Count only automated paid selections. Direct paid selection still requires Extra Usage and any daily headroom. |
| [Daily purchased spending](../analysis/private/product-decisions.md#105-daily-spending-limit-for-extra-usage) | Optional USD cap. Set, change or remove independently. | Count purchased spending including fallback. Exclude included use, grants, BYOK and funding transactions. |
| [Auto-recharge](../analysis/private/product-decisions.md#1822-extra-usage-and-top-ups) | Separate opt-in, initially off. Require threshold, amount, default method and monthly purchase cap. | Count automatic purchases only. Disable future triggers independently. Never charge a backup. Manual funding grants no permission. |
| [Renewal backup](../analysis/private/product-decisions.md#122-backup-payment-methods) | Explicitly authorize, replace or remove one eligible backup. Saving a method grants nothing. | Only after confirmed default renewal failure. Pending or unknown results require reconciliation first. |

Authenticate the billing owner on every read and write. Bind each change to the intended fields, expected revision and operation identity. Audit actor, time, prior and resulting policy and outcome. Replay returns the original receipt without rewriting state. Reject conflicting intent or stale edits and refresh the effective view. Never apply an old response over a newer revocation.

Serialize policy changes with admission and purchase authorization. Recheck at dispatch, replacement, renewal retry and recharge execution, including after queueing or reserving. A revoked permission or insufficient cap stops unsent work. Release only proven unused holds. Reconcile already submitted work against its recorded authority. Edits, toggling permissions and top-ups never reset period totals or release outstanding holds. A lower cap can leave zero available without reducing prior spend. Record the time basis and period boundaries in the reviewed contract.

## Shared behavior

- Read authority from the session and current resource membership. Treat an owner in a request as a proposed context. Revalidate independently. Require opaque correlation references. Avoid identity-bearing URLs.
- For a repeatable mutation require a stable operation identity within owner and action scope. Compare normalized intent on repeat. Same intent returns the existing outcome. Different intent conflicts. Never treat a reused key as permission to see another owner's state.
- For lists use stable ordering and a scoped continuation tied to filters and a revision or snapshot. Reapply access on every page. Show an explicit refresh when the previous context no longer applies.
- Record times as absolute instants and present localized times plus the applicable offset where ambiguity matters. Preserve the original currency, unit, precision and price reference. Use [financial semantics](money-and-entitlements.md).
- Publish a compatible example set for success, denial, duplication, cancellation, stale revision, unknown result and unsupported client. For breaking behavior agree on a migration and minimum compatible readers under [contract changes](../standards/api-and-events.md).

Define the final wire contract once under this directory during P01-03. Relavium owns the host reader examples and Catalog owns the technical candidate artifact. See [handoffs](../roadmap/handoffs.md).
