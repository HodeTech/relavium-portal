# Portal ADR-0017 — Rehearse dispatch against the personal journal

**2026-12-23 · Accepted for isolated P05 after two independent design reviews** · Author Codex · Decision owner Portal under the project owner's delegated implementation authority

## Context

[P03](0014-isolated-catalog.md) checks an offer at stream start. [P04](0015-isolated-ledger.md) protects exposure but permits just one same-route replacement after proof of non-execution. Neither a queued choice nor a provider timeout authorizes a different model. [P05](../roadmap/p05-inference-gateway.md) needs a local upstream, a recoverable status path and evidence for the client owner. [P00-08](0007-isolated-development.md) limits this choice to disposable systems.

## Decision

- Use one private scheduler for all devices and sessions. Age bounded queues, report why work waits and reserve only on admission. Limit concurrent work and rolling request and token exposure per approved pool. Rotation drains a generation without resetting the pool budget. Supply dummy vault capabilities only to a pinned local transport at dispatch. Keep request bytes in transit only.
- Keep [account and spending authority](0003-spend-authority.md) in the API. Use the existing PostgreSQL writer, mirror and [journal](../reference/usage-ledger.md) for all physical attempts. Offer, profile and delivery observations are trusted service inputs. No host can choose a tariff, credential, destination or proof. Recheck device, owner, route, spend basis, cancellation and deadlines before egress. The first committed dispatch intent grants at most one send. After uncertainty keep the hold until evidence arrives.
- Expand private journal input with optional, strictly parsed gateway evidence. Preserve historical command shapes and outcomes. For a tagged attempt only, support one newly admitted replacement under the original authority, region, request bounds and deadline after proof of non-execution or an explicitly replacement-safe terminal failure. Preserve prior costs and subtract them from remaining authority. Reuse [K1–K6](0016-individual-pilot-policy.md). This amends only the replacement restriction in [ADR-0015](0015-isolated-ledger.md) and [held work rule 3](../reference/usage-ledger.md#held-and-uncertain-work) for paired gateway records. Automatic paid fallback requires remaining included headroom, independent consent and no available eligible Free alternative. K6 comparisons cannot suspend an account.
- Use [local observations](../reference/uptimefinch.md) independent of settlement. Reconcile synthetic exports and invoices against attributable attempts. Pass media bytes directly to the local caller. A status lookup never restarts a job or streams saved content. Keep [R5-13](../../../Relavium/docs/roadmap/phases/phase-5-managed-inference.md#r5-13-qualify-the-integrated-cli) and real-service checks open.

## Review conditions

Require a fresh session and matching personal scope and device for each user action including job checks. Recovery reads under the writer role cannot authorize a user. Check both source and active readback, version, release, country, data class and region. Pin the permitted set of current primary offers, original policy, series and class. Refuse stale selections. After recording intent, confirm the same time basis and authority at the transport boundary. Preserve the first included send even when the response fails. Void only with proof.

Report wait reason, estimated delay, actual model, customer funding exposure and pending lookup action without procurement details. Keep first-output timing, generation rate and distinct media counters private. Follow [ADR-0150](../../../Relavium/docs/decisions/0150-prompt-caching-is-a-seam-hint-with-measured-accounting.md) for optional chat hints. Use the five-minute tier with explicit consent, measured support and complete prices. Price each attempt cold. Missing usage remains uncertain.

## PR 5 clarification of dispatch and recovery

**2026-12-23 · Codex · isolated Portal implementation.** Keep the committed intent and synthetic same-instant check. Serialize the last decision and synchronous transport invocation with revocation under the member, device and session locks. Waiting for a provider inside this transaction would stall revocation. A second unlocked read would leave the original race. A local void attests that this single-use permit never started the transport. It is valid only before that handoff. After handoff require attributable upstream proof. A clock failure stops admission. Distributed authority and clock qualification remain open.

Control requests during dispatch can only read status. A finished transport frees concurrency independently of the protected financial exposure. A pending remote job requires independent operating limits before connected use. Separate authoritative cost from host delivery. Authorize delivery again after media control. Discard incomplete media transfers and keep no replay archive. A lost client or revoked session cannot void an attributable bill. Replacement stays within the active call, before any output and on a different authorized offer. A later lookup has no request payload or renewed dispatch authority.

## Alternatives and consequences

Independent per-device queues multiply limits. A distributed scheduler needs lease recovery and shared quota evidence before pilot use. A second attempt store introduces a dual-write recovery problem. Retrying inside a transport hides an economic effect. A durable replay buffer adds unnecessary custody. The chosen process loses waiting work on restart, so callers must inspect status. Recover pending work and drain outstanding capacity before reopening. A production topology, real KMS custody, retention, rate limits, media qualification and joint client compatibility need separate review.

Stop private writers together. Check old receipts with the expanded reader before writing. Earlier strict readers refuse the extension. If rehearsal fails before any new entry, revert to the verified original build. Afterwards retain the journal, stop incompatible consumers and roll forward using [recovery checks](../runbooks/recovery.md#private-usage-recovery). Stop on ambiguous delivery, mismatched history or missing authority. No public protocol, new runtime package, live integration or release is authorized.
