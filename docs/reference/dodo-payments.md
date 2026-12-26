# Dodo Payments and the merchant boundary

**2026-12-25 · Individual checkout · Portal engineering · P06-01 through P06-07**

[Owner direction](../decisions/0019-merchant-boundary.md) · [Product rules](commerce.md) · [Operating checklist](../runbooks/merchant-qualification.md) · [Evidence](../roadmap/p06-evidence.md#dodo-protocol-rehearsal)

Dodo Payments is the first intended Merchant of Record (MoR). The product owner selected it for preparation. The implementation is a private protocol adapter. The running API has no Dodo HTTP client, public webhook receiver, external redirect or credentials. The [exchange](../../apps/api/src/checkout/dodo/protocol.ts) consumes relative operations and returns local responses. The [independent fixture](../../tests/fixtures/dodo.ts) simulates a merchant and supplies synthetic enrollment records. Production activation requires additional work.

The linked public API pages were reviewed on 2026-12-25 against the published OpenAPI revision `1.128.19`. Recheck the schema and use approved examples from the intended merchant before binding.

## Responsibilities

| Concern | Portal | Merchant boundary |
| --- | --- | --- |
| Offer | Plan, cadence, consent, quote expiry, top-up range, eligibility | Check product, legal recipient, currency, taxes and recurring price before handoff |
| Settlement | Store the order first. Authorize one send. Post a term or purchased lot with one immutable outcome | Authenticate notifications, map external references, read payment and subscription state |
| Administration | Require separately authorized decisions for a change, reversal or payout | Read refund and dispute facts. Quarantine conflicts. Never convert a case into a new purchase |
| Documents | Reauthorize the payer on open and download. Keep the original quote | Return issuer PDF bytes for the matched payment. Never store an invoice URL in a message |
| Communication | HodeMail owns Portal messages. Retain one local notice per purpose | Resolve mandatory issuer mail, reminder, recovery and duplicate suppression before delivery |

Portal keeps P04 as its only balance ledger. Leave external wallets, credit issuance, automatic credit refills, usage meters, add-ons, discounts, license keys and independent retry workers disabled in this profile. No Portal account, credential, prompt, card or personal billing address appears in a correlation key.

## Product mapping

Use one immutable configuration per payer and merchant catalog revision. The server supplies scope, business, brand, customer, a verified recipient, a scoped method grant list and eleven product references. Never accept these bindings from a browser. See [configuration and request validation](../../apps/api/src/checkout/dodo/protocol.ts) and the [Portal price table](../../packages/contracts/src/checkout.ts). Amounts below are pre-tax USD cents.

| Plan | Monthly product | Annual product |
| --- | ---: | ---: |
| One | 1000 | 10000 |
| Plus | 2000 | 20000 |
| Pro | 5000 | 50000 |
| Ultra | 10000 | 100000 |
| Max | 20000 | 200000 |

Use distinct recurring products with a frequency of one Month or one Year. No trial. Annual payment buys twelve monthly windows. Use a separate one-time [dynamic-price product](https://docs.dodopayments.com/developer-resources/dynamic-pricing-checkout) with a minimum no higher than 500 cents. The API fixes one item and quantity one. Verify that a customer cannot edit a dynamic amount in hosted checkout before accepting this approach. Reconfirm the precise 500–20000 range with Dodo. Disable purchasing-power and local currency overrides. Always check USD at preview and payment even with an explicit billing currency.

## Order protocol

1. The [customer service](../../apps/api/src/checkout/service.ts) checks a live personal session and membership and records the five-minute quote. The owner confirms that quote. A recharge uses its own eligibility, confirmed tax, balance crossing and monthly cap. Reserve the order, originating method and product together before start. Only the successful creating call can dispatch.
2. Read the [product](https://docs.dodopayments.com/api-reference/products/get-products-1), any [saved method](https://docs.dodopayments.com/api-reference/customers/get-customer-payment-methods) and [preview](https://docs.dodopayments.com/api-reference/checkout-sessions/preview) outside the member lock. Use the same cart, recipient and payment instructions for creation. Confirm pre-tax subtotal, gross, tax, cadence and recurring amount. For the synthetic profile interpret `total_price` as pre-tax and `current_breakup.total_amount` as gross. Obtain taxable and zero-rated examples to confirm that interpretation. An unavailable or changed preview cancels the unsent order. Do not silently change the quote.
3. Recheck membership, session, method, quote, outstanding usage and automatic authority after preparation. Initiate the in-process exchange under that lock and await its result outside. [Create a checkout](https://docs.dodopayments.com/api-reference/checkout-sessions/create) with one durable Portal payment UUID as both Idempotency-Key and metadata.portal_payment. The request never contains the owner scope. A timeout, invalid reply or interrupted commit after start leaves the order pending. The [idempotency window](https://docs.dodopayments.com/api-reference/idempotency) is limited. Never resubmit on a timer, even inside that window.
4. A hosted grant opens the reserved test origin only. A saved grant requires a mapped method of the same customer, confirm enabled and address details. Automatic purchases additionally require recurring capability and independent consent. Never substitute the renewal backup. A revision, session or authority change during preparation stops dispatch.
5. A [session read](https://docs.dodopayments.com/api-reference/checkout-sessions/get-checkouts) can discover a payment. A browser return, checkout expiry or GET by itself cannot grant access. The [session guide](https://docs.dodopayments.com/developer-resources/checkout-session) allows delayed outcomes. Continue lookup after the link expires. Keep issuer session links and all private documents out of logs and analytics.
6. Match an authenticated final delivery against an independent [payment read](https://docs.dodopayments.com/api-reference/payments/get-payments-1). Match business, brand, customer, country, amount, currency, tax, metadata and external identifiers. Funding requires the exact one-time cart. Initial subscriptions require a new charge, one [active subscription](https://docs.dodopayments.com/api-reference/subscriptions/get-subscriptions), the correct product and frequency, and a full service period. Keep the original settled order immutable when later renewals or cancellations change subscription state.
7. Apply the verified result through [existing settlement](../../apps/api/src/checkout/outcomes.ts) exactly once. Independent scopes or merchants cannot share a payment. An open usage hold can defer the paid term. Retain the same proof for a later lookup. Under [ADR-0018](../decisions/0018-isolated-checkout.md) the private journal starts the term on application. A delayed posting can therefore move the Portal anniversary past the issuer's billing date. Reconcile both schedules before permitting real renewal. Resolve an unknown result with evidence, never a replacement order.

## Delivery contract

The private [verifier](../../apps/api/src/checkout/dodo/events.ts) follows [Dodo Webhooks](https://docs.dodopayments.com/developer-resources/webhooks) and the [Standard Webhooks specification](https://github.com/standard-webhooks/standard-webhooks/blob/main/spec/standard-webhooks.md). It accepts original bytes, a trusted clock and one or two decoded test keys. Verify message ID, Unix timestamp within five minutes and v1 HMAC over the original signed content before JSON decoding. Bound the body to 256 KiB. Separate signing time from event occurrence. Keep only a digest, delivery and local event identities, normalized state, time and payment or case reference. Never persist the original payload. The test harness supplies the clock. A future receiver must own it.

| Observation | Result |
| --- | --- |
| payment.succeeded | Require the matched independent payment. Preserve the first verified observation for duplicates. Event occurrence is a provisional capture time for private tests. Dodo must confirm the authoritative capture time for filing, FIFO and monthly caps. |
| payment.failed or payment.cancelled | Match independent final evidence. Keep prior rights. Never translate a transport error or expired session into a decline. Verify actual retry and session finality before binding. |
| Processing, further authentication, partial capture or missing proof | Continue status lookup. No automatic resend. Qualify customer action and 3DS before enabling saved methods. |
| Duplicate ID with different content, conflicting final, wrong customer or product | Refuse or quarantine. Preserve prior postings and prohibit another collection for a disputed account. |
| Refund or dispute | Retain the verified signal. An unmatched payer-bound reversal must survive linkage delays. Query [refund](https://docs.dodopayments.com/api-reference/refunds/get-refunds-1) or [dispute](https://docs.dodopayments.com/api-reference/disputes/get-disputes-1) evidence. Preserve the dispute amount as reported until its scale is confirmed. No automatic refund or entitlement reversal. |
| Renewals, plan changes, on-demand charges, payment method updates, subscription lifecycle notifications | Exclude from initial-purchase processing. Qualify separately in [P07](../roadmap/p07-subscription-lifecycle.md). |

For initial outcomes the verifier accepts `payment.succeeded`, `payment.failed` and `payment.cancelled`. For case review it accepts `refund.succeeded`, `refund.failed` and the `dispute` events for opened, challenged, accepted, cancelled, expired, won and lost. An unresolved or unsupported event requires investigation. Do not infer a successful reversal or resume collection from a closed case notification alone.

The [event catalog](https://docs.dodopayments.com/developer-resources/webhooks/intents/webhook-events-guide) covers more families than this profile. Subscribe only to supported final payment and claim events during the corresponding qualification. Separate inbound acceptance from later fulfillment. Return success only after durable receipt. Track failures and replay from the inbox. No public listener runs here.

## Documents and settlement

The customer can review Portal's original quote and request a protected [payment invoice](https://docs.dodopayments.com/api-reference/payments/get-invoice) as an attachment. Refresh the payment identity, invoice number and session before release. A delayed invoice can be retried. A review hold blocks download. The test PDF is a synthetic byte sequence. Confirm legal numbering, tax details, retention and [refund receipts](https://docs.dodopayments.com/api-reference/refunds/get-refund-receipt) with the issuer.

[Reporting](../../apps/api/src/checkout/dodo/reports.ts) compares a scoped payment with [payout detail pages](https://docs.dodopayments.com/api-reference/payouts/list-breakup-details) and separately supplied expected fees and batch total. Only fully attributed, unconverted USD charges and fees qualify in the narrow comparison. Reject duplicate lines, unexplained residuals, currency conversions, unsupported events or an incomplete scan. A failed comparison means manual reconciliation. The test comparison proves neither a fee schedule nor a bank transfer.
