# P02 — Accounts, devices and staff access

**Product Phase 2 · Build Phase 5 · Individual pilot · 2026-12-19**

[Roadmap](README.md) · [Status and evidence](tracking.md#p02) · [Verification](verification.md)

Give an individual immediate Free access. Keep identity, device approval, provider selection, spending consent and staff authority separate.

**Product decisions** [78](../analysis/private/product-decisions.md#78-first-pilot-scope), [79](../analysis/private/product-decisions.md#79-first-pilot-access), [83](../analysis/private/product-decisions.md#83-pilot-sign-in-methods), [84](../analysis/private/product-decisions.md#84-connecting-the-cli), [85](../analysis/private/product-decisions.md#85-first-managed-model-selection), [93](../analysis/private/product-decisions.md#93-internal-admin-roles), [99](../analysis/private/product-decisions.md#99-customer-portal-home), [106](../analysis/private/product-decisions.md#106-connected-cli-devices), [107](../analysis/private/product-decisions.md#107-cli-device-limit-for-individual-accounts), [108](../analysis/private/product-decisions.md#108-sharing-an-individual-account), [111](../analysis/private/product-decisions.md#111-customer-portal-and-email-languages).

**For this phase** [Identity flow](../architecture/identity-and-tenancy.md) · [Permissions](../reference/access-control.md) · [Privacy review](../standards/security-and-privacy.md)

**[Isolated development](entry-review.md#isolated-development).** Use disposable individuals, a local identity service and captured messages. Run device approval against a private client. Disable external sign-in, real mail delivery and public registration.

Use [ADR-0012](../decisions/0012-isolated-accounts.md) and the [private authority profile](../reference/access-control.md#private-authority-profile) for the isolated implementation. [Evidence](p02-evidence.md) separates local checks from integration. The [PR 2 review](p02-review.md) records corrections, negative cases and remaining integration work.

**Email.** [HodeMail](../reference/hodemail.md) owns delivery. Require separate sign-in, recovery and device notice coverage, including EN/TR, before integrated acceptance. Keep [the rehearsal](p02-evidence.md#hodemail-preparation) offline.

## Work and acceptance

### P02-01 Create and recover an account

**Depends on** [P01-04](p01-foundation.md#p01-04-establish-tenant-and-financial-boundaries), [P01-05](p01-foundation.md#p01-05-prepare-operating-environments).

Support GitHub, Google and email one-time codes for registration and return. Define safe recovery, account linking, session expiry and revocation. Establish an individual billing owner and one Free entitlement per person’s account.

**Acceptance.** All three entry methods work without an invitation. Replay, duplicate callbacks, conflicting identity links and expired codes cannot create extra entitlements or transfer an account.

### P02-02 Build localized onboarding

**Depends on** [P02-01](p02-accounts.md#p02-01-create-and-recover-an-account).

Provide English by default and Turkish for portal pages and automated customer emails. Show CLI installation, account connection, model selection and the first request guide while keeping every account menu reachable.

**Acceptance.** An empty account can open billing, plans, privacy and support. Only a confirmed successful Managed request switches the default view to usage. Language and display currency stay independent.

### P02-03 Provide device approval

**Depends on** [P02-01](p02-accounts.md#p02-01-create-and-recover-an-account), [P01-03](p01-foundation.md#p01-03-publish-consumer-agreements).

Support the RFC 8628 browser and second-device flow. Display the requesting device and account, require explicit approval, expire or deny attempts and distinguish the device code from email sign-in. Bound polling and rotate session credentials.

**Acceptance.** A terminal can wait without a browser. Pending, denied, expired, replayed and wrong-account approvals yield no usable credential. Approval alone has no usage or billing effect.

**UptimeFinch check.** Use fixtures to distinguish a reachable login page from failed device approval. Keep codes, identities and device proofs out of [service health](../reference/uptimefinch.md).

### P02-04 Manage sessions and sharing signals

**Depends on** [P02-03](p02-accounts.md#p02-03-provide-device-approval), [P02-02](p02-accounts.md#p02-02-build-localized-onboarding).

List devices and last activity, notify on connection and revoke one or all sessions. Apply shared limits across unlimited personal devices. Use corroborated sharing signals to warn first and request verification only on continued evidence.

**Acceptance.** Six devices provide one allowance. Revocation takes effect for subsequent Managed requests. Device count, VPN, SSH or IP changes alone trigger no sharing action. BYOK and local files survive.

### P02-05 Separate staff privileges

**Depends on** [P02-01](p02-accounts.md#p02-01-create-and-recover-an-account), [P01-06](p01-foundation.md#p01-06-establish-observability-and-safeguards).

Isolate admin sessions, require strong authentication and let the owner compose staff roles from individual permissions. Separate review, publication, support, refunds, corrections, grants, campaign expenses and reporting.

**Acceptance.** Exercise positive and negative actions at the API and in the UI. Role revocation takes effect during an open session. Audit each privileged action with actor, object, time and reason.

## Phase exit

An individual can sign in, approve and revoke devices and reach all portal areas. A support assignment never grants financial authority.
