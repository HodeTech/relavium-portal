---
name: portal-contract-change
description: Review or plan a change to Portal APIs, streams, event delivery, persisted records or cross-repository contract compatibility.
---

# Portal contract change

Start with the [contract inventory](../../../docs/reference/README.md) and names of existing readers. Identify the authoritative field or behavior, trust source, owner, unit, version, migration boundary and outcome on unsupported input.

Pin the original wire bytes and the original reader independently of the candidate generator. Check both against their historical revisions before claiming rollback coverage. Compare the old reader to the candidate for successful, stale, missing, duplicated, withdrawn and interrupted input. For versioned readers try a conflicting body at the same revision. Replay a withdrawn release after an intervening release and a restore. For paired examples compare the underlying counts, source presence and scope as well as the visible result. Use pinned inputs without implicit network fetches. Check whether an apparently optional field changes authorization or price. If it does, define explicit version negotiation and safe refusal.

For [spending permissions](../../../docs/reference/service-contracts.md#spending-permissions) trace read, authorization, update, revocation, notification and enforcement separately. Check an older client, duplicate mutation and out-of-order revision. Verify a funding event cannot grant consent or reset a cap.

Use the [F14 and F17 examples](../../../docs/roadmap/verification.md#approved-product-amendments) when changing refund or usage contracts. Verify independent identities for case, payout and new order. Race withdrawal with a stale approval. Compare window states and server reset instants across reader versions. An unsupported client must never infer an idle allowance or initiate a payment from a missing field.

Sequence expansion, reader support, new writer, rollback and eventual retirement. Include delayed events and restore from the previous release. Locate all consumers in the [handoff record](../../../docs/roadmap/handoffs.md).

Use the [contract change template](../../../docs/templates/contract-change.md). Report what remains compatible, what cannot ship together and who must supply evidence.
