# Portal ADR-0012 — Private account and device authority

**2026-12-21 · Accepted for P02 isolation only** · Codex, delegated Portal engineering decision. [ADR-0007](0007-isolated-development.md) controls scope. [Account requirements](../roadmap/p02-accounts.md) and [access contract](../reference/access-control.md) control behavior.

## Context

A preview cannot establish session custody, prevent concurrent grants or demonstrate revocation. The public builds must still work under the existing no-connection policy. [ADR-0008](0008-isolated-toolchain.md) and [ADR-0009](0009-private-recovery.md) qualified the stack for P01 alone. Neither selected an identity service.

## Decision

Extend those pins and the disposable writer to P02 only. Qualify Better Auth 1.7.31 with its Drizzle adapter, [email OTP](https://www.better-auth.com/docs/plugins/email-otp) and [device authorization](https://www.better-auth.com/docs/plugins/device-authorization) on Bun. The [candidate rehearsal](../roadmap/p02-evidence.md#inputs) covers adapter migration, explicit linking, origin checks, session separation and revocation. Use the library for session issuance, signed cookies and codes. A local issuer supplies synthetic verified claims to server code only. Never mount the library's general handler, accept identity assertions from the browser or configure an external provider. Use separate staff trust and a strong user-verified sign-in requirement. Qualify real authenticators separately.

Use the [private authority profile](../reference/access-control.md#private-authority-profile) on reserved test origins. Only the harness maps these origins to the in-process API and captures messages. Retain the static sample on existing origins. Keep React, native controls and explicit server refresh. A router or query cache adds persistence and invalidation work across identity changes without a current requirement for cached navigation. No new client dependency.

The offline candidate adds twenty MIT packages including Better Auth core, adapters, utilities, JOSE, cipher and hash libraries and Kysely alongside existing database and validation pins. The [lock](../../pnpm-lock.yaml) owns exact versions. No new install hook. Disable library telemetry and logging. Portal engineering owns patch evaluation, licensing and transitive review at every pin change. Assume no LTS guarantee. Requalify Linux separately. Keep identity data inside the private process and disposable storage. No production support, retention policy or redistribution decision follows.

## Alternatives and consequences

Keeping only a memory store loses transactional races and restart evidence. A hosted provider brings data transfer, external credentials and commercial obligations before P00-07. A bespoke authentication protocol is excluded. PostgreSQL transactions and explicit scopes add locks and schema maintenance but allow atomic Free provisioning and revocation checks. Bound lock waits, keep network work out of transactions and test contention.

Expand after P01 migrations, verify the adapter with fresh and restored data, enable the private service, then the matching clients. On disagreement stop new access, return to the static preview and retain expanded storage. Invalidate transient proofs and reconcile revocations before any restore resumes service. Reopen on a changed issuer, audience, runtime, trust boundary or schema. [P00-07](../roadmap/entry-review.md#real-integration) and integration review precede real bindings.

## Amendment for the PR 2 review

**2026-12-22 · Codex · Portal engineering · Accepted for the disposable P02 implementation under the existing delegation.** This reopens the schema, proof and client delivery provisions above. The [review](../roadmap/p02-review.md) covers the same pinned runtime, private issuer and audience. No commercial rule, public client contract or external integration changes.

- Separate sign-in and recovery by address and purpose in both the cooldown key and the verification store. A shared row lets a new sign-in interrupt a pending recovery. Use the existing process secret for keyed verification with separate domains. Count failed verification even on client disconnect. Require a new proof after a restart. The extra cooldown slot permits one request for each purpose per interval. Reassess aggregate quotas and key custody before real delivery.
- Expand 004–006 only on a fresh disposable writer. The [access profile](../reference/access-control.md#private-authority-profile) binds device targets, records warning acknowledgement, constrains role grants and keeps one active staff owner. A historical mutation receipt and a current permission exercise have different lifetimes. A separate staff logout clears its local session without looking up customer providers.
- Require [custodian verification](../runbooks/recovery.md#account-restore) before handing a restored writer to application code. A test-only cleanup step inside the consumer would allow another caller to bypass invalidation. A mismatch costs private disk space until the operator finishes inspection. Stop on disagreement and keep the existing static pair available.
- Compile private browser entries only in memory during the rehearsal. A reserved-origin runtime check alone leaves unnecessary private client code in published assets. This costs one additional compilation per workspace during the account test. Roll back by running the matching earlier source, schema and browser checks on a new disposable cluster. Never downgrade retained history in place.

Portal engineering must reassess these choices before any persistent deployment, independently deployed private consumer or shared identity store.
