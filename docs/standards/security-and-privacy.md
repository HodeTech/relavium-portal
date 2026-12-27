# Security, privacy and audit

**Product Phase 2 · Build Phase 5 · 2026-12-19 · Design baseline**

## Review by data path

Identify the actor, tenant, operation, asset, destination, authorization owner and minimum data needed. Check browser, API, gateway, internal events, vendor, telemetry, exports and backups. Document how a changed role, revoked device, lost connection or withdrawn route affects the next action. Apply [access control](../reference/access-control.md) at the service boundary.

| Data | Allowed handling | Excluded destinations |
| --- | --- | --- |
| Provider credentials | Approved gateway workload and managed secret custody with access history | Browser, client, worker payload, reports, examples and logs |
| Session and device proofs | Scoped identity flow and protected host storage | Public Catalog, analytics, support notes and terminal history |
| Model context or generated output | In-flight processing on approved routes. Local host retains history. | Durable Portal jobs, reverse-proxy logs, traces, error reports and backups |
| Payment data | Merchant-hosted entry and scoped processor references | Raw card details, customer-visible internal cost and unrestricted exports |
| [HodeConnect](../reference/hodeconnect.md) | Scoped server identities, reviewed direct copy or approved templates, minimum authorized data and protected recipients | Direct supplier calls, shared project keys, browser or CLI credentials, message contents and addresses in telemetry |
| Customer communications | Restricted support context and authorized delivery | Public records, unrelated organizations and automatic attachment of prompts |
| Internal audit and policy | Authorized staff record, redacted before and after, reason and decision | Customer UI and unbounded operational logs |

## Controls and proof

- Use established identity and security mechanisms for sessions, origin protection, request verification, secrets and transport. Avoid custom security primitives. Restrict browser origins and service destinations to reviewed deployment configuration.
- Verify membership on every action including queued jobs, exports, document downloads and support references. Check both allowed and denied cases using synthetic identities. Revoke cached access on scope changes.
- Maintain a dated [integration record](../reference/integration-evidence.md). For alternate routes re-evaluate data classification, hosting and consent. Respect current Product ADR restrictions.
- Audit privileged changes with actor, tenant, action, target, prior and resulting revision, reason, outcome, UTC time and correlation reference. Protect history from ordinary edits. Evidence of denied operations must not leak the protected object.
- Require a focused independent review for changes affecting authority, money, external egress, retention or recovery. Record evidence and open risks. Escalate sensitive reports through [private reporting](../../SECURITY.md).

Retention periods, processors, permitted markets and customer notices require actual P00 review. A planning entry cannot establish compliance.
