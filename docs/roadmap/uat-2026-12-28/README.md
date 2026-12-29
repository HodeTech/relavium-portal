# Individual pilot UAT plan

**2026-12-28 · P10-04 rehearsal · Portal development `dcb57a37010ba3e67cfeb728d6fcc208d769f4de` · Codex**

[Final report and open findings](report.md) · [Result by case and environment](results.md) · [Run and review checkpoints](review.md)

**29 December follow-up** · [Fixes, test results and remaining gaps](follow-up.md) · [Engineering actions](actions.md) · [Project owner actions](owner-actions.md)

## Scope and decision

Can a person keep their local workflow, knowingly connect a device, choose a model and pay only for authorized service, then understand, challenge and recover the result? Can staff resolve a problem without acquiring extra rights or losing the financial history? Evaluate the [M6 individual pilot](../p10-pilot-release.md) across Portal, Admin, API, gateway, worker and their readers. Test both English and Turkish. Preserve account-free BYOK. A selected request can carry context. Execution, tools, files and history stay on the host.

- [Walkthroughs](journeys.md) give the setup, actions, assertions and evidence owners for all 48 [product cases](../../analysis/private/product-decisions.md#pilot-walkthrough-and-acceptance-checks). Run every variant, including negative branches. Use the original case as the minimum if it has more detail.
- [Additional checks](controls.md) cover A–I, F01–F23, the F14/F17 variants, K1–K6, checkout boundaries, H1–H7 and Mail 1–5. [Feature checks](features.md) add contracts, lifecycle, operations and usability outside those examples.
- [Task coverage](scope.md) maps every task, including the client and Catalog, to the owning acceptance criteria, product questions and drills. Keep [dependencies and acceptance](../tracking.md) in the register. P10-07 is a later operating review. P11, P12, P13 and additional client hosts have separate decisions. Check that pilot customers do not acquire those capabilities.
- [Review and checkpoint log](review.md) records plan changes and when testing may begin. Start a dated results record for every lane. Keep prior runs when repeating a check. Resume by checking the SHA, register, log and last completed row, then rerun incomplete or affected paths on matching inputs.

## Evidence files

| Record | What to look for |
| --- | --- |
| [Execution](execution.md) | Fixed versions and local commands, browser and restored service tests, 60 purchase paths, merchant restrictions, scheduler and arithmetic checks |
| [Account and staff experience](experience.md) | Identity, devices, authorization, support, localization, accessibility, export and refund wording |
| [Commerce](commerce.md) | Funding, pricing, terms, refunds, invoices, campaign eligibility, redemption, expiry and reporting |
| [Gateway](gateway.md) | Selection, consent, clocks, publication, stream handling, media, recovery and status |
| [Supplementary results](operations.md) | Entry decisions, aggregate controls, mail, build compatibility, operating evidence and release blockers |

## Entry and stop conditions

Use [P00-08](../../decisions/0007-isolated-development.md), the [entry checklist](../entry-review.md) and the [technical inputs](../p09-evidence.md#p10-input-review). Isolated work uses local builds, disposable PostgreSQL, simulated identities, provider, merchant, clocks, mailboxes and status. Use the [private launcher](../../runbooks/development-environment.md), cached dependencies, offline browsers and reserved origins. Pin any optional producer archive. Do not use working files from siblings. Stop the affected path before a real connection, secret, customer record, deployment, service callback, message or charge. Stop on a failed isolation check. Investigate any retained database before cleanup.

P00-07 requires seller, merchant, route rights, processing and controls plan, shared decisions, signed money examples, Phase 1 and dated authority. It is Planned. Record a separate blocked integrated result for each required case. P10-05 requires its own authority and P10-06 a separate decision. No Helsinki action. No external sandbox. A blank or substituted result cannot pass a required gate.

## Run order and test data

1. Independently review journey numbers, inputs, refusal and recovery, all supplements, product rules, conditional prerequisites, release ancestors and links. Reconcile any missing cases before runtime. Capture versions and overrides. Recheck the approved [policy](../../decisions/0016-individual-pilot-policy.md), [operator rules](../../runbooks/release.md) and [handoffs](../handoffs.md).
2. Freeze a clean local source copy. Run `pnpm install --offline --frozen-lockfile`, then `pnpm run coverage` (includes CI). If interrupted, identify the failing stage, repeat it and complete remaining gates. Keep build and artifact readers sequential. Check `pnpm run check:preview`, `node tools/customer-preview.mjs --check`, the offline receiver suite and optional local pairings per runbook. Compare all five manifests and migrations. Keep static, design sample and restored service browser observations separate.
3. For the Portal lane, seed a new owner, unrelated Free owner, former subscriber, two eligible buyers, payer with a business recipient and two devices plus four more. Start staff with no grants. Use separate owner, plan editor, publisher, history reader, ticket assignee, refunder, corrector and campaign roles. Revoke between read and confirmation. For each mutation retry the same intent, change its inputs and reload from another session. Check effective actor, subject, scope, before/after, reason and audit. Compare UI with the underlying read. A denied action must leave the ledger, access and outbox unchanged.
4. Follow J01 → J02 → J03 → J04 → J05 → J08 on one identity with a retained Free call. Run J06–07 against the same approved offer, then withdraw it. Branch from a paid snapshot for J09–17 and J24–35. Preserve a single ticket for J21–22, a single original payment for J26–28 and the paired sale from J38 for J43. Use distinct clean copies for incompatible outcomes. Separate fixtures that cannot carry identity across a boundary supply component evidence only.
5. In parallel after review, assign independent reviewers for accounts, staff and UI, money and campaigns, and publication, gateway and operations. Match assertions to the actual invoked path. Add independent calculations, browser interaction and failure drills. Do not infer exact data, accessibility or connected outcomes from suite names or line coverage. Compare at least one element of each high-risk result to a second source.
6. Verify after restart and rollback. Reconcile by original owner, operation, attempt, source, rate, unit and period. Opening + confirmed additions + corrections must equal final available + protected + settled use + refunds + expirations, counting each event once. Preserve unresolved exposure. No automatic replay. Validate notices, counts and visibility after recovery. Review all exceptions independently before the release recommendation.

## Evidence and sign-off

Use [one verdict](../../templates/evidence.md#verdicts) per named check and environment. Record ISO time, reviewer, scope, input and revision, expected and observed state, redacted test or procedure reference, discrepancy, risk, owner and rerun trigger. PASS requires observed agreement for the stated check. FAIL records a reproducible mismatch. BLOCKED identifies a missing prerequisite or surface. NOT RUN identifies a deliberate omission or later phase and its checkpoint. Split mixed results by branch. A local slice may pass while its complete journey remains blocked. Never count a calculation as a service run. Do not include private payloads, codes, credentials, agreements or raw receipts.

Hold on unexplained money differences, consent or data separation failures, divergent readers, unrecoverable state, blocking usability defects, absent authority or incomplete mandatory evidence. Prioritize possible loss or rights changes first, then blocked journeys and misleading decisions, then presentation. Link the reproduction and required fix to the owning task. Repeat the failed case, adjacent branches and affected downstream checks after changes. Acceptance requires a matching released CLI, Catalog, Portal services, rate, policies, labels, market, mail and status configuration, rollback evidence, accountable reviewers and sign-off. Record candidate, controlled purchase and public opening independently under the [release procedure](../../runbooks/release.md).
