# Data ownership and recovery

**Product Phase 2 · Build Phase 5 · 2026-12-19 · Design baseline**

A logical model for migration and contract review. Storage types, identifiers, retention periods and indexes await P00 and P01 review. No schema or migration has shipped.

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
