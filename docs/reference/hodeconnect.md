# HodeConnect REST v2 · Portal email

**2026-12-27 · Individual pilot · Local sink only**

[ADR-0013 and its amendment](../decisions/0013-hodemail.md) select HodeConnect, formerly HodeMail, for all product mail. The [producer standard](https://github.com/HodeTech/HodeConnect/blob/3d318314961e6823193362546b8082c391443c13/docs/integrations/README.md) and [API 2.0.0 schema in OpenAPI 3.1.0](https://github.com/HodeTech/HodeConnect/blob/3d318314961e6823193362546b8082c391443c13/contracts/v2.openapi.json) are pinned to `3d318314961e6823193362546b8082c391443c13`. [Delivery form](../roadmap/hodeconnect-delivery.md) records the paired tests, owner actions and outstanding approvals.

## Current implementation

The private API had three local paths. Identity captured a code after commit. Devices and orders had local notice tables. The term scheduler captured reminders in the settings transaction. There is no Portal SMTP server, supplier SDK, inbound email webhook, manual resend endpoint or deployed mail listener. The static previews have no mail access.

[Migration 019](../../packages/database/migrations/019-hodeconnect.sql) adds one isolated REST v2 route per family. All start off. The lab custodian selects the route for **new** events with `mail.stream.enabled`. Disabled routes keep local capture. A flag change cannot move an old job. Never promote the lab queue, test keys, synthetic addresses or reserved links. The existing capture flag `delivered` means local capture only. `via_v2` excludes that row from capture permanently.

1. **Decide in the business transaction.** An identity request seals the exact request with its fresh ticket. Device and purchase inserts reserve an opaque key with their existing notice. Renewal evaluation saves the decision and reminder key in the same transaction. Each job belongs to one fixed application and has a single `to[0]` recipient. Never include business keys in HTTP labels or references.
2. **Claim and prepare.** [The worker](../../apps/api/src/mail/worker.ts) leases one due job per family. It resolves the verified synthetic mailbox through the claimed row, rechecks the live account and, for billing, calls [the scoped service](../../apps/api/src/checkout/service.ts). Unsent receipts wait through temporary verification. Access loss stops pending work. The first handoff freezes the original language, absolute expiry and bytes. Later drift requires cancellation. Cross-check the [copy](../../apps/api/src/mail/content.ts) against the current decision before dispatch.
3. **Send outside locks.** [REST v2](../../apps/api/src/mail/rest.ts) uses only an injected lab peer. Discover the exact scope, single right, policy revision, expiry, direct content and approved sender pair. Validate without a key. Commit the attempt before POST. A random UUID in `Idempotency-Key` belongs only on `POST /v2/messages`. Require a complete 202 receipt, exact selection, deadline and role/index. Keep the immutable receipt separate from the latest message state.
4. **Follow the result.** Start [one private runner per family](../../apps/worker/src/mail.ts) only with an injected peer. Separate loops drain active work on abort. Observe credential validity and redacted health per family. Run `deliverOne` for one due decision and [`poll`](../../apps/api/src/mail/inbox.ts) for one page or recovery item per tick. Only the holder of the lease may finish it. Database roles and RLS separate identity, device and billing. API writers cannot browse the outbox. No transport response signs a user in, approves a device, changes a subscription, pays an invoice or authorizes a refund.

## Coverage and producer requests

| Family | Portal source and check | Before any real use |
| --- | --- | --- |
| Identity | [Challenge](../../apps/api/src/access/accounts.ts) and [issuance](../../apps/api/src/access/common.ts) use separate sign-in and recovery proofs. Keep leading zeros and distinguish CLI codes. Replacement, exhaustion, consumption and restore invalidate old work. Suppress recovery for an unknown or inactive account without changing the public response. | Qualify the critical login path separately. Approve address matching and preserve confirmed local-part spelling, tags and dots. The pilot validator accepts only synthetic mailboxes and normalizes case. |
| Devices | [Connection changes](../../packages/database/migrations/005-devices.sql) generate separate connected and disconnected notices. Use the approved label and short device reference. A pending connection precedes disconnection, including across a route change. No device proof or approval code leaves Portal. | Qualify the device list after authentication, ordering, account loss and feedback. |
| Billing | [Order outcomes](../../apps/api/src/checkout/outcomes.ts), [automatic cancellation](../../apps/api/src/checkout/store.ts) and [reminders](../../apps/api/src/checkout/subscriptions.ts) determine the business event. | Agree one issuer per event with the merchant. Recheck authority at release, including an accepted message that has yet to leave the queue. |
| Other uses | P08 support, P09 campaigns and later organization invitations have no active sender here. UptimeFinch owns its separate subscribers, grant and suppression decisions. | Require purpose-specific approval, opt-in and withdrawal where applicable. Never pass support notes, prompts, private rates or mailing lists through these three scopes. |

## M4f selection and evidence

Apply the [scope amendment](../decisions/0013-hodemail.md#m4f-scope-amendment). [Route validation](../../apps/api/src/mail/config.ts) requires environment, full scope, class, exact profile and address, expected policy and an explicit classification map. Only fixtures supply example senders. Reject shared scopes. Each environment requires its own registration. [Migration 024](../../packages/database/migrations/024-mail-evidence.sql) preserves the three original development streams and adds separate leases, message evidence and completion records. The development database cannot be repointed to staging or production.

- Discover each operation with its own bearer, application certificate and `X-HodeConnect-Expected-Scope`. Verify v2, scope, single right, policy, lifetime and retention. A writer must find direct content and exactly one matching profile, address and class. A reader needs no senders. Additional senders, templates or reply options grant no automatic selection. Refuse copies, scheduling and assets. Recreate the client after credential rotation.
- Match the configured purpose and positive string version against advertised classifications. Hold a required but missing pair. Omit the field for a legacy unclassified intent and preserve sealed bytes across revisions. Never opt a code, security notice or payment record into marketing. Quota mode and revision are independent of policy. Accept `off` at positive revisions and `warn` or `enforce`. Do not infer capacity from the mode.
- Only submission carries `Idempotency-Key`. Separate an unaccepted key barrier from later recipient results. Match `results[0].id` to `recipients[0].messageId`. A single-message cancel uses an empty POST body. A lost reply, `too_late`, or `cancellationRequested` keeps the stop and monitoring obligation. A missing receipt after retention does not establish non-acceptance.
- [Evidence worker](../../apps/api/src/mail/evidence.ts) reads `/delivery` independently of the message revision. Keep service admission time, optional provider acceptance and receiving-server delivery separate. Keep the earliest observed verified time per field, including earlier evidence arriving late. Recheck complete pairs at the remaining one-hour, one-day, seven-day and thirty-day checkpoints after the status update within retention. Preserve a newer event and its schedule across an older response. Restore keeps provider retry floors. Review any restored queued or cancelled state that conflicts with retained provider evidence. No inferred timestamp or open tracking. Use the status endpoint for a new revision. Continue independent cancellations and the other families during an outage.
- [Read-only summary](../../packages/database/migrations/025-mail-summary.sql) shows the last 100 selections per family on demand. Account sees only that member's device and billing totals. The active workforce owner can read grouped counts including identity. No addresses, event identifiers, codes, links or content appear. A cancellation request can coexist with an uncertain outcome. The summary does not settle a payment or prove that a person read mail.

## Checkout notices

| Portal purpose | Trigger | Protected destination |
| --- | --- | --- |
| `receipt` | Paid subscription, renewal, paid change or manual purchase | `#receipt=<order>` |
| `recharge-paid` | Successful automatic funding, including the receipt once | `#receipt=<order>` |
| `recharge-failed` | Unsuccessful automatic funding | `#billing` |
| `renewal-failed` | Unsuccessful renewal | `#billing` |
| `renewal-reminder` | Eligible monthly renewal at three days, annual at 30 and seven days | `#subscription` |

Keep the schedule in Portal. Format the expected USD charge from integer cents including the current approved tax. Show the plan, UTC renewal date and management link in the selected language. Stop on cancellation, refund hold, recipient loss or stale terms. A fragment locates a record. Require current ownership for the browser view and a separate authorized [issuer download](service-contracts.md#private-checkout-reader). Never attach a PDF or use a merchant download URL in mail.

## Failure and recovery

| Observation | Required response |
| --- | --- |
| Timed out or incomplete acceptance | Query `POST /v2/submissions/lookup` with the original key. Only a specific missing lookup permits another identical submission while eligible, enabled and inside the attempt budget. No second sender. Validate an existing receipt against the policy stored on the initial attempt. Discover with the current approved policy. Hold an unconfirmed retry across policy changes. |
| Rate or capacity refusal | Keep the original key and bytes, wait at least `Retry-After` with jitter. Above one day, park for review and honor the full delay on the stream. A new event cannot shorten a cancellation retry deadline. A writer delay leaves existing acceptance and cancellation work eligible for review. |
| Expired authorization, wrong scope, policy, profile or selection | Hold the affected job for review. Disable the family if configuration is suspect. Rotate only within the same scope, rediscover and reconcile before resuming. |
| Authority revoked or content obsolete | Persist stop before `POST /v2/submissions/cancel`. A pre-acceptance barrier and cancellation of a message are different results. Match the submission and message IDs. If too late, inspect status. Reissue cancellation under the same key when a message returns to queued, scheduled or retry-wait. Cancellation and status remain available during recovery and review. Never claim a recall or extend a deadline. |
| Accepted, unknown, delayed or pending | Read `GET /v2/messages/{id}` and events. No fresh dispatch. An unknown outcome opens a review. Delivery means receiving-server acceptance only. Keep bounces, complaints, suppressions and failures visible. |
| Duplicate, earlier or unmapped event | Commit a whole page, including pending joins, projection and cursor, under a generation/version check. Match event IDs and apply only higher revisions. Rejoin early events from every generation when the receipt arrives. Historical generations contribute review effects only. A nonempty page must advance the cursor. Preserve the prior checkpoint and back off on failure, then quarantine repeated failures or contradictory evidence. A review effect is unique by family, business event and reason across generations. |
| `410 cursor_expired` | Pause dispatch, preserve live leases and wait for in-flight receipts, keep the generation, reconcile tracked messages and uncertain keys, then overlap from the oldest retained page. Keep the gap and any missing evidence for operator review. |
| [Database restore](../../packages/database/restore-access.sql) | Fence the writer before worker access. Purge code envelopes, reset leases and checkpoints, start a new generation immediately. Rebuild projections even at lower revisions. Keep independent review effects. Reconcile every family through an empty page. The custodian must review all discrepancies and explicitly reopen. |

Deploy readers aware of migrations 019, 024 and 025 before enabling any route. For rollback disable new selections, retain those readers, continue reconciliation and remove active workers only after all keys and cursors are accounted for. **Do not run pre-019 capture readers** against v2 rows, even after final delivery. They do not know the route marker.

## Inbound support

[Support](../roadmap/p08-operations.md) needs a separately qualified HodeConnect inbound contract, scoped aliases, message deduplication, loop prevention, size limits and safe handling of attachments. Recipient delivery events cannot supply replies. Portal owns membership, thread routing, public replies and linked-record authority. Quarantine mismatches. Neither the From address nor quoted history grants access.

[Local support](../../apps/api/src/access/support-mail.ts) uses only an isolated capture role and synthetic mailbox proofs. M4f has no inbound sender verification or ticket routing API. The alias and `portal.invalid` locator are fixtures only. Never configure them as a sender or Reply-To. A future one-way notice must use an approved Portal destination, without promising replies. Qualify the two-way contract at [Mail 3](../roadmap/verification.md#hodeconnect-acceptance).

## Review boundary

[Handoff owners](../roadmap/handoffs.md#hodeconnect-in-parallel) supply matching revisions and [acceptance evidence](../roadmap/verification.md#hodeconnect-acceptance). Require [P00-07](../roadmap/entry-review.md#real-integration) and explicit authority for the environment before any real binding, including a sandbox. The local mTLS test uses a new loopback service and an isolated sink. No real customer address, credential, network assignment, delivery or production approval is implied.
