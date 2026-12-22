# Authorization and device state

**Product Phase 2 · Build Phase 5 · 2026-12-19 · Design baseline**

## Scope check

Resolve principal, authenticated session, tenant, billing owner, action, target, current membership and applicable policy. Evaluate all required grants at use. Reject missing or mismatched scope before disclosing a private record. A previously authorized historical settlement still belongs to its original owner.

| Actor | May act within | Independent approval or restriction |
| --- | --- | --- |
| Anonymous browser | Public prices, public offers and sign-in | Never sees pending models, cost or customer projections |
| Customer | Personal devices, plan, balance, payment documents, support and consent | Cannot choose an arbitrary payer or issue a refund |
| Personal billing owner | Read and change [spending permissions](service-contracts.md#spending-permissions) and confirm or withdraw an owned [subscription refund request](commerce.md#subscription-refund-review) | Withdrawal cannot approve a payout or authorize a replacement order. Require each opt-in separately. A saved method, staff role or device session alone cannot authorize a new debit. |
| CLI device | Its active account, approved context, usage and authorized model work | No staff actions or direct card operation. Recheck revocation before new work. |
| Team administrator | Workspace membership, seat allocation, caps and authorized purchases | Customer roles do not confer Portal staff powers. Team spending and recharge require separate controls. |
| Team member | Assigned scope and plan | Shared paid use needs the member-specific grant. No use of personal funds on denial. |
| Enterprise administrator | Own membership, monthly spending cap and eligible support | Relavium controls the total credit limit and postpayment approval. |
| Enterprise funding authority | Initiate and inspect a [prepayment](money-and-entitlements.md#enterprise-prepayment) for the explicitly authorized organization | Require the billing grant separately from administration and support. Only verified settlement credits funds. No self-approval of postpayment. |
| Assisted technical contact | Technical support for that organization | No administrative permissions by designation |
| Platform owner | Assign staff actions and approve eligible refunds | Financial policy and audit still apply. |
| Staff | Only explicit actions in authorized scope | Grant payment read, refund, correction, goodwill, plan edit, publication, suspension, campaign expense, report and support actions independently. |
| Internal service | Its named purpose and scoped event | Worker permission cannot extend the original grant to a new customer action. |

## Device and account transitions

1. Issue a pending challenge. The host shows the address and user code until a decision, timeout or cancellation. The portal presents the device and account before authorization.
2. Approval is single-use. Only the originating host can consume the result. Denial, expiry, duplicate poll or cancellation cannot activate another session. Respect server polling intervals.
3. Register one active device, notify its owner by email and expose last activity. Account limits aggregate across devices. No fixed CLI device count is imposed.
4. Revoking one or all devices prevents new admissions, invalidates refresh authority and preserves local credentials for unrelated providers. Preserve correlation for a dispatch already made. On sign-out clear private UI caches.
5. Account linking and recovery must establish control of the affected identity. A matching display name or unverified email alone cannot merge accounts. Do not duplicate a Free allowance. Device count or IP alone cannot justify a sharing warning.

Use [decisions 83–85](../analysis/private/product-decisions.md#83-pilot-sign-in-methods), [staff permissions](../analysis/private/product-decisions.md#93-internal-admin-roles) and [device policy](../analysis/private/product-decisions.md#106-connected-cli-devices). For every allowed case test a second account, a revoked grant and direct API access.

## Private authority profile

[ADR-0012](../decisions/0012-isolated-accounts.md) covers this P02-only profile. The API owns the writer and checks current authority inside the transaction. Portal and Admin on separate reserved origins consume only their own projections. Use synthetic verified addresses under example.invalid. Reject mismatched origin, unrecognized intent, stale scope, unverified identity and missing proofs. Never send provider assertions, polling proof or browser session values to the UI projection or an observation sink.

- A new verified identity creates one individual scope and Free membership. Require an existing account holder to sign in and explicitly link a second provider with the same verified address. Uniqueness covers issuer and subject and one link per issuer per account. Reject conflicts. Email recovery uses a fresh one-time sign-in proof and ends previous access. Refuse recovery without mailbox control.
- Keep device review separate from sign-in. Follow [RFC 8628](https://www.rfc-editor.org/rfc/rfc8628.html#section-3.5) for pending and slowdown. A host holds the private code. The browser sees only the public code, account and device. On uncertain consumption start a new approval after checking connected devices. A receipt cannot restore a credential.
- Recheck the current role and scope before any privileged decision. Staff authentication and platform ownership come from separate trusted inputs. Keep an append-only audit. A permitted rehearsal never executes a refund, sends a request or publishes an offer.

### Private account calls

Only the in-process private app accepts a same-origin JSON POST to `/private/v1/account` from `https://portal.invalid`. See [v1 actions and view](../../packages/contracts/src/access.ts). The browser never selects an issuer subject. A local adapter receives an audience-bound request nonce and consumes one synthetic event. The session cookie expires after one hour without sliding. A link requires a session less than five minutes old. Require exact verified email and reject a conflicting issuer binding. A verified recovery ends the other sessions and revokes linked methods while retaining their original issuer and subject ownership. A user can link again after a fresh sign-in. Limit delivery to one code per address and purpose every 30 seconds. Each code expires after five minutes and allows three guesses. An interrupted invalid guess still counts. A new sign-in request leaves a pending recovery usable and vice versa. Successful recovery invalidates outstanding sign-in challenges without clearing the cooldown.

The identity writer inserts membership once under an email lock. The [migration](../../packages/database/migrations/004-identity.sql) creates the P01 tenant, account and payer with the Free entitlement in the same transaction. Only the completion role may confirm first success. This is a trusted fixture input until P05. No browser operation starts usage or grants funds. Re-read after a conflict or lost response. The static preview has no private routes. Keep existing pilot-1 and pilot-2 contracts separate from this private exercise.

The server binds both lookup and code verification to the requested address and purpose using separate keyed digests. The private API creates its signing secret per mounted endpoint. Restarting loses pending codes and signed cookie access. Only the [restore procedure](../runbooks/recovery.md#account-restore) clears database proofs on recovery. If a verify response is lost, first read the current session. Without a usable cookie request a fresh code after the cooldown. A consumed proof never reissues a cookie. An unreachable browser session expires at the normal deadline or is retired by recovery. A sign-in code cannot authorize recovery. The [local mail fixture](hodemail.md#current-implementation) distinguishes these messages in both languages. Device notices contain no approval code. Mail capture or delivery alone grants no access.

### Private device calls

The [local host fixture](../../tests/devices.ts) posts [typed JSON](../../packages/contracts/src/access.ts) to `/private/v1/cli` inside the test process. Only the private pilot-2 profile is recognized. This envelope exercises the [RFC 8628 grant](https://www.rfc-editor.org/rfc/rfc8628.html), including a separate terminal proof and browser code. It does not establish a public OAuth endpoint. The verification address carries no code. A known account can constrain the challenge. Otherwise the first authenticated review binds it. Approval requires that same account and the reviewed challenge. Require explicit approval within ten minutes. Wait five seconds initially. Increase the delay by five seconds per slowdown and end an attempt that would require more than sixty seconds. On a communications timeout back off before the next poll. On a terminal error stop. Never return a credential from a receipt.

Device pages contain up to 20 entries ordered by device ID. Each continuation uses the same account and membership revision. New connections and revocations invalidate the old selection. Use the same short device reference in notices, lists and confirmations. Always offer cancellation of bound approvals, including before the first successful poll. A paused account can deny a review but must recover before approving.

The account writer serializes consumption with the member, records the device under its P01 scope and queues one notice per connection or disconnection. Reconcile expired sessions on reads, use and local delivery. The bounded delivery pass skips locked work, checks current active membership and delivers a connection before its disconnection. Suppress queued notices on deactivation. An in-memory sink deduplicates by notice ID. A failed capture stays pending while unrelated notices can progress. Delivery is explicitly invoked by the harness. A poll that observes a new binding after the owner lookup waits for the next interval to acquire locks in owner order. Both issue and rotation return `expires_in` in seconds. Rotation retains the absolute millisecond `expires` for existing private consumers. The host must rotate before expiry. Rotation replaces the session, preserving the device. Revoke a named connection or disconnect all including outstanding bound approvals. A fresh session requires a fresh approval. The private fixture has one synthetic admission unit per individual and no upstream. A matching retry by the same active device returns the recorded result. A different device cannot reuse the operation. Apply actual plan rules in P04 and P05.

Only a local reviewer can record two corroborating facts. Ignore device count, network changes, SSH and VPN. A warning precedes any verification. Require an acknowledged warning and new, later evidence before pausing CLI access for email recovery. Do not infer a real detection policy or collect network identifiers from this simulation.

### Private staff calls

The [Admin contract](../../packages/contracts/src/staff.ts) is separate. Only `https://admin.invalid` can call the private `/private/v1/staff` handler. A local assertion of a user-verified passkey must match the issuer, audience, current request and a pre-provisioned active staff record. Use a separate database login, schema, cookie prefix, signing key and fifteen-minute lifetime. This exercises policy after simulated verification. Real authenticator registration, challenge validation, loss and recovery remain integration work.

Provision staff with a lowercase identifier beginning with a letter, followed by at most 63 lowercase letters, digits or hyphens. An ownership transfer must demote and promote in one transaction and leave exactly one active owner. Preserve assignments for staff who remain active. End affected sessions. The isolated custodian is the database actor. An allowed permission exercise is explicitly marked as a rehearsal. Replaying it after a policy change requires a new check. An identical mutation retry returns its historical receipt without another write.

Only the provisioned owner can save a role and add or remove assignments. Evaluate each exercise against a current resource grant. Serialize assignments with decisions. Preview saved permissions and require a save or discard before assigning a modified role. On directory deactivation, end sessions and retain the assignments for audited removal. Require removal before reactivation. Record directory changes in their own immutable history under the same policy revision. The server records a bounded reason, operation, actor, target, scope when authorized, UTC time, decision and revision in the [restricted journal](../../packages/database/migrations/006-staff.sql). A stale client must read again. The exercise checks authority only. It cannot change billing, publish a model or confer a right on a subsequent request.

### Integration prerequisites

Before connecting real services, qualify persistent key custody and rotation across instances, storage protection for session and device proofs, bounded cleanup and retention of claims and failed events, and controls on issuance, resends and provider callbacks. Verify recovery does not reveal account existence. Require attributable directory operators, bounded authentication-event auditing without sensitive payloads, reliable scheduled notice processing, durable deduplication and expiry reconciliation. Keep the restricted journal outside the staff view. A separate read capability, scope and retention decision would be needed for an audit viewer. Follow [integration entry](../roadmap/entry-review.md#real-integration) and the [delivery profile](hodemail.md).
