# Contract change template

**Product Phase 2 · Build Phase 5 · 2026-12-19 · Design baseline**

For an interface, data shape, rate basis or behavior change. Copy relevant sections into the actual record and replace guidance with observed facts.

## Producer and readers

Name the canonical reference, producing task and revision, consumer tasks, supported versions and retirement conditions. Explain the before and after behavior including access, unit, default and failure semantics.

## Compatibility evidence

| Case | Producer result | Old reader | Candidate reader | Recovery |
| --- | --- | --- | --- | --- |
| Valid current input | Record outcome | Record observation | Record observation | State fallback |
| Missing, stale or revoked evidence | Record refusal | Check prior behavior | Check safe state | Record refresh |
| Duplicate or interrupted operation | Record identity | Check prior behavior | Check effect count | Record status lookup |

Identify rollout order, withdrawal, rollback, redacted fixture references and owners of each consumer verdict.
