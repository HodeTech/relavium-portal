# Data ownership and recovery

**Product Phase 2 · Build Phase 5 · 2026-12-20 · Design baseline**

Use this logical model for migration and contract review. [ADR-0009](../decisions/0009-private-recovery.md) and the [SQL migrations](../../packages/database/migrations) cover the isolated subset. See [storage evidence](../roadmap/p01-evidence.md#storage-and-environments) for restore and role tests and the [correction audit](operations.md#isolated-observation-profile) for traceability. Production types, retention and access require separate review.

| Record family | Writer | Ownership and uniqueness | Recovery source |
| --- | --- | --- | --- |
| Principal, verified identity, device, membership | Identity service | Provider identity in its issuer scope, device per grant, membership per tenant and principal | Revocation and identity history |
| Plan revision, term, seat, consent | Account service | Owner, scope, applicable dates and version. No overlapping active entitlement for one plan context. | Prior terms, confirmed orders and consent history |
| Technical candidate and approval | Catalog importer and authorized reviewer | Source revision, offer identity, exact diff and reviewer decision | Verified publication and recorded review |
| Deployment, rate and release | Release service | Immutable technical and commercial revisions plus independent withdrawal | Approved history, current restrictions and external evidence |
| Operation, attempt, reservation | Metering authority | Logical owner and operation, child attempt, actual send time, effective source and original dispatch window | Durable intent and independently verifiable outcome |
| Posting, lot, grant, correction | Financial service | Economic effect and original reference per source. Append corrections. | Journal and source allocations |
| Subscription refund case | Commerce service | Billing owner, term, original payment and single active case across entry points | Confirmed snapshot, paused durations, later revocations, one withdrawal or staff decision, restored rights or linked payout under [refund review](commerce.md#subscription-refund-review) |
| Enterprise funding | Financial service, organization ledger | Organization, original funding mode, confirmed payment, attempt and posting purpose | Statement of available funds, holds, settlements, corrections and linked liabilities |
| Order, merchant receipt, refund, invoice | Commerce service | Merchant environment, account and external reference plus internal business effect | Merchant confirmations and document history |
| Campaign, hold, redemption, expense | Promotion service | Versioned terms, scoped redemption, expense reference | Hold history, order and actual costs |
| Ticket, public reply, private note | Support service | Tenant, customer and thread with independent visibility | Authorized thread and delivery history |
| Event receipt, delivery, audit | Owning service or scoped consumer | Producer, purpose, actor, target and delivery identity | Durable event and operation evidence |

## Isolation and lifecycle

A tenant-scoped relationship must include owner scope at every lookup, join, cache, export and asynchronous continuation. Revalidate membership when executing new work. Never reuse an account identifier from an untrusted message as an authorization decision.

Keep provider credentials in the gateway secret service and CLI credentials on the client. Store processor references in place of payment details. Model payloads, streamed completions and generated media stay out of durable Portal data. Customer-submitted support text is a separate restricted category. Do not attach raw model input automatically.

Before accepting a data category, name its purpose, processing location, access roles, retention, deletion behavior, backup treatment and reviewer. Resolve competing deletion, tax and dispute obligations at P00-04. Exercise removal from derived views, indexes, active sessions and restored copies. See [data standards](../standards/database-and-migrations.md).

## Isolated storage profile

[ADR-0009](../decisions/0009-private-recovery.md) selects the [local schema](../../packages/database/migrations/001-scope.sql) and [outbox expansion](../../packages/database/migrations/002-expand.sql). Use the launcher’s fresh disposable PostgreSQL cluster. The fixture custodian applies each file as one atomic statement with a two-second lock timeout. Bootstrap owns cluster-wide roles and refuses a rerun, a second database or pre-existing fixture roles. Discard the disposable cluster on failure. No backfill or retirement is required. The new field has a compatible default. Return to the previous explicit-column reader on mismatch.

In this single merchant simulation one immutable scope identifies the individual account, billing owner and tenant. A trusted login is provisioned for one service purpose in that scope. The private socket uses local trust inside an owner-only directory. A user with access to that directory controls the fixture. Never use this as production identity. Only the migration custodian provisions grants. Use separate pools per login. Match each row’s scope and the expected service purpose to the active login grant. Extra service memberships invalidate the binding. Never grant the non-login function owner `p_effect` to another role. Use read committed isolation. Policy evaluation and effect calls reject other isolation levels with SQLSTATE `42501`. Each effect takes a shared lock on its grant and rechecks device authority for usage. The account projection exposes no internal actor or rate. Serialize final synthetic consumption within a scope at read committed. No claim of admission or uncertain dispatch settlement is implied.

The [audit view](../../packages/database/migrations/003-audit.sql) runs with the caller’s permissions. Provision one non-superuser login per scope with the `p_audit` role. It can select only the correction rows and underlying columns used by the view. The fixture superuser remains trusted. Statement triggers reject updates, deletions and truncation of financial and delivery history, including accidental changes by the custodian.

The receipt writer must verify payment and order externally before using this boundary in a future integration. An observed duplicate can have another receipt ID but the same order, operation, amount and payment. Persist the invoice and delivery intent in the same transaction. The worker consumes only the scoped event reference and reads back its immutable purchase. Preserve prior debits. Allow one bounded correction with reason per synthetic usage posting. Keep receipt, operation, attempt, grant and posting identities separate. The [recovery test](../../tests/storage.ts) uses disposable data only. Production retention, external checkpoints and provider reconciliation await P00 and P10.
