---
name: portal-review-access
description: Review Portal tenant isolation, device authority, staff actions, privacy, revocation and audit evidence in design or authorized changes.
---

# Portal review access

Identify actor, selected owner, resource, action, processing location and intended recipient under the [authority matrix](../../../docs/reference/access-control.md). Mark which facts come from trusted current state.

Compare the permitted journey with a second tenant, removed membership and revoked staff grant using authorized synthetic examples. Inspect read, mutation, queued continuation, download, email and cache projections. Check that support notes and private rates cannot enter customer views.

For [account changes](../../../docs/reference/access-control.md#private-authority-profile), test a pending challenge, an approved but unconsumed grant and a live session through cancellation, revocation, recovery and restore. Require fresh evidence for linking and a new decision after staff revocation. A repeated poll may identify a consumed grant by receipt but must never reissue the credential. Match duplicate device labels by reference. Verify that an unsaved role edit cannot grant a different set of permissions and that a changed revision invalidates an open confirmation. Follow the [local runbook](../../../docs/runbooks/development-environment.md#reproduce-locally) for the isolated suite.

For [spending permissions](../../../docs/reference/service-contracts.md#spending-permissions), revoke authority after queueing or reserving and verify that a stale view cannot permit new spending. For Enterprise compare an authorized payer with a technical contact, administrator without the funding grant and a payer from another organization.

For [F14](../../../docs/reference/commerce.md#subscription-refund-review), exercise the personal billing owner's pending withdrawal. Refuse a support agent acting as the owner, a second tenant, a stale case revision and a customer attempting payout approval. Check that withdrawal cannot restore revoked spending authority or grant payment consent.

Where multiple journals record staff changes, reuse one operation across action types in both orders and concurrently. Verify one durable decision per actor and operation.

For the [campaign desk](../../../docs/reference/access-control.md#private-campaign-authority), test editing, publishing, expenses and reporting with independent grants. Expire the first submission before the journal commits. Lose a write reply, expire the session during recovery and sign back in as the same operator. Verify the original decision is checked. Hide details on grant loss and clear recovery on explicit sign-out or a different operator. Expire the session while waiting for the campaign lock and verify that no terminal conflict consumes the decision.

For [queued email](../../../docs/reference/hodeconnect.md#failure-and-recovery), revoke recipient authority after acceptance, restore access before the next worker tick and interrupt cancellation. Verify that old work stays stopped, status reads remain available during writer backoff and restore reconciles pending keys before reopening. Return a late cancellation refusal to a retryable message state. Check cancellation again under the original key. Join a complaint across a restore and reject a nonempty page that repeats its cursor. Lose acceptance before an approved policy rotation. Use the old receipt policy for reconciliation and the current grant for discovery. Verify that a later proof during a status outage cannot turn an uncertain result into a confirmed cancellation in the customer or staff delivery summary. Repeat with a stale status at the same revision and require agreement before clearing uncertainty.

Trace credentials, model payloads, media and payment details through [data handling](../../../docs/standards/security-and-privacy.md), including logs and recovery. Repeat local identifiers across owners. Verify that private metrics count each scoped attempt once and that exported aggregates contain no owner identifiers. Verify the decision remains attributable without storing sensitive input.

Report evidence, uncertainty and required containment privately under [security reporting](../../../SECURITY.md). Limit review to the requested material and authorized environment.
