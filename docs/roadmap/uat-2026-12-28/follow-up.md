# UAT follow-up for the individual pilot

**29 December 2026 · Codex · isolated P00-08 · release recommendation remains HOLD**

[Engineering tasks](actions.md) · [Owner checklist](owner-actions.md) · [Original report](report.md) · [Dated results](results.md) · [Register](../tracking.md)

Two customer messages changed. The changes do not enable spending, alter refund amounts, move money, change a route, or grant access. The first possible financial effect still requires a later authorized operation. The new merchant and gateway exercises are automated tests. P00-07 remains Planned. Preserve the 28 December results as the baseline.

## Customer retests

| Scope | Verdict | Evidence and limits |
| --- | --- | --- |
| J02 · original picker | FAIL | The [original comparison](gateway.md#spending-state-cross-check) found one label across five states. The new browser regression on the pre-fix UI reproduced the same unconditional confirmation claim even when the spending projection was missing. |
| J02 · isolated picker | PASS | [Model list](../../../apps/portal/src/models.tsx) uses the current account's [effective spending state](../../../apps/portal/src/limits.tsx). [Targeted browser check](../../../tools/model-journey.mjs) on both languages at 320 and 1180 px distinguished opt-in, enabled with insufficient funds, $12 funded, daily cap and revocation. Three included labels remained unchanged. Skip and reopen preserved the choice. |
| J02 · stale read | PASS | A peer notification invalidates the previous funding hint before the read. A scheduled refresh also invalidates expired information. The [reader](../../../apps/portal/src/portal.tsx) restores the effective label only after a valid view. On the final UI, a separate 11:26:00–19 UTC probe held ten expiry reads and ten peer reads, then returned 503. No previous spending assurance appeared in the 40 observations while waiting or after failure. |
| J27 · original refund help | FAIL | The browser assertion on the original app reproduced the purchase charge text on a Turkish 320 px top-up refund. [U6](experience.md#refund-scope-cross-check) also reproduced it in 56 converted views and eight withdrawal steps. |
| J27 · corrected help | PASS | [Refund](../../../apps/portal/src/refund.tsx) requests a refund-specific explanation from [Price](../../../apps/portal/src/checkout-ui.tsx). The amount is calculated in USD. Local conversion remains approximate. Purchase and upgrade estimates still explain a charge. [Account browser](../../../tools/accounts.mjs) checks both contexts, including support, payment history, withdrawal and focus return. |
| J27 · extended component exercise | PASS | Experience reviewer · 11:14:34–45 and 11:16:43–58 UTC. Repeated U6 with 56 TRY and 56 USD controls plus eight withdrawal steps per currency. A further 64 views covered subscription and top-up preview, filed subscription and consumed top-up in EUR, GBP, TRY and USD. All 192 checks passed across EN/TR and both widths. Synthetic views do not prove that every issuer exposes every state. |
| J26–28 and F14 · supplementary observations | PASS | The experience reviewer separately observed 16 eligibility branches across both entry points and 12 case outcomes. At 90% remaining time and 60% rights the $20 example returned $12. A successful withdrawal restored the tested remaining term and retained the original deadline. |
| J02, J16, J27, E and F14 · connected | BLOCKED | Require P00-07, approved routes, installed R5-13 client, merchant evidence and a common candidate. Repeat the end-to-end scenarios including actual selection, authorization, support, return to the original method and restored paid use after Free activity. |

## Browser and accessibility

**PASS · private Chrome for Testing 156.0.8078.4 · 11:21:45–52 UTC.** Used an isolated temporary profile, real browser zoom and intercepted synthetic pages at a reserved origin. At 100%, 200% and 400%, measured 1280, 640 and 320 CSS pixels. In EN and TR, the accessibility tree exposed both paid model labels and the FX help described the associated button. Opened model details with Enter. Checked the pending refund and withdrawal step with focus and touch emulation. Escape dismissed help without closing the dialog, withdrawal confirmation received focus and its accessible description included the no-charge consequence. No horizontal overflow, outside request or page error occurred in this sample.

**NOT RUN · physical accessibility acceptance.** QA still needs a physical touch device and spoken screen-reader review, including staff and pending/error flows. Browser semantics do not establish actual spoken output.

## Linux verification

**PASS · R06c follow-up · 11:16:25 UTC.** All 55 receiver tests passed on an isolated Ubuntu 24.04 arm64 container, including the previously skipped native Caddy and unit checks. Used Caddy 2.10.2, systemd 255.4, OpenSSH 9.6p1, WireGuard tools, jq, Bash and PyYAML. Ran `python3 -B -m unittest -v` from [test-deploy](../../../infra/hetzner/test-deploy/README.md#evidence) without network as an unprivileged user. The test inputs were the local infrastructure, workflow and operator documentation. No host listener or deployment was activated. Local `actionlint .github/workflows/*.yml` and the documented ShellCheck invocation passed.

**FAIL · Caddy 2.6.2 compatibility.** That package rejected `persist_config off` in the [private Caddyfile](../../../infra/hetzner/Caddyfile). The first Linux fixtures also lacked the WireGuard unit template, jq and the operator runbook. The corrected run supplied these and used a cached 2.10.2 binary. Keep the directive. Verify the actual binary on an authorized host before delivery. Local success establishes no remote host state.

## Money and gateway

- **PASS · T06.** [Merchant regression and review worksheet](financial-review.md#t06-regression-evidence). Three unsupported offers were refused without payment, grant or automatic full-price substitution. A separate confirmed ordinary purchase produced one $20 Plus sale even after replay. The real campaign checkout remains **BLOCKED** on written merchant support and qualification.
- **PASS · J16 Portal portion.** [Gateway test and installed client handoff](qualification.md#j16--return-from-byok). The short reset alone was insufficient. A goodwill-funded continuation did not authorize an included-only request. When fully eligible, the same model received one new included send. Stale publication, missing offer, previous plan and revoked device were denied.
- **BLOCKED · R5-00 and R5-12.** Relavium owns the actual client and decisions. The [trial and operating scripts](qualification.md) cover the open shared policy, bilingual scoring, load and independent recovery exercises. The [processing worksheet](processing-review.md) and [financial comparisons](financial-review.md) require review against the actual seller, processor, market and deployment evidence.

## Combined verification

**29 December 2026 · Codex self-review · UTC.** Local macOS arm64, Node 22.23.1, pnpm 10.34.10, Bun 1.5.0, Turbo 2.11.17, frozen offline install. Used disposable copies of `ee22a849f585585175f90f6c0a42c8bafd0f32dc` with the changed application, package, test and tool files. All five manifests recorded input SHA-256 `d9209db7bedb8997df2a5d2a78ecfac60e242a516b17bf80fbed9a54d5bf424f` and lock SHA-256 `e8dc23a466a42db449f97353dee880f700aaf1c0be374606e27c41ae0c940d7d`. Compared the tested source files byte for byte with the working copy.

| Time | Check | Verdict | Observation |
| --- | --- | --- | --- |
| Before combined run | Additional refund instrumentation | BLOCKED | The 120-second seed deadline stopped an augmented ledger run after the eligibility and outcome observations above. No restore credit for that run. |
| 11:20:16–11:28:24 | `pnpm run coverage` including `pnpm run ci` | PASS | Lint on 280 files, types, input checks, stack, five builds, examples, storage, ledger with memory mirror, accounts, staff, devices and private browser journeys. Seed and restore passed under the ordinary limits. Both languages at both widths passed, including two simulated hosted checkout controls. Measured 26,613 of 27,676 workspace lines (96.16%) across 135 files and 5,442 of 5,745 Node tool lines. This percentage measures executed lines only. |
| 11:28:29 | `pnpm run check:preview` with working edits | BLOCKED | The command required clean committed inputs. No change to the gate. |
| 11:28:39–11:31:51 | R19 · `pnpm test:ledger -- <redis-bin-dir> --portfolio` | PASS | Built Redis 7.2.17 from the [pinned and hash-verified source](../../runbooks/development-environment.md#reproduce-locally). Disposable PostgreSQL and a local Unix-socket Redis mirror passed seed and cold restore. The [2,500-account check](../../../tests/portfolio.ts) observed the $1,250 prior-month alert, retained Free access and accepted a new enrollment. A single 60 ms portfolio read is only a local observation. |
| 11:30:41–11:31:10 | Clean fixture · `pnpm build`, `pnpm run check:preview`, `node tools/customer-preview.mjs --check` | PASS | Built a temporary Git snapshot in a separate local copy with no remote. Both static previews passed in EN/TR and the offline customer check completed. All five sets of output file digests matched the combined run. Repeat on the actual reviewed commit before promotion. |

**R15 and R16 · PASS for local comparison.** All six static Portal and Admin paths and digests also matched the pre-fix build at `ee22a84`. The [static entry](../../../apps/portal/src/main.tsx) does not render the private customer flow. Use the account browser evidence above for those changes. The failed [historical comparison](execution.md) with `1143552` remains on record. The original fixture was preserved.

**R20 · PASS for local migration comparison.** `git diff --exit-code b11b561 -- packages/database/migrations` found no differences across 30 tracked migrations. The [previous Master review](../p09-evidence.md#pr-10-merge-verification) recorded 46 previous and 23 additional PostgreSQL repeated-literal suggestions under `plsql:S1192`. Retain the migration history and recheck the current analysis before any delivery. No rules were suppressed.

**R20 · NOT RUN for hosted analysis and Helsinki.** No repository visibility change, external dispatch, upload, remote readback or publication. [Owner prerequisites](owner-actions.md#start-in-parallel) still apply.

## Workflow review and handoff

The old review could pass at first login before opt-in and on a purchase price alone. Both missed a later misleading message. The [UI review procedure](../../../.agents/skills/portal-review-ui/SKILL.md) now checks funding, revocation, delayed and expired reads, and FX help across refund states and withdrawal. The browser regressions failed on the old views and passed on the corrected views. The Linux run also clarified the Caddy prerequisite in the operator guide.

Checked the skill index, compatibility entry, names and links. The [scope walkthrough](../verification.md#development-scope-checks) allowed a synthetic account retest under Accepted P00-08 with reviewed local inputs. A real merchant sandbox still stops at P00-02, P00-07 and the [integration review](../entry-review.md#real-integration). Verified 116 tasks, 226 dependency edges and 34 handoffs, with no cycles. The UAT index still covers 136 product questions, 48 journeys and 143 unique results. All 79 Markdown tables rendered with the expected row counts. Checked 1,759 local links and anchors. No task status or dependency changed.

**Review request for Portal.** Inspect P03-05 and P08-05 in the model picker, account reader and refund help. Hold a read after opt-out and at expiry, then fail it. Check that the picker makes no spending promise. Compare a converted pending refund with a purchase and a USD-only control. Verify no dispatch, debit, automatic fallback or refund change from browsing. Inspect the J16 and T06 tests for P05-05 and P09-03. Repeat on a common reviewed candidate. The experience reviewer independently checked the UI and flagged stale spending hints during development. The combined checks above are self-review. Formal acceptance remains with the release owners.
