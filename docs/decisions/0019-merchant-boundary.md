# ADR-0019 — Start with Dodo Payments and retain the original merchant

**2026-12-25 · Author Codex · Owner Relavium product owner**
**Accepted for merchant direction and isolated P06.** The owner chose Dodo first and requested a portable boundary with no test or live connection. This amends the parallel shortlist in [P00-02](../roadmap/p00-entry-conditions.md#p00-02-secure-one-payment-agreement) only. Written eligibility, real binding, customer data, settlement and public release remain separate decisions.

## Context

[ADR-0018](0018-isolated-checkout.md) used one synchronous local service with UUIDs and an ordered status revision. A merchant has its own customer, payment, session, subscription, document and delivery references. A checkout may expire before settlement. A provider switch must never move a pending collection, saved method, subscription or refund to another seller. See [checkout sessions](https://docs.dodopayments.com/developer-resources/checkout-session) and [idempotency](https://docs.dodopayments.com/api-reference/idempotency).

## Decision

- Add a server-only merchant interface. Portal keeps pricing, consent, reservations, postings and the customer history. The adapter translates one merchant's product IDs, tax preview, payment evidence and documents. Inject a local exchange with synthetic inputs only under [P00-08](0007-isolated-development.md). No registered public endpoint, network client, keys or SDK in the browser.
- Keep a versioned merchant configuration for new work. Bind saved references to the payer and issuer. Pin the route and offer when reserving. Use one durable economic ID per order. Replay through the recorded merchant or stop. Never fall back to a different seller, a legacy simulator or a new attempt after an uncertain handoff.
- Verify totals before dispatch. Recheck authority after preparation, at the local handoff. Keep waits outside the member lock. Authenticate original notification bytes, retain minimal delivery evidence, read the independent payment and match the immutable purchase before [journal posting](../reference/commerce.md#isolated-checkout). A redirect, expiry, pending checkout, refund or renewal cannot grant an initial purchase. Hold conflicts for reconciliation.
- For a new merchant or a future first-party seller, implement the same interface, provide separate agreement, tax, dispute, document, retention and payout evidence, qualify the contract tests, then change only new enrollment. Retain prior readers, mandates and accounts for reconciliation. Require new customer consent for a move. No simultaneous collection for a term.

## Consequences

A provider SDK throughout Portal would simplify initial code but couple financial records and browser behavior to vendor releases. A second wallet would duplicate P04 authority. An internal seller from day one would also require invoicing, compliance and dispute operations. A small adapter costs extra mapping and evidence storage but keeps one ledger and one place to enforce consent.

Expand through 016 before enabling the reader. Keep the old fixture for unbound rows. Stop new dispatch and drain incompatible readers before switching or rolling back. Preserve routed rows, lookup, webhook history and access to old documents across restores. Never downgrade an active routed writer to a pre-route reader. Revisit the transaction boundary before adding an outbound transport. [Entry review](../roadmap/entry-review.md#real-integration) still applies.

## 2026-12-26 amendment · enrollment and recovery

The product owner's 25 December instruction selected Dodo as the first merchant and required a replaceable interface. This supersedes only the parallel merchant shortlist. Preserve K5 purchase bounds and filing rules. The qualification agreement remains open.

Apply 014 → 015 → 016 even for local orders. An unbound fixture may continue on the local service only while it has no merchant enrollment. Stop incompatible writers before enrollment. Retain the exact original configuration for old orders. A revised catalog or vault configuration requires a separately reviewed enrollment transition. Never select a fallback for a bound customer. Signed delivery evidence and an independent payment lookup must agree before posting. A discovered reference permits lookup and claim inspection only. Record conflicting observations and block further settlement. A suspended account may retain evidence for reconciliation but cannot receive entitlements or notices while inactive.
