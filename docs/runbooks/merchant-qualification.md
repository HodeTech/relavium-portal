# Qualify an individual merchant

**2026-12-26 · Portal engineering · P00-02, P00-06, P00-07, P06 and P07**

[Decision and rollback](../decisions/0019-merchant-boundary.md) · [Dodo protocol](../reference/dodo-payments.md) · [Entry review](../roadmap/entry-review.md#real-integration) · [Reconciliation](reconciliation.md)

## Current operating state

Only the private profile is available. Use the [development runbook](development-environment.md#isolation-check) and repeat `pnpm run test:ledger`, then `pnpm build` and `pnpm run test:accounts`. Read the [fixture](../../tests/fixtures/dodo.ts), [protocol tests](../../tests/dodo.ts), [order tests](../../tests/checkout.ts) and [browser checks](../../tools/accounts.mjs). No merchant credentials or dashboard changes are needed. The visible continuation link targets a reserved `.invalid` address. No external payment session is created.

Use a fresh disposable database with the full migration chain, including checkout 014, issuer routing 015 and checkout guards 016, in order. The private v2 fingerprint includes the complete enrollment. Preserve the old reader and configuration for any existing v1 cases. Do not overwrite a previous fingerprint, reassign a method slot or treat applying 016 as migrating an enrollment.

## Commercial decision

The owner chose Dodo first. [Merchant acceptance](https://docs.dodopayments.com/miscellaneous/merchant-acceptance) includes SaaS and AI products but excludes unauthorized resale and lists stored value and infrastructure credits among unsupported activities. A [credit-based AI example](https://docs.dodopayments.com/developer-resources/build-an-ai-api-platform-with-credit-based-billing) cannot qualify this offering. Do not assume either acceptance or rejection. Keep these requirements intact for written review.

| Who | Required evidence before real work |
| --- | --- |
| Owner and advisers | P00-01 selling entity, supported territories, receiving bank, invoice issuer, tax obligations and settlement currency |
| Owner and Dodo | P00-02 dated agreement and explicit treatment of Relavium Access, API margin, end-user value, non-expiring top-ups, gifts, independent automatic funding, saved methods, renewal backup, disputes and refund rights. Clarify the boundary between service use and stored value. Include USD checkout and optional wallets |
| Owner and model providers | P00-03 written routing, resale and processing permissions for each route. Include Free use and paid usage |
| Portal and owner | P00-04 handling, retention, privacy and disclosures. P00-06 reviewed tax, rounding, service dates, refund clock, automatic cap, settlement and worked examples. Resolve any mismatch before changing the product |
| Decision owner | All [P00-07 prerequisites](../roadmap/tracking.md#p00) and a dated Accepted decision covering each environment. Record only restricted evidence references. Live funds still require P10-05 |

### Questions for written review

Use the following as an unsent brief. Add the verified entity, website, actual service regions and supported routes before submitting through an approved channel.

> Relavium is a local developer tool. With Relavium Access, users can opt into inference routed through approved model providers. We set a customer price that includes a margin. We plan to offer personal monthly and annual subscriptions, plus one-time USD 5–200 prepaid purchases. The purchased balance is non-expiring, non-transferable and usable only for our service. Users can separately authorize automatic purchases with a threshold and monthly cap.
>
> Can you confirm in writing whether this offering qualifies under your rules for AI services, API resale, infrastructure credits and stored value? What evidence of provider rights do you require? Please assess subscriptions, purchased usage, promotional grants, gifts and automatic purchases separately. Identify any unsupported countries, currencies or methods.
>
> Can we enforce a fixed USD amount per order, independently revoke saved-method consent, restrict a backup method to a failed renewal and control retries and reminders? Please confirm the authoritative payment timestamp, invoicing and credit note responsibilities, reversal rules, fees, reserves and payout currencies. Please include the treatment of partial subscription refunds and unused top-ups filed within 168 hours, subject to mandatory remedies.

Record each response against the capability matrix with the applicable merchant entity, territories, effective date and evidence reference. Return any rejection or proposed product change to the owner. Never submit customer records, provider credentials or raw agreements with a public issue.

## Binding work after approval

These are future tasks. The private adapter does not contain a network switch.

1. **Isolate accounts.** Separate test and live merchant accounts, business and brand identifiers, customer mappings, catalogs, API credentials, callback signing keys, endpoints, queues, trust roots, data stores and dashboards. Follow [API authentication](https://docs.dodopayments.com/api-reference/introduction). Bind each receiver to an environment, issuer and signing-key set before processing any customer claim. Reject unknown endpoints or cross-environment references before dispatch. A private fixture's two-key overlap cannot qualify shared merchant routing. Keep credential issuance, rotation and in-place revocation under server custody. Never log raw error bodies, inbox bytes, checkout links, documents, tax identifiers or card fields.
2. **Bind transport.** Implement the authenticated server-side exchange and webhook ingress in the approved environment. Match the reviewed version of the public API. Permit only approved operations and origins. Set a whole-operation deadline, body limits before parsing and low bounded concurrency. Disable automatic write retries, redirect following and detached tasks. Use a durable handoff queue or equivalent ordering that keeps outbound waits out of database transactions and preserves authorization through start. The synchronous local callback cannot be replaced with an awaited HTTP call under lock.
3. **Bind enrollment.** Map [customer creation](https://docs.dodopayments.com/api-reference/customers/create-customer) to one verified billing owner. Resolve existing customers by retained identity. Never bind by email alone. Match personal recipient or legal name, verified tax ID, billing address and postcode. Rehearse hosted enrollment, additional authentication, local grant creation, removal, vault deletion and the [renewal method](https://docs.dodopayments.com/api-reference/subscriptions/update-payment-method). The private profile uses synthetic pre-enrolled references. Removing a fixture reference does not revoke an external mandate.
4. **Verify catalog and checkout.** Compare all ten subscriptions and the dynamic item with [product mapping](../reference/dodo-payments.md#product-mapping). Qualify taxes with US, DE, GB and TR examples only where authorized. Refuse unsupported regions. Test country changes, B2B evidence, tax-inclusive rounding, method eligibility, currencies and changed price between review and charge. Replace reserved returns with allowlisted Portal routes. Retain the exact validated hosted capability in a protected expiring store. Do not derive a real provider URL from a session ID.
5. **Verify outcomes.** Use original signed bytes, trusted clocks, the correct business and rotated signing material. Test replay, premature claims, events before API response, missing metadata, delayed payment after checkout expiry, authentication needed, cached errors, stale reads, partial capture, order rollback and restored lookups. Resolve issuer-to-payer routing before ingest. Acknowledge only durable receipt and run a supervised reconciliation process. Resolve old unlinked rows against independent evidence. Alert on unresolved age, unmatched payments, delayed invoices, failed webhooks and differences. Operational metrics contain counts and ages only.
6. **Assign one owner per side effect.** Confirm collection schedules, reminders, renewal retries, [Dodo recovery mail](https://docs.dodopayments.com/features/recovery/subscription-dunning), Portal suppression and [HodeConnect](../reference/hodeconnect.md) delivery. Disable parallel renewals. Restrict merchant self-service actions that bypass Portal consent. Exercise the P07 three-day rule, payment-method updates, upgrade credit, pauses, cancellation, backup, [refund deadlines](https://docs.dodopayments.com/features/transactions/refunds) and [dispute responses](https://docs.dodopayments.com/features/transactions/disputes). Reconcile issued documents and reversals with statements and bank totals. No automatic cash movement follows a notification.
7. **Promote separately.** Capture test evidence and repeat the [release checks](release.md) before provisioning live credentials. Recreate and compare live resources using their own IDs. Keep collection closed until the individually approved controlled purchase. Verify payout, invoice, delivery, refund and accounting before public opening.

### Required merchant examples

Collect restricted evidence references for each case after approval. The private tests establish local expectations only.

- Match each preview and final cart, business, brand, tax, discount prohibition, amount and both renewal dates. Confirm the available grant capacity, exact recipient and a usable method before asking the owner to confirm.
- Distinguish occurrence, signature, payment creation and service start. Exercise sub-second truncation, a future delivery, an unsuccessful initial charge with no charge type, a subsequent renewal method change and a cancelled subscription. Confirm the legally relevant payment time before enabling the refund clock.
- Withhold the creation acknowledgement and final delivery separately. Recover the original payment through an independent issuer lookup. Obtain a redelivery and verify one posting without resubmitting the purchase. Prove which lookup mechanism the issuer actually supports.
- Verify an unmatched reversal without a payer before the original payment arrives. Inspect its subtype and independently confirm issuer and payer after restore. Preserve contradictory signals without releasing an invoice or applying an automatic refund.
- Open two distinct invoices as their authorized owners and confirm each document's identity and amount. Reconcile a multi-page payout against independent business, brand, row count, fee attribution and bank totals. Confirm currency scale for both disputes and refunds.

## Payment confirmed without a signed delivery

Use the [private rehearsal](../../tests/checkout.ts) until the entry conditions above are met. Before enabling a merchant, qualify the redelivery procedure and the operator's access for that environment.

1. The [billing reviewer](reconciliation.md#establish-the-comparison) opens a restricted case for the original order. Record the scope, issuer and configuration revision, immutable order and payment references, expected currency and total, lookup time, merchant response reference and status. Check the journal, existing deliveries, refunds and disputes. A successful lookup alone leaves the order pending.
2. Only the operating owner with an explicit grant for that merchant account and environment may request **redelivery of the original final event** from the original merchant. Record the operator, time and request reference. If the signed event is already in the inbox, retry lookup on that order instead. Never create another checkout or submit a charge.
3. The [settlement service](../../apps/api/src/checkout/settlement.ts) verifies the fresh signed delivery and independently looks up the payment again. Apply the [matching rules](../reference/dodo-payments.md#order-protocol). Link the delivery ID and digest to the case and verify one payment outcome, one journal entry for the original order and one notice intent. A duplicate delivery must leave those counts unchanged.
4. If signed evidence is unavailable, keep the case open with the operating owner and escalate to the original merchant. If the records conflict, hold for review. Neither case permits a manual paid flag, a replacement collection or a grant based on a dashboard image. Any reversal requires separately authorized [P07 handling](../roadmap/p07-subscription-lifecycle.md).

## Incident handling and switching MoR

| Situation | Operator response |
| --- | --- |
| Timeout after creating a session | Preserve the order and idempotency key. Look up the original merchant's session and payment. With no usable ID, correlate a verified notification or obtain independent merchant evidence by the original payment reference. Follow [missing delivery recovery](#payment-confirmed-without-a-signed-delivery). Keep unresolved cases pending and escalate for reconciliation. Never resend |
| Merchant unavailable | Stop creating sessions and automatic charges. Preserve status, documents already issued, open claims and paid rights. Restore lookup first. Never route a retry to another seller |
| Amount, currency, recipient or subscription mismatch | Hold new collection for the affected case. Compare immutable quote, payment, tax, service period and journal evidence. Record an authorized resolution with its own identity. Do not edit a prior posting |
| Duplicate sender or recovery mail | Suppress optional messages, reconcile recipient authority and deduplication, then resume one sender per purpose |
| Restore or rollback | Stop admissions. Restore 014 orders, 015 routes, links and deliveries, 016 guards and conflicts and the prior journal together. Invalidate sessions. Compare digests. Reconcile pending payments and claims with the original seller before reopening. Retain the compatible reader and schema |

To add another provider, implement [Merchant](../../apps/api/src/checkout/merchant.ts) and the same proof cases under its own issuer namespace. Keep versioned product mappings and consent interpretation. Repeat contract and commercial qualification. Route only new enrollments to the replacement. The current scope binding is deliberately immutable. Moving an existing customer needs a reviewed successor migration with old-order readers, customer consent, a new method, a single renewal owner, term-end cutover and reconciliation. Do not repoint existing rows, move tokens or let both sellers collect. If qualification fails, disable new enrollment first. Do not delete existing enrollments or change their readers. Preserve both sets of historical references.

For a first-party seller, additionally establish the selling entity, territories, tax calculation and filing, invoicing and credit notes, secure payment processing, consumer remedies, fraud and disputes, evidence retention and treasury. A replacement adapter alone cannot transfer those responsibilities.
