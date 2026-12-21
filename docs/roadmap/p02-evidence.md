# P02 isolated evidence

**2026-12-21 · Codex · development · Darwin arm64 · disposable PostgreSQL and offline Chromium.** [Isolation scope](entry-review.md#isolated-development) and [tasks](p02-accounts.md). English and Turkish, synthetic identities and local message capture only.

## Inputs

| Check | Observed | Verdict |
| --- | --- | --- |
| P01-03/04/05/06 at 36261b3 · pnpm run ci | Repeated [reviewed inputs](p01-evidence.md#isolated-foundation-follow-up) before P02. 61 examples, configuration isolation, builds, offline reversal, scoped grants, concurrent corrections, cold restore and private readiness passed. Consume only these local behaviors. | PASS |
| Real integration | P00-07 and full direct inputs pending. Owners must repeat with qualified providers, mail, CLI, staff authentication and integrated services before acceptance. | NOT RUN |
| Better Auth 1.7.31 · throwaway Bun candidate on 36261b3 | Initial adapter read needed optional credential columns. | FAIL |
| Candidate retest · private PostgreSQL 16.16 | Applied 001–004, allowed only null credential fields, exercised email sign-in, unique issuer link, separate signed Admin cookie context, invalid origin 403 and sign-out invalidation. Use the committed suite for continuing qualification. | PASS |

## Account and onboarding

| Check | Observed | Verdict |
| --- | --- | --- |
| P02-01 local candidate · pnpm test:accounts | Applied 004 after interrupted expansion. Concurrent sign-in gave one success, one refusal. Verified issuer binding, recovery, expiry, revocation and three unique tenants and payers after restore with no posting. | PASS |
| P02-02 local candidate · pnpm build and pnpm test:accounts | Initial keyboard navigation lost focus to a late animation frame. Moved focus at layout commit. Both offline journeys passed at 1180 and 320 CSS pixels with restored service data, keyboard and touch. Only an independent completion changed the default on reload. | PASS |

### Account review round one

Three independent reviewers inspected 36261b3..adf7f40. Recovery discarded the original issuer binding. Preserve inactive ownership and test rejection under a different address. Invalidate sessions on deactivation and run [proof invalidation](../../packages/database/restore-access.sql) before post-restore reads. Test a pending code, an inactive member and explicit re-link. Compare the original worker and ledger digest across interrupted and completed expansion. Run the validated Bun API against the restored writer.

The browser reviewers identified stale language on conflict, retained navigation, a sign-out with a lost response, editable pending mail input, low active-hover contrast and an ambiguous first request. Reconcile after interrupted actions, clear other tabs during sign-out, exercise sign-out failures on both sides of the commit and test the stale currency edit in a second tab. Sanitize proof input failures.

### Account review round two

Two new reviewers inspected 36261b3..a9ecb13. Full local CI and the static preview passed on a9ecb13. The review found that clearing mail cooldowns weakened the restore, and a count comparison could miss swapped owners. Preserve send timestamps, invalidate verification rows and compare a private SHA-256 digest of identity, scope, tenant, account, payer and plan across restore and both returning clients. Append binding and recovery history in the same transaction. Keep private details out of error output.

Test both languages at both widths. Recheck a resumed or expired session, focus the default home and test an interrupted email response followed by a rejected and then correct code. These are private input checks for P02-03 through P02-05. Repeat on changing the API, browser or migration.

## Device and staff inputs

| Check | Observed | Verdict |
| --- | --- | --- |
| P02-01 and P02-02 · fbdb623 · pnpm run ci and pnpm run check:preview | Two reviews and corrections, issuer ownership, immutable journal, cold recovery, restored Bun reader, EN/TR at 320 and 1180 and unchanged preview isolation. P02-03/04/05 consume only these local inputs. | PASS |
| P02-03 private grant · pnpm build and pnpm test:accounts | A headless client waited through pending and slowdown. Rejected a different account, cancellation, denial, expiry and replay. One concurrent poll got the credential. The browser tested a separate verification page. Readiness fixtures separated working login and failed approval. | PASS |
| P02-04 shared scope · same rehearsal | Six independent sessions, one synthetic admission, replacement credentials, last activity, private notifications with replay, single and all revocation, corroboration followed by warning and verification. | PASS |
| P02-05 synthetic grants · same rehearsal | Scoped payment read and support with independent denial of refund and subscription edit. Removed the role in a second browser, refused the stale action and re-read current permissions. Confirmed catalog review without publication. | PASS |
