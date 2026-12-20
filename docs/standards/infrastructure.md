# Environments and deployment controls

**Product Phase 2 · Build Phase 5 · 2026-12-19 · Design baseline**

## Environment separation

| Environment | Permitted inputs | External effects |
| --- | --- | --- |
| Local and automated checks | Disposable synthetic fixtures and stub services | Local capture of mail, payments and model traffic |
| Integration and staging | Isolated test accounts, dedicated test stores, reviewed endpoints | Only authorized test integrations within approved scope |
| Production | Approved release artifacts, scoped identities and reviewed policy | Live operation under the applicable release authority |

Separate domains, cookies, credentials, webhook registrations, queues, databases, backups and telemetry by environment. Reject ambiguous or mixed settings before starting a service. Browser bundles receive only explicitly public configuration. Keep private infrastructure details and credentials outside source and build logs.

## Delivery criteria

- Record source revision, dependency lock, service artifact, configuration revision, migration requirements and supported companion versions. Verify the artifact actually promoted is the one reviewed.
- Review infrastructure diffs for exposure, data residency, state loss, service interruption and cost. Document how to restore state before replacing a persistent resource.
- Keep readiness bounded and independent of optional integrations. Drain streams before restart. An unavailable provider should not erase local user access or make unrelated routes appear unavailable.
- Validate alert ownership, secret rotation, independent backup access, restoration, writer isolation and approved spending limits before accepting the environment. Check UptimeFinch boundaries with fixtures during P01. Require [joint continuity evidence](../roadmap/verification.md#uptimefinch-acceptance) during P10.
- Exercise deployment and rollback with the previous supported consumer. A service rollback may not reverse confirmed payments, revive a disabled model or reinstate revoked access.

Use the [operations design](../architecture/operations.md), [release runbook](../runbooks/release.md) and [recovery rehearsal](../runbooks/recovery.md).
