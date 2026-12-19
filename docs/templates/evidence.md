# Task or scenario evidence template

**Product Phase 2 · Build Phase 5 · 2026-12-19 · Design baseline**

For a reviewable result linked from the register. Copy relevant sections into the actual record and replace guidance with observed facts.

## Identity

Record task and scenario IDs, environment, reviewer, ISO timestamp, repository revisions, fixture, release, policy, rate and relevant locale or clock. Identify whether observations are synthetic, staged or live. Reference restricted material by opaque ID.

## Verdicts

Use exactly one verdict per check, revision and environment. Record the evidence type separately. A simulation can pass its own check. It cannot establish a live result.

| Verdict | Meaning | Required record |
| --- | --- | --- |
| `PASS` | Executed and met the stated expectation | Actual result and reproducible evidence |
| `FAIL` | Executed and observed a mismatch | Expected and actual effects, impact and retest |
| `BLOCKED` | A specific dependency prevents a conclusive result | Missing input, owner and condition to resume |
| `NOT RUN` | No execution for this scope or environment | Reason and intended checkpoint |

A blank is incomplete. Only `PASS` satisfies a required check. Keep task states in [tracking](../roadmap/tracking.md) and go or hold decisions in the [release record](release.md) separate.

## Evidence scope

Name the [applicable authorization](../roadmap/entry-review.md), environment, exact inputs, revision and every substitute. For a partial result identify the consuming task, matching interface, missing real check, owner and repeat point. Keep distinct rows for simulation and integration. A simulated `PASS` cannot close an outstanding real requirement.

## Result

| Condition | Expected observable effect | Actual evidence | Verdict |
| --- | --- | --- | --- |
| Initial and final state | State amounts, units, counts and access | Link redacted result and procedure | Choose one [verdict](#verdicts) |

Describe any side effects, exceptions, blocker owner, remaining exposure, retest trigger and next action. Record separate operational authorization if applicable. A blank or unexecuted case carries no pass.
