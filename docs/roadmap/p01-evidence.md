# P01 evidence

Each result describes its named revision and environment. Earlier reader coverage, UI states, ports and test totals are historical. Start with the [latest isolated checks](#isolated-foundation-follow-up), the [Helsinki probe](#helsinki-receiver-and-owner-probe), the [offline client comparison](#relavium-account-reader), the [Master merge verification](#pr-1-merge-verification), the [review disposition](#review-disposition) and the [remaining acceptance criteria](#remaining-p01-acceptance).

**Initial isolated checks · 2026-12-19 · Codex · development · P00-08.** Clean documentation baseline `0346274`. Darwin arm64, Node 22.23.1. These checks used synthetic inputs without deployment or external integrations. Later [Helsinki operations](#cx33-retirement-and-test-approval) used separate owner authority. Recheck changed inputs at their consumers.

## Stack and client input

[ADR-0008](../decisions/0008-isolated-toolchain.md) and [entry boundaries](entry-review.md). Initial evaluation at 15:18–15:21 UTC. Use the first P01 commit in this branch for the initial workspace and repeat with the matching lock.

| Check and environment | Expected and observed | Verdict |
| --- | --- | --- |
| Temporary candidate directory, exact ADR versions | React rendered Turkish button text, Router in memory, Query cache cleared, Tailwind compiled flex. Better Auth device plugin returned endpoints and BullMQ Queue imported in Bun. Import checks only. | PASS |
| Local `pnpm test:stack` | Clean process rejected mixed or missing inputs before service startup. Drizzle read PostgreSQL 16.16 on a private Unix socket. Loopback Hono stream slowed on paused read, second request completed, abort observed within 1.5 s, server stopped and cluster shut down. | PASS |
| Local client source `sh tools/client-baseline.sh` | Relavium `e18cd3bce9b49dc265990871873f51ece4a564a5`, CLI 0.1.1 source. 43 estimator, catalog and usage tests and 11 provider selection tests passed. 45 unrelated CLI tests filtered. | PASS |
| Local web probe via `pnpm test:stack` | Pinned Vite bundled the React fixture and offline Chromium focused the Turkish button with Tab. | PASS |
| Full R5-01 | Relavium owns remaining Home, chat, signed seed, keychain, offline resume, before/after run and host matrix. Require clean client artifacts and joint review before accepting any release. | NOT RUN |
| Redis failover, queue operations, real identity and deployment | Require dedicated qualification and scope review at consuming milestones. | NOT RUN |

Round one on `4dfbb2e` (stack1 and decision1) invalidated the original attribution through sibling module links and the original fixture-only startup claim. At 15:23 UTC the client rerun above archived the entire pinned source and rebuilt all six libraries from its own frozen offline dependency graph. Module paths resolved under that archive. The isolated authority comes from Portal ADR-0007 and the current Relavium working documents (roadmap working-file fingerprint `5532071d`, ADR-0252 `950a3feb`), separate from the older code revision. The revised stack test consumes the checked inputs, initiates drain before disconnect and requires both abort and cancel. The clean archive test by stack1 covered the original server subset. Temporary candidate observations are exploratory and supply no reusable approval. Use the [runbook](../runbooks/development-environment.md) for repeatable checks.

No client artifact is certified. P01-03 consumes only the observed local provider selection, cost ceiling and usage semantics for offline examples. No Managed transport version is supported by this baseline. Relavium owns provider discovery, host budget decisions, device custody and the reader. Portal owns account, prices, permissions, admission, status and settlement. No conversion of private procurement cost into a client price. Keep legacy login, domain and ownership differences at P00-05/R5-00. Repeat on the client owner's reviewed baseline before interoperability claims.

Round two on `44027e8` (stack2 and inputs2) verified the rebuilt source closure and repeated the normal stack check. A SIGTERM left PostgreSQL running on that revision. The correction supervises the foreground writer through exit. The reviewed R5-01 subset is limited to workflow provider preflight ordering and deduplication, bounded local estimation with invalid input refusal, catalog capability lookup and preservation of terminal usage observations after source mutation. None is a host implementation of a Managed reader.

| Local retest · 15:26 UTC · second correction | Expected and observed | Verdict |
| --- | --- | --- |
| Interrupt Node launcher after postmaster PID creation and again during active check | SIGTERM then SIGINT on separate launches. Both exited nonzero, writer PID absent, private directory removed. | PASS |
| `pnpm lint`, `pnpm typecheck`, `pnpm test:stack` | Malformed effective settings refused, no cancellation before client abort, both signals afterward, offline browser focus verified. P01-02 and P01-03 can use this local stack. | PASS |
| `sh tools/client-baseline.sh` after tool and environment pinning | Same 43 + 11 source checks. P01-03 may use the limited offline input above. | PASS |

## Applications and offline examples

The isolated stack input is `1168116`. The first P01-02 and P01-03 application and 48-example suite is `34d82de`. The 55-example recheck below uses `f53de87`. Check with `pnpm run ci` on the matching lock. Initial run 15:31 UTC.

| Local check | Expected and observed | Verdict |
| --- | --- | --- |
| Shared graph and rollback | Five builds from the contract filter. Gateway test stream continued across an atomic switch to a synthetic prior portal. Admin bytes unchanged and prior reader rendered a current account example. Missing or mixed substitutes rejected. | PASS |
| Portal and staff Chromium preview | At 320 CSS pixels six EN/TR examples fit. Checked keyboard focus, touch language switch and status display. No account cache or real grant. | PASS |
| Offline examples | 48 service envelopes round-tripped, strict version, expiry and owner refusal, separate controls and interruption cases. [Examples](../reference/pilot-1.json) also cover status bucket, missing slot and mapping refusal. | PASS |
| Joint readers, screen reader hardware and integrated delivery | No existing deployed client pair. Repeat with Relavium, Catalog, accessibility reviewers and UptimeFinch at consuming milestones. | NOT RUN |

Round one (release1, contracts1, browser1) on `34d82de` found weak reader isolation, mixed manifests, ambiguous lookup, simulated rather than exercised revocation and missing window cases. `3302d7b` separated the reader, bound lookup to attempts and added synthetic reservations, restoration and localized states. Round two (applications2 and agreements2) found stale capacity, held exposure after proven refusal, partial prior-reader coverage and insufficient order and provenance checks. The second correction was checked against both reviews by Codex at 15:37 UTC.

| Isolated recheck | Expected and observed | Verdict |
| --- | --- | --- |
| `pnpm build` and `pnpm test` | Five input fingerprints, a revised test reader consuming seven projected states and rejecting an unsupported version (superseded as evidence of compatibility with the original reader), uninterrupted test stream. Eight browser states in EN/TR. Splitting the revision export reduced portal JavaScript from 96.39 to 69.92 kB gzip. | PASS |
| `pnpm typecheck` and contract suite | 55 envelopes. Status lookup rejects another attempt. Held exposure survives revocation until proven non-dispatch, releases once and permits a fresh reservation. The earlier suite exercised policy examples. See the later independent capacity checks for boundary coverage. Pending, stale and unrelated cases cannot match the separate order. | PASS |

P01-04 can consume the isolated identity, operation, amount and event shape. P01-05 can consume the five private artifacts. Full client and rollout decisions remain with their producers. Repeat on any changed revision.

## Storage and environments

P01-04 and P01-05 use `f53de87` as their application input. Storage starts at `f416130`. Reproduce the corrected storage checks with `pnpm run ci` at `9ba6892`. [ADR-0009](../decisions/0009-private-recovery.md) and [private operating matrix](../runbooks/private-environments.md). Codex · 15:42 UTC.

| Check | Expected and observed | Verdict |
| --- | --- | --- |
| Initial simultaneous callback and initial cold copy | Duplicate encountered a second unique constraint. First file copy had excessive directory access and PostgreSQL rejected startup. | FAIL |
| Revised `pnpm test:storage` | Two scopes shared an external payment label. Concurrent deliveries produced one grant, one last-unit debit won and one linked correction left 125,000 micro-USD. Role refusal, rollback, device revocation, encrypted cold archive, wrong key, restored worker replay and second pending grant passed. | PASS |
| Local `pnpm test` after build | Closed simulator denied mixed destinations, isolated staging receipts, held 64 streams, rejected excess, cancelled one, completed 63 and detected an interruption. No real calls. | PASS |
| Actual stock, signed quote, network controls and off-site recovery | Infrastructure owner must reprice and verify at authorized provisioning. Real rollout and continuity follow P00-07 and P10. | NOT RUN |

Round one on `f416130` (ledger1, resilience1) found stale transaction authority and incomplete device binding. `acd95b4` fixes those issues, restricts privileged SQL resolution, binds the receipt time and checks the earlier explicit-column reader before and after expansion and restoration. Round two (records2, environment2) found a competing uniqueness check for concurrent corrections and limited environment coverage.

| Isolated retest · 15:46 UTC | Expected and observed | Verdict |
| --- | --- | --- |
| `acd95b4` SQL · records2 external exercise | 48 of 800 exact calls failed to return the prior result during contention. | FAIL |
| `9ba6892` SQL · records2 external exercise | 800 calls converged on 100 correction IDs and 100 micro-USD. 199 refusals reported. The committed 800-call harness first appears at `c538fa5` and the explicit overlap check at `41867ef`. | PASS |
| `9ba6892` clean `pnpm run ci` · Codex | Both storage phases passed, as did configuration rejection on built staging-rehearsal modules. Checkout, callback and inference routes returned 404 without fetch. | PASS |

P01-06 may consume local storage and simulator results only. The operator retains full staging, replica failover, archive independence, load and restore objectives for authorized P10 work.

## Safeguards and local receiver

Local P01-06 consumes the storage and rehearsal behavior through `bb47ddd`. Compare [operating rules](../reference/operations.md#isolated-observation-profile) and [draft handoff](../reference/uptimefinch.md) with UptimeFinch `74494f9488fc51dfacd4eab52d43421a1e0fc52b`, v1.0 and M1. One synthetic route, map-seven and build-nine. There is no preceding deployed reader.

| Local check · 2026-12-19 | Expected and observed | Verdict |
| --- | --- | --- |
| First rollback check with readiness | Test registered its synthetic stream after the first request had frozen the router. Moved registration before the first read. | FAIL |
| Revised `pnpm run ci` · H1 subset | Union lost 50 and 45 minutes with gateway loss fixed at 10. All unknown gives no availability. | PASS |
| H2 subset | 19 completions and one uncertain failure give 95% with three exclusions. Private queues, first output, age and drift visible. Only aggregate counters exported. | PASS |
| H3 subset | Replay after missing acknowledgement counted once. Conflict, withdrawn mapping, revoked grant, unsupported input, explicit zero, late receipt and silence distinguished. | PASS |
| H4 subset | 60 buffered, one overflow, one stalled send, 61 losses after expiry including overflow. Both handlers returned a bounded response during a hung refresh. | PASS |
| H6 subset | Account read, simulator admission and concurrent PostgreSQL funding succeeded with absent acknowledgement. One correction record survived restore, restricted from all application roles. | PASS |
| Joint P10 H1–H7, deployment and external checks | Portal, Relavium, UptimeFinch and infrastructure owners must qualify paired systems at authorized milestones. | NOT RUN |

Round one on `d873982` (observations1, health1) showed that the services and metrics were tested separately. Two owners could collide, a healthy gateway could lose coverage when only a route was silent, a withdrawn map could return, and backoff could be lost on expiry.

| Round one correction · local `pnpm run ci` | Expected and observed | Verdict |
| --- | --- | --- |
| Simulator to private receiver | One interrupted and 19 completed streams gave degraded status with a ready ingress. Matched scope-local IDs counted separately. A delayed minute close retained the next sample. | PASS |
| Delivery recovery | Expired queue freed before intake. Both 429 and 503 held later events through head expiry. Exact receipts survived withdrawal without live evidence. | PASS |
| History and isolation | Aborted correction left the original balance intact. Pre-expansion correction survived interrupted migration, retry and restore. A pending delivery in the same composition left account read, simulated stream and funding available. | PASS |

Round two on `8dca29f` (reliability2, evidence2) reproduced wrong-minute attribution, stale readiness after clock rollback, premature refusal during active buffer expiry and missing local rejection metrics. A bad private gauge also interrupted the readiness rehearsal. The earlier storage assertion could pass after a timeout. It now checks that the send remains active through the direct SQL operations.

| Round two correction · local `pnpm run ci` | Expected and observed | Verdict |
| --- | --- | --- |
| Boundary and clock | A callback delivered 2 ms across the boundary stayed in its original open minute. Sealed replay rejected, conflicting time across two open minutes invalidated both. Expiry remained false after clock rollback. | PASS |
| Loss and saturation | Expired active item freed capacity. Its late receipt left 60 eligible buffered with one loss. Two invalid gauge intervals left readiness available. Local capacity denied one of 65 requests. A subsequent supplier throttle counted only in route attempts. | PASS |
| Independence | In-process health reads, SQL invoice read, synthetic admission and one committed funding effect completed during the outstanding send, before its timeout. No deployed service or HTTP inference claim. | PASS |

## Review and handoff

**2026-12-19 · Codex · isolated code through `e31b6e1` from `0346274`.** Four implementation groups, each with two independent review rounds and follow-up commits. The final documentation change updates the register, navigation, workflows and local commands. Use the [register](tracking.md#p01) for current status.

| Final check | Observed result | Verdict |
| --- | --- | --- |
| Fresh local development clone at `e31b6e1` with no sibling or private files in the checkout | Cached frozen install and `pnpm run ci` completed in 16.3 seconds including clone, leaving a clean tree on Darwin arm64. | PASS |
| Client subset in the original workspace | Repeated `sh tools/client-baseline.sh` with the pinned archive. 43 and 11 tests passed, 45 filtered. | PASS |
| Negative artifact case | `pnpm build portal` rebuilt just one target. `pnpm test` refused an older service manifest from `8dca29f` against `e31b6e1`. Use the full build to restore agreement. | PASS |
| [F14](../reference/commerce.md#f14-acceptance-examples) and [F17](verification.md#f17-included-dispatch) independent arithmetic | Monthly transfer 16 USD and charge 34 USD, 14 and 36 when use binds. Later charge 34.67. Annual transfer 196.67 and charge 303.33. Included 13:55 starts the five-hour interval ending 18:55. These are reference checks for scenarios 3 and 26–28. | PASS |
| Roadmap and workflow review | Local paths and anchors resolved with siblings and local records present. 116 tasks, 34 cross-owner dependencies, 136 product questions and 48 numbered candidate scenarios mapped. Direct and conditional graphs acyclic. | PASS |
| Real integration, release and full acceptance | P00-07 remains open. Actual staging, paired readers, external probes, independent backup, site failover, real capacity, full assistive technology and Linux runner qualification remain with their owners. No release authorized. | NOT RUN |

The setup guidance predated runnable artifacts. The [implementation workflow](../../.agents/skills/implement-task/SKILL.md) now points to [verified commands](../runbooks/development-environment.md#reproduce-locally) and requires matching build inputs before relying on compatibility tests. The [money](../../.agents/skills/portal-review-money/SKILL.md) and [access](../../.agents/skills/portal-review-access/SKILL.md) checks retain the concurrent correction and repeated owner-local identity regressions. The [index](../../.agents/README.md), skill names, anchors and [compatibility entry](../../.agents/skills/portal-implement-task/SKILL.md) resolve to the intended procedures. Walkthrough under P00-08 permits the reviewed local receiver and disposable writer. A real merchant sandbox still stops pending P00-02, P00-07 and the complete integration review.

**Reviewer prompt.** Review the P01 change from `0346274` on development, starting with [service examples](../reference/pilot-1.json), [role and posting migrations](../../packages/database/migrations), [portal reversal](../../tools/rollback.mjs) and [private incident composition](../../tests/fixtures/observed.ts). Reproduce a stale permission, a duplicate delivery, a correction retry and lost acknowledgement. Check that a second owner cannot observe the first owner's data, that interrupted work stays uncertain and that one effect survives recovery. Confirm the isolated scope of [ADR-0008](../decisions/0008-isolated-toolchain.md) and [ADR-0009](../decisions/0009-private-recovery.md) before using their evidence in a subsequent task.

## Helsinki and UptimeFinch follow-up

**2026-12-20 · Codex · P01-02/03/05/06 · Portal base `8bdbaa3`.** The Helsinki operator record reports protected Portal and Admin previews from `1143552` and reserved API and gateway hosts returning 503 after authentication. The UptimeFinch operator record describes two names for one frozen sample. They share the Helsinki origin with other workloads. These are reported preview results. No external read, deployment or configuration change was performed by this review.

Use [the local procedures](../runbooks/development-environment.md#preview-and-status-checks) and [fixture mapping](../reference/uptimefinch.md#isolated-comparison-with-the-relavium-reader). The consumer is UptimeFinch `be95cb08c967341544a8e3da1af9e33ee8a4d17d`, with its own lock and disposable local data. Pending sibling edits are excluded from execution. Only synthetic counters cross the file boundary.

| Scope | Expected and observed | Verdict |
| --- | --- | --- |
| Local preview inputs | Two isolated static builds. The rollback suite refused a third-party file, altered script and linked asset. The separate preview check refused a dirty source tree. | PASS |
| P01-03 profile and H3 subset | Generic schema passed syntax validation but the Relavium grant refused it. Review events survived exact replay. The reader refused wrong scope, extra fields, an unsupported schema, changed duplicates, outdated map and retired series. | PASS |
| P01-06 family timeline | 16 events across two families. Family A degraded, went down, then recovered after three clean minutes. Gateway and B stayed operational during that incident. The mixed bucket degraded A. Zero, silence and incomplete evidence gave unknown. EN/TR public projections agreed without exposing private series. | PASS |
| Late-event agreement | One unseen event at minute start plus 24 hours and 1 ms received 202 in the reference reader where the draft requires 422. Portal refuses to enqueue past its ceiling. UptimeFinch owns reconciliation and a pinned retest. | FAIL |
| Independent real operations | P00-07 and operating authority still required. The static UIs and frozen reader do not qualify the API, gateway, worker, persistence, live export, independent observations, access or recovery. | NOT RUN |

First follow-up review on `3f745da` (offline_pair1 and preview1) reproduced a blank HTML page passing the file check. The revised check loads each actual entry in offline Chromium. It now compares the requested language, response header and Family A translation on the separate UptimeFinch read path. The Portal fixture checks exact counts and completeness independently of displayed state. Both offline source archives bypass local Git replacement objects.

| Local follow-up · 2026-12-20 | Expected and observed | Verdict |
| --- | --- | --- |
| First historical build through the macOS temporary path alias | TypeScript resolved the private readiness class via two paths. The rerun used the physical path. The current factories depend only on the response method. | FAIL |
| Clean `1143552` reproduction | Offline install and full CI passed. Retained six SHA-256 digests of UI files, excluding manifests. | PASS |
| Operator draft in isolation | Copies of working files at SHA-256 prefixes `e0692f1448cc504d` (package), `a21e41bcddf6c203` (receiver) and `5d46c760ebf405b4` (tests) passed five local unit tests and a separate pack and unpack of the rebuilt six files. Receiver supplied the configuration. SSH and edge checks were simulated. Recheck on each operator revision. | PASS |

Second follow-up review on `d0d5ffa` (status_check2 and preview_check2) covered the Portal producer against `be95cb0`. The display alone could hide wrong totals or a swapped workspace. A partial Git checkout could trigger a lazy fetch. The [contract workflow](../../.agents/skills/portal-contract-change/SKILL.md) and [UI workflow](../../.agents/skills/portal-review-ui/SKILL.md) now check these boundaries. The implementation workflow retains the [runbook](../runbooks/development-environment.md#preview-and-status-checks) as its command source. P00-08 permits both disposable checks. P00-07 remains necessary for remote binding. No acceptance or authorization changed.

| Final Portal code `dc70e55` · Codex · 2026-12-20 · Darwin arm64 | Expected and observed | Verdict |
| --- | --- | --- |
| Clean frozen offline install and `pnpm run ci` | Five builds, 55 contract examples, scoped reads and delivery, stream interruption, rollback, EN/TR, PostgreSQL seed and restore passed. Repeated typecheck using the temporary directory alias after the readiness type correction. | PASS |
| `pnpm run check:preview --baseline` | Six files matched the independent `1143552` rebuild. Current artifacts also survived local packing and unpacking. Offline Chromium loaded both actual UIs under the local Caddy policy. It rejected an Admin script substituted into Portal and a comment-only script even after matching the local manifests to the altered bytes. | PASS |
| `pnpm run test:status` on `be95cb08c967341544a8e3da1af9e33ee8a4d17d` and `c3ab37ae7f5f42f952e26dffa3daff0edc310ced` | Separate local stores used identical vectors. The observed mixed minute had 20 eligible, one failure and three excluded on one source. Explicit zero, absent source and incomplete source remained distinct. Both languages removed B at cutover and after replay. A was accepted on the replacement map. Both reproduced the late admission discrepancy above. | PASS |
| Missing reader objects and independent client subset | A disposable partial clone failed locally with lazy fetching disabled. `sh tools/client-baseline.sh` passed 43 and 11 source tests with 45 filtered. | PASS |
| P01-05 deployment evidence | The actual two-site environment, host access and cost approval, deployed outbound restrictions and recovery still require the infrastructure owner. No remote runner, SSH, protected HTTPS or operational release was exercised in this follow-up. | NOT RUN |

### UptimeFinch rename

**2026-12-20 · P01-03/05/06 · Codex · Darwin arm64.** The [naming amendment](../decisions/0006-uptimefinch.md) applies throughout this record. Earlier results retain their original revisions. The [comparison](../../tools/status-baseline.mjs) uses the renamed sibling checkout and keeps the two earlier readers for compatibility. The public name `status.relavium.ai` and the Relavium test alias are unchanged.

| Check | Expected and observed | Verdict |
| --- | --- | --- |
| Local reader compatibility | `pnpm run test:status` found `../UptimeFinch` and verified replay, withdrawal, source totals and EN/TR state with the preceding two revisions and `4140f82e7a92da835a053359750eda8b508b1cac`. | PASS |
| Late-event agreement after rename | The renamed reader still stored a previously unseen event 1 ms beyond the 24-hour window. The [contract difference](../reference/uptimefinch.md#isolated-comparison-with-the-relavium-reader) remains open. | FAIL |
| Local rehearsal with the operator’s draft receiver | Seven tests passed. Both synthetic packages displayed the banner on isolated loopback ports. The receiver declined the pre-rename reader `522a8e4` and accepted `4140f82` with `X-UptimeFinch-Preview: synthetic`. Service restart was mocked. The draft is separate from the committed Portal source. | PASS |
| Helsinki cutover | Earlier preview results do not verify the new hostnames, receiver account or service unit. Check those during the [authorized cutover](../../../UptimeFinch/docs/runbooks/helsinki-preview.md#prepare-the-brand-cutover). | NOT RUN |

First rename review of `c7243d6` identified an omitted restriction on the [previous reader directory](../runbooks/private-environments.md#uptimefinch-preview-transition) and a banner shared by both readers. The previous path stays denied through rollback retention. Compare public names and scope with [ADR-0006](../decisions/0006-uptimefinch.md). The implementation skill now routes work to the renamed owner. Local synthetic comparisons remain permitted under P00-08. The rename does not grant P00-07 or authorize a remote switch.

Second rename review of `150ca1f` confirmed the new reader marker and rollback behavior with a simulated service restart. At that revision both reader units used port 18787 and declared the same boot target. The [later operator record](#cx33-retirement-and-test-approval) uses 18792 for UptimeFinch. The [transition](../runbooks/private-environments.md#uptimefinch-preview-transition) now covers boot settings in both directions. No remote service or reboot was tested.

| Local verification on `150ca1f` | Expected and observed | Verdict |
| --- | --- | --- |
| Clean development copy | Frozen offline install, `pnpm run ci`, `pnpm run check:preview --baseline` and all three reader comparisons passed. A missing local checkout stopped the comparison. | PASS |
| Configuration consistency | The four reader and management hosts agree across the draft receiver, UptimeFinch workflow and Caddy configuration. The receiver account and permitted restart target match the renamed unit. | PASS |

### Production design review

**2026-12-20 · P01-05 · Codex · Portal `6ca56b7` through `eb5204a` · Documentation only.** [ADR-0010](../decisions/0010-pilot-production.md) was proposed for owner review at this revision. The owner requested design now and allocation only once the application is ready for production deployment. This includes temporary staging. The proposal leaves the [existing rehearsal](../runbooks/private-environments.md#sizing-and-reversal) intact.

Three independent reviewers examined `b67f9d3` for placement, infrastructure costs and financial recovery. The revision at `427e25e` uses the weakest surviving path, separates backend certificate failure from ingress failure and requires evidence of remote commit coverage. Two new reviewers examined the revision. The resulting plan covers unconfirmed permissions, stale senders without a writer change, cache recovery during settlement, synthetic load limits and the separate owner decision before any allocation.

| Check on `eb5204a` | Expected and observed | Verdict |
| --- | --- | --- |
| Inventory and arithmetic | Recomputed six scenarios from counts and unit assumptions. Option B has 12 VMs, four LBs and two additional IPv4 addresses. Provider subtotal €124.33, modeled total €184.48. The Helsinki-only CPX substitution exceeds the €275 envelope. | PASS |
| Paper loss cases | Subtracting any one site leaves at least one app, gateway, outbound proxy and LB pair, and two database hosts. Losing both German sites leaves no LB or synchronous peer. Counts establish neither reachability nor authority. | PASS |
| Qualification arithmetic | 300 and 50 imply a cap of 40. A missing or failed required path holds launch. For 30-second streams, two mixes × 30 minutes × (100 + 300 + 600) starts per minute schedule 60,000 starts per path. The separate offered-demand exercise is excluded. | PASS |
| Documents and dependencies | The historical check used local sibling and private records. The three named documents contain two Mermaid diagrams. Repeat the [local checks](../runbooks/development-environment.md#reproduce-locally) separately for changed inputs. The 116-task graph is acyclic. P01-05 still depends directly on P01-02. P10-04 retains P00-07 and P10-03. | PASS |
| Deployment and performance | No provider account or stock check, reservation, installation, DNS or firewall change, load test, network drill, recovery timing or release occurred. A site-specific quote, approved access and deployed evidence remain outstanding. | NOT RUN |

**Owner decision · 2026-12-20.** The product owner approved [Option B](../decisions/0010-pilot-production.md#decision) for the production pilot and acknowledged the [Europe-wide risk](../decisions/0010-pilot-production.md#europe-wide-outage-risk). Revisit DRC planning after the platform is operational. The design approval leaves [deployment readiness, cost approval and release](../runbooks/production-readiness.md#decisions-in-order) separate.

### Shared CX33 verification

**2026-12-20 · P01-05 · Codex · Portal `9fe5f98` · UptimeFinch `7ac9044`.** The [Helsinki test layout](../architecture/helsinki-test.md) covers the existing host. This review used isolated local builds and read-only HTTPS requests to the owner's test previews. Check the installed receiver separately before relying on changes in this repository.

| Environment and check | Observed result | Verdict |
| --- | --- | --- |
| Clean local `development` build on Darwin arm64 | Frozen offline install, `pnpm run ci`, `pnpm run check:preview --baseline` and `pnpm run test:status` passed. Five builds, EN/TR Chromium and disposable PostgreSQL recovery passed. The three pinned reader comparisons reproduced the known late-event difference above. That disagreement remained open at this revision. | PASS |
| Receiver and operator scripts, offline | All 16 tests passed. Checked incomplete and switched roots, repeat uploads, failed reads, absent Basic challenges, missing counters, stale readers, interruption and rollback from damaged content. ShellCheck passed. Packed both rebuilt UI roots and verified the six files through the receiver. | PASS |
| UptimeFinch synthetic reader on disposable loopback | Built the pinned ten-file export offline. Matched the binding and snapshot, synthetic header, Turkish banner, status, history, bulletin and denied staff route. The listener used an ephemeral loopback port. The service restart was mocked. | PASS |
| Protected Portal and Admin HTTPS | [Workstation comparison](../../infra/hetzner/check-preview.sh) confirmed separate challenges, authenticated 200 responses, matching bytes for both HTML, JS and CSS sets, and 404 for each manifest. API and gateway returned 401 then the reserved 503 at both tested paths. No new UI upload was needed. | PASS |
| Website and Catalog HTTPS | Both live entry points returned 200. Both private copies required authentication. The website, Catalog browser and its provider file loaded. The private Catalog copy returned 404 for `/v1/`. Keep the separate feed rehearsal. | PASS |
| Status and commercial HTTPS | UptimeFinch reader returned the synthetic sample, EN/TR pages and status data. Staff, subscription and observation routes were unavailable there. Both commercial login screens loaded behind separate challenges. No application sign-in was attempted. The earlier Relavium status address returned the same EN/TR JSON but different presentation and headers. | PASS |
| Installed configuration, capacity and duplicate processes | The pinned operator SSH session timed out before login. Infrastructure owner to verify installed receiver, active units, retained disk, [resource counters](../../infra/hetzner/preview-usage.sh) and earlier reader consumers before consolidation or expansion. HTTPS cannot establish these facts. | BLOCKED |
| Host changes and connected staging | No release switch, service restart, host load test, DNS or firewall edit, paid allocation or connected integration. Production readiness and P00-07 remain separate. | NOT RUN |

Two independent reviewers examined `cd6021c`. Their findings led to `4417156` covering rollback integrity, content equality, reader identity, state directories and per-service accounting. Two fresh reviewers examined that revision. The corrections in `9fe5f98` preserve cancellation and recovery from a damaged active release, distinguish Portal from Admin, check browser challenges and include memory pressure. The [development runbook](../runbooks/development-environment.md#preview-and-status-checks) now separates offline artifact checks from authorized HTTPS comparison. No permission or task dependency changed.

### PR 1 review

**2026-12-20 · Codex · [PR 1](https://github.com/HodeTech/relavium-portal/pull/1) input `e19d62c`.** A clean Darwin arm64 copy passed frozen offline installation, local CI, historical preview parity, three pinned reader comparisons, 16 receiver and operator tests, ShellCheck and actionlint. [Ubuntu x64 PR validation](https://github.com/HodeTech/relavium-portal/actions/runs/50626388245) on this same input passed installation, five application builds, Chromium, PostgreSQL, receiver tests and preview packaging. Upload and publication were skipped. The independent [SonarCloud gate](https://github.com/HodeTech/relavium-portal/runs/156215381016) failed with D on reliability and security. These results apply to the input revision only.

Clean offline reruns on 2026-12-20 passed the original CI scripts at `34d82de` (48 examples), `f53de87` (55 examples) and `9ba6892` (storage seed and restore). The first `1143552` run failed typecheck under the macOS temporary directory alias. Repeating with the physical directory passed CI and independently matched all six historical digests. Preserve this record when the UI changes.

See [the preview authority and dispatch checks](../runbooks/helsinki-preview.md#scope-of-authority). The current operator session has no verified SSH result. A workflow run cannot demonstrate the installed listener, root ownership, firewall or recovery on the host.

#### Corrections and repeat checks

Two rounds with independent reviewers examined `c538fa5` and `9f4a341`. The first led to corrections for delayed refusals, recovery and build inputs in `9f4a341`. The second led to `d23d469` and the runner follow-up `83fdb76`. The results below cover the latter code revision on 2026-12-20. GitHub checks the PR merge tree. Use the [PR checks](https://github.com/HodeTech/relavium-portal/pull/1/checks) for subsequent heads.

| Environment and input | Check and result | Verdict |
| --- | --- | --- |
| [Ubuntu, 9f4a341](https://github.com/HodeTech/relavium-portal/actions/runs/50634498467) | Chromium could not start its sandbox. The runner now selects its installed Chrome with the sandbox enabled. | FAIL |
| [Ubuntu, d23d469](https://github.com/HodeTech/relavium-portal/actions/runs/50635386324) | A fixed delay sampled the stream before it slowed. The test now requires two consecutive slow intervals within ten samples and a 32 MiB budget. | FAIL |
| Darwin arm64, clean offline checkout | Frozen installation, `pnpm run ci`, `pnpm run check:preview`, 30 offline receiver and operator tests, ShellCheck and actionlint passed. Five builds, 57 contract examples, eight EN/TR states, rollback and PostgreSQL restore passed. 800 corrections converged on 100 results and 100 second corrections and 99 mismatched retries were refused. | PASS |
| Darwin, disposable prior-reader build | At manifest write, edit and restore a source file, then repeat with a new commit. Both builds failed, removed staging and preserved the previous manifest. Typecheck also exercises unstaged deletion and transient configuration files. | PASS |
| Darwin, `pnpm run test:status` | All four pinned UptimeFinch archives matched their expected behaviors. At 24 hours a new event returned 202 and replay returned 200. At 24 hours plus 1 ms the first three readers accepted a new event and `9a32958` returned 422. Interrupting a separate comparison stopped the child and removed the private directory. | PASS |
| [Ubuntu x64, PR validation](https://github.com/HodeTech/relavium-portal/actions/runs/50635532351) | Chrome 158.0.8127.88, local CI, 30 receiver and operator tests and packaging of both UI roots passed. Upload and deployment were skipped. | PASS |
| [SonarCloud, 83fdb76](https://github.com/HodeTech/relavium-portal/runs/156244041717) | Reliability, security and maintainability A. No outstanding bugs or vulnerabilities. Duplication 0.6%. All hotspots reviewed. 30 nonblocking maintenance findings remain, including repeated PostgreSQL role literals analyzed as PL/SQL and style and complexity suggestions. No exclusions, suppressions or gate changes. | PASS |
| Test deployment controls | At this revision the workflow required a protected branch and independent environment approval. The owner later deferred branch protection. The owner subsequently chose [single-owner approval](../decisions/0011-portal-test-delivery.md). [Keep manual publication on hold](../runbooks/helsinki-preview.md#publish-to-helsinki-test). Installed configuration and resource usage still require operator evidence. | BLOCKED |
| Live deployment, connected staging, production provisioning | No host changes, real credentials, payments or service integrations exercised by these tests. | NOT RUN |

**Review dispositions.** Retain the approved [Option B](../architecture/production.md) and its cost assumptions. The application roles share VMs with separate identities and resource limits. Simultaneous site losses outside the approved capacity envelope remain stop and recovery cases. Preserve the original [pilot-1 data](../reference/pilot-1.json). The [replay instructions and supplement](../reference/service-contracts.md#isolated-pilot-1) distinguish the pending reservation from the four revised contracts. `1168116` exists but predates the application examples. The older six-file baseline remains historical after deliberate UI changes.

Keep the explicit local rollback command and reject an inherited SSH command. Ordinary publication still requires a healthy active pair. Only rollback may recover a missing active directory. The reported key comparison needs no change because the validated restricted-key line places key material in field three. Retain explicit SQL policies and the tested live region. The static analysis suggestions do not establish a behavior defect in those cases. Full F14/F17 concurrency, a deployed prior reader, connected failover and off-site recovery require their owning acceptance checks. Synthetic evidence cannot establish those outcomes.

**Workflow review.** The [development runbook](../runbooks/development-environment.md#reproduce-locally) records the runner-specific browser selection and the [publication procedure](../runbooks/helsinki-preview.md#publish-to-helsinki-test) distinguishes a reviewed byte difference from a failed health check. The existing implementation workflow still applies. Local checks remain within P00-08. A real integration still requires P00-07.

#### Private preview and CLI follow-up

**2026-12-20 · Portal `a81ce30` · P00-08 and the existing private preview scope.** The owner deferred branch protection for this private repository. Keep independent deployment approval separate. No remote configuration was changed.

| Environment | Observed result | Verdict |
| --- | --- | --- |
| Clean Darwin arm64 checkout | Frozen install, five builds, EN/TR browser checks, storage and cold recovery, preview validation and 32 operator and receiver tests passed. The tests include deadline expiry during a slow read, both pointers restored and the deployment policy with missing or bypassable approval. Local ShellCheck, actionlint and the four offline UptimeFinch comparisons passed. | PASS |
| [Ubuntu x64 PR validation](https://github.com/HodeTech/relavium-portal/actions/runs/50645890036) | PR validation of the same historical change passed. The sibling checks above ran locally. | PASS |
| [SonarCloud](https://github.com/HodeTech/relavium-portal/runs/156276621560) | Gate passed with A for all three ratings. 10 maintenance suggestions remain. Explicit PostgreSQL role and purpose checks stay readable without dynamic SQL. The composite live region contains a heading, block text and meter. Replacing that container with an inline calculation result would change its content model. | PASS |
| Existing Helsinki preview, authorized HTTPS | Both UI roots challenged anonymous requests and returned 200 after authentication. Both hid the manifest and Caddyfile. API and gateway returned 401 then 503. The two status origins returned matching component data in English and Turkish. Only the UptimeFinch origin reported the synthetic marker. See the [separate console check](#helsinki-console-inspection) for the service inventory. | PASS |
| Served byte parity with `e7f060f` | The comparison exited 1 at Portal HTML after intentional UI changes. Later paths were not compared. Repeat on the selected revision before any dispatch and require all six matches afterwards. | FAIL |
| Test dispatch | The workflow was absent from the default branch. The test environment was limited to development but had no independent reviewer and allowed administrator bypass. | BLOCKED |
| Actual deployment and paid resources | No merge, release switch, listener or repository settings change, new resource or connected service test. | NOT RUN |

##### Helsinki console inspection

**2026-12-20 · Codex · P01-05 · Read-only owner-authorized console and protected HTTPS.** The operator session in Hetzner Console supplied host evidence independently of SSH. The workstation checked the protected responses.

| Check | Observation | Verdict |
| --- | --- | --- |
| Idle CX33 sample, Helsinki, 16:04 UTC | 4 vCPUs, 8 GB RAM and 80 GB local disk. The OS reported 7,060 MiB available out of 7,746 MiB, no swap, 70 GiB free on the root filesystem and 3% used. All three load averages rounded to 0.00. | PASS |
| Preview group | 43 tasks and about 243 MiB across Portal and Admin (10 MiB), the earlier reader (39 MiB), UptimeFinch reader (28 MiB), management (76 MiB) and workforce (90 MiB). System Caddy was separate. The group had a two-CPU quota, 2,500 MiB high watermark, 3 GiB hard limit and a 243.3 MiB recorded peak. Group counters showed no throttling, high or max events or OOM kills. | PASS |
| Release identity | `current` pointed to `ci/active`. Both active and baseline selected `1143552`. No `ci/previous` existed. The six authenticated responses matched the [historical SHA-256 record](../../tests/fixtures/preview-1143552.json). Protected health checks passed. | PASS |
| Served byte parity with `67518d2` | The comparison stopped at the expected Portal HTML difference. The new pair has not been published. | FAIL |
| Installed receiver parity | The installed receiver SHA-256 began with `77defa09`. [The reviewed file](../../infra/hetzner/test-deploy/receive.py) at `67518d2` began with `8d7ebfce`. Do not infer which features are installed, replace the operator copy blindly or rely on the PR recovery behavior on this machine. | FAIL |
| Deployment path | The test deployment service had a running task. The provider console showed no attached cloud firewall. Earlier host firewall output showed broad test deployment rules. This does not establish current reachability or an approved source restriction. The infrastructure owner must reconcile the installed receiver and verify listener policy, source restrictions and recovery under the [operator procedure](../../infra/hetzner/test-deploy/README.md) before publication. | BLOCKED |
| Expansion and reader consolidation | A single idle observation cannot establish capacity. Repeat [per-service and storage measurements](../architecture/helsinki-test.md#shared-resource-budget) during an authorized review and after a release. Confirm routing and both audiences before retiring the earlier reader. | NOT RUN |

##### CLI baseline comparison

Run both [host comparisons](../runbooks/development-environment.md#reproduce-locally) on the committed archives. The initial extended run without the macOS filesystem adapter failed eight catalog installation cases. Changing only the temporary path did not resolve them. Building the pinned adapter offline restored all 35 catalog installation cases without changing the tests. Each run below used its own frozen graph, SQLite build, permission adapter, synthetic provider and mock keychain.

| Relavium source on Darwin arm64, Node 22.23.1 | Result | Verdict |
| --- | --- | --- |
| `e18cd3bce9b49dc265990871873f51ece4a564a5` · prior-hosts | 43 library, 11 provider, 175 CLI and 3 selected chat and workflow tests passed. | PASS |
| `6697f305b25e1919f30a2c1959aed935dd80c136` · hosts | The same 232 named cases passed with an added assertion for an unavailable Home snapshot. Coverage includes account-free workflow completion in text and structured output, one-turn chat, Home, direct setup, signed catalog, resume and keychain adapter behavior. | PASS |
| Approved Managed client range and host rollout | Source comparisons filtered 45 provider and 313 command tests per revision. No installed distribution, real credential store, Windows or Linux CLI qualification, or approved Managed reader pairing is implied. Relavium must confirm the [contract split](handoffs.md#cli-contract-ownership) before full R5-01 acceptance. | NOT RUN |

##### Isolated foundation acceptance

**2026-12-20 · Codex · Portal `67518d2` · P00-08 only.** Three independent reviewers examined deployment policy, clock continuity and the CLI comparison at `a81ce30`. The follow-up added pending-probe and buffered-minute assertions and clarified the runbooks. Three fresh reviewers checked recovery, evidence and the acceptance criteria at `67518d2`. The second review clarified the additional Home assertion above.

| Input | Reviewed evidence | Verdict |
| --- | --- | --- |
| P01-01 after P00-08 | [ADR-0008](../decisions/0008-isolated-toolchain.md) records the pinned selection, limits and fallbacks. A clean Darwin arm64 checkout with Node 22.23.1 and pnpm 10.34.10 passed frozen offline installation, type and input checks, PostgreSQL, stream backpressure, cancellation and drain. | PASS |
| P01-02 after P01-01 | All five direct contract consumers built independently. The Portal rollback preserved the stream, Admin bytes and compatibility with seven projections. The prior reader refused five invalid cases. Isolated EN/TR browser checks and both static previews passed without production secrets. | PASS |
| Regression suite | `pnpm run ci`, `pnpm run check:preview`, all four offline UptimeFinch comparisons, 32 operator and receiver tests, ShellCheck and actionlint passed. The clock tests include an outstanding probe across a clock reset and a buffered minute across a delayed finish. | PASS |

The [register](tracking.md#p01) accepts P01-01 and then P01-02 for isolated use. These checks confer no integration, deployment or release authority. The [implementation workflow](../../.agents/skills/implement-task/SKILL.md) still applies. The updated [local runbook](../runbooks/development-environment.md#reproduce-locally) covers the native adapter and [publication guidance](../runbooks/helsinki-preview.md#publish-to-helsinki-test) keeps private branch policy separate from environment approval.

### Remaining P01 acceptance

- **P01-03** has a [verified offline client](#relavium-account-reader). Relavium still needs the [released MVP comparison](handoffs.md#resume-after-the-relavium-mvp), a supported version range and host approval. Check the selected version before any real exchange.
- **P01-04** requires [review and fresh storage checks](handoffs.md#resume-after-the-relavium-mvp) immediately after P01-03 acceptance.
- **P01-05 · Helsinki.** The [upgrade and owner probe](#helsinki-receiver-and-owner-probe) passed. A changed Portal and Admin pair needs separate [owner approval](../runbooks/helsinki-preview.md#publish-to-helsinki-test), evidence of the served files and a verified rollback path.
- **P01-05 · environment qualification.** [Option B](../decisions/0010-pilot-production.md) remains approved for design only. The infrastructure owner still needs an exact quote, approved access matrix and evidence of staging isolation and reversal. Keep paid allocation and installation deferred until deployment readiness and separate owner approval. Apply the [production readiness plan](../runbooks/production-readiness.md) and the [integration prerequisites](entry-review.md#real-integration) before any connected work.
- **P01-06** has [isolated scheduler and traffic tests](#isolated-foundation-follow-up). Recheck the safeguards against the accepted P01-04 and P01-05 boundaries. Keep process supervision, independent external observation, subscriber delivery, capacity and site-loss qualification in [P10](verification.md#uptimefinch-acceptance).

**Review prompt.** Review the changes since `e19d62c`. Check the actual workspace identity after a script swap and the source totals after repeated receipts. Confirm that stored history cannot reinstate a retired public family. Retain historical late-event results separately from the corrected reader.

## CX33 retirement and test approval

**2026-12-21 · P01-05 · Codex · Existing Helsinki CX33 and private Portal repository.** The owner authorized retirement of the StatusTide test reader and preparation of the Portal test deployment and firewall. [ADR-0011](../decisions/0011-portal-test-delivery.md) supersedes the independent approval requirement for Portal test only.

| Check | Observed result | Verdict |
| --- | --- | --- |
| Operator console | Confirmed the separate StatusTide Caddy snippet and reader at 127.0.0.1:18787. Withdrew the snippet, validated the full configuration and reloaded Caddy. Stopped and disabled the unit. After correcting a failed path completion, verified all three recovery items and reloaded systemd. TCP 18787 was absent and loopback 18788–18792 remained bound. | PASS |
| HTTPS before and after | `sh infra/hetzner/check-preview.sh` passed. The website and Catalog returned 200. UptimeFinch reader, management and workforce challenged anonymous access and returned 200, 303 and 303 respectively after edge authentication. The five retired names no longer negotiated HTTPS. DNS remains unchanged. | PASS |
| Operator access | Used a temporary single IPv4 rule with timed expiry and a pinned host key. Removed the rule before expiry. Verified only the original SSH source remained and a fresh management connection from the temporary address timed out. | PASS |
| Shared listener | Withdrew the Portal and StatusTide keys and both identities from the public TCP 2224 listener. Withdrew the retired reader's restart grant. Verified the other three key files and shared receiver were unchanged. The shared port remains public for other repositories. | PASS |
| Portal isolation | Installed the dedicated receiver, listener and root-owned Caddy configuration from `3a64211`. Checked the locked identity, release layout, service mount restrictions and both origins. All six files matched [the baseline](../../tests/fixtures/preview-1143552.json) on disk and over authenticated HTTPS. The active pointer remained `../1143552` with no previous release. | PASS |
| Workstation to CX33 | The restricted SSH probe through WireGuard returned `portal ready ../1143552`. The shared listener denied Portal and the firewall dropped direct public TCP 2225 traffic. Stopping the tunnel stopped its listener. Starting the listener brought both back. Both are enabled at boot. The private probe and shared HTTPS checks passed again after removing temporary management access. | PASS |
| GitHub environment | Confirmed a private repository, one writer and a single `Master` branch policy. Matched the private endpoint pin to the independent operator record. Replaced the Portal SSH key and added the separate tunnel credentials while readiness was `false`. Read back `HELSINKI_TEST_READY=probe` after host verification. [Publication](../runbooks/helsinki-preview.md#publish-to-helsinki-test) remains disabled. | PASS |
| Resource snapshots | `preview-usage.sh` at 07:00 and 07:05 UTC showed the active slice at 218,177,536 and 219,385,856 bytes, with 36 and 35 tasks respectively. Both snapshots showed a 3 GiB limit, 192 task limit and 70 GiB available disk. These were operator checks without load or publication. | PASS |
| Local checks | On `ed710d2` the five builds, offline examples, EN/TR previews and PostgreSQL restore passed. The initial comparison refused manifests from the prior commit. After rebuilding, the comparison stopped at its first difference, the Portal index. All six served hashes still matched the pinned `1143552` record. | PASS |
| Delivery controls | Both OpenSSH configurations parsed with a disposable host key. The Portal listener resolved to the single tunnel peer, private address and forced receiver. 35 offline tests, actionlint and ShellCheck passed with the second-round changes in `97154d4`. | PASS |
| Shipped client, owner dispatch and release | The [post-MVP checks](handoffs.md#resume-after-the-relavium-mvp), merged Master validation, first GitHub-hosted probe, publication and production qualification remain separate. | NOT RUN |

**Review.** Three independent reviewers examined `5ea9ee9`. The corrections in `ed710d2` bind PR checks to the matching PR number, distinguish probes from deployments, prevent retired shared grants on installation, and clarify invoice and recovery checks. Three fresh reviewers examined that revision. The second pass separated SSH process tracking, checked forced receiver and rollback paths and differentiated stale probes from interrupted publications. The [implementation workflow](../../.agents/skills/implement-task/SKILL.md) still covers the resulting work. Keep the operator-specific steps in [the test runbook](../runbooks/helsinki-preview.md#publish-to-helsinki-test).

**Portal recovery.** Follow the [private transport suspension procedure](../../infra/hetzner/test-deploy/README.md#portal-private-transport). The operator retained the prior unit, baseline, pointers and firewall inventory under `/root/portal-change-20261221/`. Keep the retired public access grants withdrawn.

**StatusTide recovery.** The operator retained the original `statustide` tree, `statustide-preview.service` and `statustide-test.caddy` under `/root/ret21/`. If rollback is authorized, verify the previous browser restrictions, restore the tree under `/opt/relavium-previews/` and the unit under `/etc/systemd/system/`, then reload systemd. Before starting the reader, [restart the private Portal service and verify isolation](../runbooks/private-environments.md#uptimefinch-preview-transition). Confirm the restored tree is inaccessible from the Portal mount namespace and recheck both Portal and Admin web roots. Stop recovery if either check fails. Enable and start the reader and verify loopback 18787. Only then restore the snippet in `/etc/caddy/relavium-sites/`, validate the full Caddyfile, reload Caddy and repeat HTTPS checks. Keep UptimeFinch and production routes separate.

## PR 1 follow-up review

**2026-12-21 · Codex · development · P01-02 through P01-06.** The [original PR input](https://github.com/HodeTech/relavium-portal/commit/a302113dcce3cdb3ab05f9f9dd40a9924afcce4f) passed local CI, 35 operator tests, [PR validation](https://github.com/HodeTech/relavium-portal/actions/runs/50748896015) and [SonarCloud](https://github.com/HodeTech/relavium-portal/runs/156601364225). The first difference reported by `--compare` was the Portal index. A second clean Darwin arm64 build confirmed that **all six** files differ from the [installed baseline](../../tests/fixtures/preview-1143552.json). These are offline comparisons. No publication took place.

| Review area | Evidence and remaining limits | Verdict |
| --- | --- | --- |
| B1 and M1–M5 | Reproduced stale availability on the original input. The [current vectors](../reference/service-contracts.md#isolated-pilot-1) exercise withdrawal, same-revision conflicts, scoped account and attempt reads, frozen case restoration, payment matching and old-reader refusal. The [post-MVP handoff](handoffs.md#resume-after-the-relavium-mvp) remains open. | PASS |
| M6–M10 | Exercised clock correction, invalid acknowledgement time, missed minutes, refusals and missing or invalid retry delays. Verified both local service factories and all four pinned UptimeFinch comparisons, including the changed late-receipt result. | PASS |
| M11–M13 | Checked a stale lock, isolated compilation, direct builds, extra files in the prior UI and a mismatched server bundle before evaluation. A missing executable rejects through Node's event promise. The [build limits](../runbooks/development-environment.md#reproduce-locally) cover the trusted store, private scratch space and local replacement. | PASS |
| M14–M15 | Tested ten synthetic states in both languages on both origins. Chromium exposed an empty native meter value text, so the test checks the normalized numeric range and localized accessible description. Keyboard, touch, 320 px width, forced colors, reload and disabled or missing script checks passed. | PASS |
| M16–M21 | Tested absent units, shared limits, source restrictions, digest and policy checks, private origin and rollback failures. The sibling reader already denies the Portal root. Apply its [additional sandbox](../../infra/hetzner/test-deploy/README.md#reader-sandbox-during-a-coordinated-rebuild) only with the reader owner. The previous host installation remains distinct from this candidate. | PASS |
| PostgreSQL 16 | Verified refusal of a populated public schema and effect-role membership drift, append-only history, writer revocation, migration timeouts and cold restore. All eight corrections in the first batch waited concurrently. The full run made 800 calls in 100 batches, yielding 100 results and refusals of 100 second corrections and 99 mismatched retries. | PASS |
| Manual accessibility and operational qualification | Screen-reader hardware, additional browsers, host replacement, owner dispatch, actual publication, a representative capacity exercise and production recovery require separate evidence. A legacy probe is insufficient to enable publication. | NOT RUN |

**SSH parsing.** On Darwin, substitute only the host key path in temporary copies of both listener configurations with a disposable Ed25519 key. Run `/usr/sbin/sshd -t -f "$copy"` and `/usr/sbin/sshd -T -f "$copy"`. The private listener resolved to 10.203.77.1:2225 and only the Portal peer. The shared template resolved to 127.0.0.1:2224 and only the website and Catalog. Both disabled forwarding and forced their respective receiver under a bounded timeout. Neither command starts a listener.

### Offline candidate digests

The six SHA-256 values identify each HTML document, stylesheet and script. For both clean builds, the [same packager](../../infra/hetzner/test-deploy/package_preview.py) from `41867ef` also produced a normalized `test.tar` for comparison. The archive digest does not identify a previous workflow upload. Compare a future publication against its own reviewed manifest and the receiver result.

**`a302113` · Darwin arm64 · PASS**

```text
62eb44421acd135b08b7b9af9863cf3f1c29c6c0708b913159b3780ed4e106d0 admin/assets/index-Cc2aAIlZ.css
38eafcc5f62608107ea1808e97e4217b0cf6a432a41c1fbadea227c0ac812422 admin/assets/index-D-BGRf6J.js
914a5a033b180a7aebc8b57a3f372b0434d3ae11c39f4c95bb08f61b00932ad5 admin/index.html
21a2e4accba923412d2e6c1fe25aeb0e4e807278b7609c058ad87e38788cb343 portal/assets/index-BYJNU18F.js
62eb44421acd135b08b7b9af9863cf3f1c29c6c0708b913159b3780ed4e106d0 portal/assets/index-Cc2aAIlZ.css
240724cbaf1af9a878f98933bb005c299d1c7b98b6e52f6b3f6b8cdfb906fd53 portal/index.html
363ea748e7aa5dde65f353b212f82ae9d4f27770d72c6dc6eb84b013a86a2c59 test.tar
```

**`41867ef` · Darwin arm64 · PASS**

```text
4121f7d4fc9de6792aa4ac6050646bba2b8856ff904c75d205e58810e796d507 admin/assets/index-BPRGvj_q.css
09fdd35769b7074601056b8fe08012a684736209126dbee5a89c8b9583fd0f6a admin/assets/index-T8TSvOoN.js
671188d76a8ed83e8c55d813b829dae4eb0ed9d56518e56b1dcc60e6a0a767ea admin/index.html
4121f7d4fc9de6792aa4ac6050646bba2b8856ff904c75d205e58810e796d507 portal/assets/index-BPRGvj_q.css
2f7da9bfc3fa9128676c2e4cbfcd1d0c5ef13b579ea0aea2c5050c8a79520c4a portal/assets/index-BzreP6nw.js
e7971faa0382aec8d19d63bc8b21ae086d9c9af270f5f84943ab11c1b9e1195b portal/index.html
432a6efa42acdc9d8f52b3581a99b9e0f6d92a6d43c47390bc5204658475153b test.tar
```

### Independent checks

**Round one · `41867ef` · 2026-12-21.** Three independent reviewers examined contract and financial history, delivery and worker clocks, and the preview operator path. Regression checks now distinguish a renewed quote from its public release, preserve historical refund decisions beyond a window reset and measure a late retry delay from the last reliable clock value. Static rollback checks the baseline permissions available to Caddy. Publication requires the old active pointer to become the reported previous pointer.

| Check | Scope | Verdict |
| --- | --- | --- |
| Clean build at `41867ef` | Frozen offline install, lint, types, stack, five applications, 60 examples, isolated tests, PostgreSQL restore, offline Chromium preview, 45 operator tests, actionlint and ShellCheck on Darwin arm64 | PASS |
| Round one corrections | Targeted contract and worker checks, lint, types, actionlint and 45 operator tests | PASS |

**Round two · `dfc88ed` reviewed, `b3e752a` verified · 2026-12-21.** Three new reviewers traced contract consumers, build and observation behavior, and the operator recovery path. A returned release ID could outlive a withdrawal after an intervening publication. A confirmed subscription fixture could enter the prepaid writer. The [contract](../../.agents/skills/portal-contract-change/SKILL.md) and [financial](../../.agents/skills/portal-review-money/SKILL.md) review instructions now check both regressions. The [post-MVP handoff](handoffs.md#resume-after-the-relavium-mvp) repeats them with the accepted client and storage pair. No product decision or deployment authority changed.

| Check | Scope | Verdict |
| --- | --- | --- |
| Contract, writer and recovery | Reject retired releases after restore, backdated first decisions and subscription funding. Allow historical decision reads and independent prepaid confirmations. Replay, concurrency and cold restore passed. | PASS |
| Worker | A delivery tick prevents closing across a clock rollback. An identical replay of a buffered sample adds no rejection before a skipped interval is discarded. Four pinned offline UptimeFinch readers passed. | PASS |
| Operator | Recovery from a broken web pair clears the unusable target and permits a fresh probe. All 45 tests passed with both 077 and 002 caller masks. | PASS |
| Clean Darwin arm64 checkout | Frozen offline install, `pnpm run ci`, `pnpm run check:preview`, 45 operator tests, actionlint and ShellCheck passed. Verified local directory exchange and Finder metadata handling. All six SHA-256 values and the complete normalized archive match the [second digest block](#offline-candidate-digests). | PASS |
| Procedure and scope | Private synthetic replay is permitted by P00-08. Real payment or reader integration still requires P00-07. Both implementation names use a single procedure. | PASS |

## PR 1 compatibility and recovery

**2026-12-21 · Codex · development · incoming PR head `579091a8cf7c3009fe33763e97c17e2b0a73e826`.** These repetitions are isolated. The authorized [earlier host work](#cx33-retirement-and-test-approval) has its own record.

| Check and environment | Observation | Verdict |
| --- | --- | --- |
| Clean Darwin arm64 · `pnpm install --offline --frozen-lockfile` and `pnpm run ci` | Five builds, 60 offline examples, ten UI states, PostgreSQL seed, 800 calls yielding 100 results, 100 second corrections and 99 mismatched retries refused, cold restore. | PASS |
| Darwin arm64 · `pnpm run check:preview` and offline packaging | Six files verified. Normalized test.tar SHA-256 `432a6efa42acdc9d8f52b3581a99b9e0f6d92a6d43c47390bc5204658475153b`. | PASS |
| Darwin arm64 · [operator suite](../runbooks/development-environment.md#preview-and-status-checks) | 45 tests, actionlint and ShellCheck passed. | PASS |
| [Ubuntu x64 PR run](https://github.com/HodeTech/relavium-portal/actions/runs/50775177466) | GitHub validation and packaging succeeded. Test operation skipped. | PASS |
| [SonarCloud](https://github.com/HodeTech/relavium-portal/runs/156688041546) | Successful check with zero annotations. | PASS |
| Historical compatibility | The old `pilot-1` example file from `34d82de` and browser reader from `3302d7b` had both changed by `f53de87`. The later seven-state test did not demonstrate compatibility with that original reader. | FAIL |
| Integrated client, production and live publication in this review | Keep P00-07, post-MVP handoff, host upgrade and owner dispatch separate. | NOT RUN |

### Two independent rounds

**2026-12-21 · Codex · development · P00-08.** Each round used three fresh reviewers. No live deployment or host changes occurred during these two rounds. The earlier [operator actions](#cx33-retirement-and-test-approval) remain part of PR 1.

| Reviewed input | Evidence | Verdict |
| --- | --- | --- |
| Round one · `6b3b714` | Contracts, data and clocks, release operations, and tools and UI. Review reproduced contradictory permission reads, missed coverage at rollover, ambiguous PR identity, duplicate credential entries and clipped enlarged text. The old browser decoder requires its own isolated fixture origin. | FAIL |
| [Ubuntu validation](https://github.com/HodeTech/relavium-portal/actions/runs/50793335155) · `6b3b714` | The unit loader selected the original Caddy path over the staged copy. Changed verification to load one temporary unit directory. | FAIL |
| [SonarCloud](https://github.com/HodeTech/relavium-portal/runs/156749299320) · `6b3b714` | Reviewed the 30 annotations including SQL literals, branch complexity, accessible semantics and tool paths. | FAIL |
| Darwin arm64 · `5817b25` | Fresh install, suite, preview, operator checks and comparison against all four pinned readers passed. Reproduced reversal across both web origins under the actual preview policy. | PASS |
| [Ubuntu validation](https://github.com/HodeTech/relavium-portal/actions/runs/50794288488) · `5817b25` | Operator checks, builds, tests and packaging passed. Six hashes matched Darwin. | PASS |
| [SonarCloud](https://github.com/HodeTech/relavium-portal/runs/156752550463) · `5817b25` | Gate passed with five annotations. Removed embedded newlines from SQL literals and checked the listener against the independent runner routes. | PASS |
| Round two · `5817b25` | Client and permissions, storage and worker, delivery and builds. Confirmed incorrect UTC resets, a lost outcome one millisecond across a minute boundary, an explicitly linked newer failure hidden by a missing title and punctuation handling in synthetic netrc entries. | FAIL |

### Review disposition

- **H1, CON-01–06, TEST-01 and M4.** Restore [pilot-1](../reference/pilot-1.json) and the [historical reader](../../tests/prior/main.ts) byte for byte. Ship incompatible account and lookup examples in [pilot-2](../reference/pilot-2.json). A legacy uncertain result cannot authorize redispatch. All 64 device state pairs, non-owner calls, F14 alternatives, F17 windows, exact admission policy, exposure replay and UTC resets have isolated tests. Verify release withdrawal across restore independently of the example generator.
- **ST-01–06 and M1–3.** The writer now binds attempts across operations within a billing scope, journals changes and exposes verifiable paired debit and correction amounts to the scoped auditor. Changed retry intent differs from an ineligible target. Keep the shared function owner confined to the [disposable login model](../reference/data-ownership.md#isolated-storage-profile). Real request authentication, verified context creation, production role separation and retention need their owning integrations.
- **OPS-01–04 and M5–6.** An explicit expired observation no longer pauses unrelated work. Preserve incomplete coverage through clock faults. A shared synthetic clock gives no allowance for a future terminal. Use the [clock recovery procedure](../reference/operations.md#isolated-observation-profile) after a large correction. The local series covers one route and operation class. Multi-series scheduling and measured external readiness remain open.
- **WF-01–05 and VER-01–04.** A PR run is identified by its event, repository, branch, source and event-derived title. The latest explicitly linked failure blocks approval even with incomplete metadata. Missing links alone do not identify a PR. Test pagination, ambiguous results, timeouts and checks after attempted transfer. No actual dispatch qualified the runner yet.
- **INFRA-01–05, REC-05–08, HOST-04–05 and DOC-01–05.** Check file types, root ownership, effective listeners, peer separation and readable release paths. Require an explicit operator repair for a dangling previous pointer, separate edge installation and the [receiver upgrade](../runbooks/helsinki-preview.md#publish-to-helsinki-test). Reserve listener headroom outside the slice. No additional journey unit is assumed to fit.
- **TOOL-01–17 and UI-01–04.** Test isolated source capture, store, cache, application boundaries, writer exit, socket settings, pointer reversal and the served policy. Stream backpressure still uses bounded real socket sampling. Database contention observes blocked backends. Both measure actual runtime behavior. The six-file static shell has an English document default and marked bilingual loading text before script execution. React sets the requested language and title on mount. Keep inline scripts disabled.
- **M7–9 and EVID-01–05.** [Option B](../architecture/production.md#network-and-access-policy) uses direct Operations interfaces, redundant proof verification on coordination hosts and a separately priced managed broker. The [provider catalog](https://www.hetzner.com/cloud/load-balancer/) listed FSN1 and NBG1 when checked. Retain the placement assumptions and verify stock and pricing before any order. No new allocation or price approval. Historical test counts and the allocation decision remain separate from current qualification.

The [contract workflow](../../.agents/skills/portal-contract-change/SKILL.md) now requires independent historical reader and wire pins. Both implementation entries resolve to one procedure. The walkthrough allows isolated replay under P00-08 and holds a real provider connection for P00-07. The [post-MVP handoff](handoffs.md#resume-after-the-relavium-mvp) preserves the P01-03 then P01-04 order before reconsidering P01-06.

### Verified implementation and digests

**2026-12-21 · Codex · development · `69243d853ce768e68ab25b5a13a7ecc6bcdba6f4`.** This is the reviewed implementation after round two. The [PR](https://github.com/HodeTech/relavium-portal/pull/1) records the separate head containing this evidence. Record the exact resulting Master commit and checks before dispatch. Never reuse this PR build as an approved Master release.

| Check and environment | Observation | Verdict |
| --- | --- | --- |
| Clean Darwin arm64 · frozen offline installation and `pnpm run ci` | Lint, both TypeScript graphs, input checks, socket-only PostgreSQL 16.16, actual loopback backpressure and drain, five builds, 61 service examples and ten EN/TR UI states passed. | PASS |
| Darwin arm64 · worker and storage | Reproduced the lost adjacent observation before the correction. Invalid and early clock samples now retain unknown coverage. Confirmed forced row policies, 800 calls converging on 100 results, refusal of 100 second corrections and 99 mismatched retries, seed and cold restore. | PASS |
| Darwin arm64 · `pnpm run check:preview` and packaging | The two roots below passed offline checks. Verified localized dates in Los Angeles and Istanbul, summer and winter, enlarged text at 320 CSS pixels, keyboard, forced colors and failure states. | PASS |
| Darwin arm64 · independent reversal rehearsal | Switched the same pair of simulated origins from this revision to `579091a` and back under the private Caddy policy. Reloaded both pages in one offline Chromium context and compared all six file hashes at each selection. The separate decoder rehearsal projected an unopened pilot-2 account to the frozen pilot-1 reader. The gateway stream completed across pointer replacement and fresh process reads. | PASS |
| Darwin arm64 · operator checks | `python3 -B -m unittest` under 077 and 002 each ran 55 tests with 53 passing and two native skips. Both SSH configurations passed native checks. ShellCheck and actionlint passed. | PASS |
| Darwin arm64 · native Caddy and systemd | Tools unavailable on this workstation. See the independent Ubuntu checks. | NOT RUN |
| Darwin arm64 · `pnpm run test:status` | All four pinned offline readers passed their expected behaviors. At 24 hours plus one millisecond the first three returned 202 and `9a32958` returned 422. Only the last demonstrates the corrected cutoff. | PASS |
| Darwin arm64 · Relavium source checks | Both [host comparisons](../runbooks/development-environment.md#reproduce-locally) passed on the committed client archives. Each had 43 estimator and catalog, 11 provider, 175 host and 3 focused cases. These checks do not exercise a new Managed client decoder. | PASS |
| [Ubuntu x64 · validate and package](https://github.com/HodeTech/relavium-portal/actions/runs/50794942116) | Native actionlint, Caddy, sshd and systemd unit checks passed. Python ran 55 tests with one installed-unit skip. The separate unit check used temporary executable paths. CI, preview and packaging passed. All six file hashes matched Darwin. No upload or deployment. | PASS |
| [SonarCloud](https://github.com/HodeTech/relavium-portal/runs/156754809101) | Gate passed with zero annotations. No rule or exclusion change. | PASS |
| GitHub environment · read only | Sole branch policy `Master` and Actions variable `HELSINKI_TEST_READY=probe`. This checks configuration only. | PASS |
| Production, live CX33 upgrade, GitHub dispatch, real client acceptance, manual assistive technology and other browser engines | See [remaining acceptance](#remaining-p01-acceptance). Only existing synthetic previews are in scope for future test publication. | NOT RUN |

**SHA-256 · handoff inputs and normalized preview archive**

```text
2bda6627c9bf1aac7165767e38e0f95eb571409e6af5c677544128cbfac96d7e  docs/reference/pilot-1.json
efd3ebc12cefac97680e321de69b3d3131c13c8fa7e39396caff5cfa85594032  docs/reference/pilot-2.json
e0bdf2c482f1ad5781742037cf8b25e72b014622de580a47cd54736eeeff9758  tests/prior/main.ts
68d7abbac931650f405c29aadb14788b305ffed90ef2c11ffecb234cefb2e48e admin/assets/index-Bx7DIu5E.css
e9fb4f485dc16b616724324ddd356d10b3d526b9b5aa1e4e0397d30ba3939bfa admin/assets/index-BxO1lhLm.js
2d6567d4e14149cedf662b0c5ff7682d7b767c12bb49c600ea8998d135857e60 admin/index.html
5f2579d2f458de72a1040ac20d8b6d0a23ef7c025b5e9d56904643b077123968 portal/assets/index-B4FhWbZx.js
68d7abbac931650f405c29aadb14788b305ffed90ef2c11ffecb234cefb2e48e portal/assets/index-Bx7DIu5E.css
d260896e0dfa4a42675247d747e2cff58a52c5db063b8b9e028ca8ad53b87a2c portal/index.html
0fce17382c2279a17f2252d9f186e064a973801ad5f553bc7068c780cb462d48 test.tar
```

**Review prompt.** Compare [the corrections](https://github.com/HodeTech/relavium-portal/compare/579091a...69243d8) with the original reader, the scoped correction audit and the tests around the minute boundary. Check how a missing PR title, an older successful run and a newer failed run affect eligibility. Require an operator-verified receiver and a separate owner probe before any publication.

## PR 1 merge verification

**2026-12-21 · Codex · P01-01 through P01-06 · isolated development.** [PR 1](https://github.com/HodeTech/relavium-portal/pull/1) merged at 12:07:05 UTC from `development` (`b2fefb6d6336009f6a2b8c45113f41ec978c4175`) into [Master](https://github.com/HodeTech/relavium-portal/commit/116c7c03b2562d3fe423a853c2713788f63de11f) (`116c7c03b2562d3fe423a853c2713788f63de11f`). The PR head and merge have the same Git tree. The [two independent review rounds](#two-independent-rounds) and [verified implementation](#verified-implementation-and-digests) apply to that content.

| Check and environment | Observation | Verdict |
| --- | --- | --- |
| [PR validation](https://github.com/HodeTech/relavium-portal/actions/runs/50795391534) · Ubuntu x64 | The reviewed head passed validation and packaging. | PASS |
| [PR SonarCloud](https://github.com/HodeTech/relavium-portal/runs/156756278303) | Quality gate passed with zero annotations. | PASS |
| [Master push](https://github.com/HodeTech/relavium-portal/actions/runs/50796999164) · Ubuntu x64 | Validation and packaging passed. The Python suite ran 55 tests with one installed-unit skip. Staged unit verification ran separately. The deployment job was skipped. | PASS |
| [Master SonarCloud](https://github.com/HodeTech/relavium-portal/runs/156762055956) | Quality gate passed with zero annotations. | PASS |
| Master · clean Darwin arm64 copy | Frozen offline installation, `pnpm run ci` and `pnpm run check:preview` passed. Five builds, 61 service examples, EN/TR previews, isolated rollback, 800 correction calls yielding 100 results and cold restore passed. | PASS |
| Master · Darwin arm64 package | The [six file hashes](#verified-implementation-and-digests) matched the Master runner output. The normalized archive and both JSON contract digests matched the recorded values. | PASS |
| Master · Darwin arm64 operator checks | 53 of 55 Python tests passed. Native Caddy and systemd checks were unavailable locally. Both SSH policy checks, actionlint and ShellCheck passed. | PASS |
| Master · Darwin arm64 local receiver | `pnpm run test:status` matched the expected results for all four pinned UptimeFinch readers. The worker tests exercised readiness, a stalled probe, incident routing, clock recovery and missing acknowledgements. | PASS |
| GitHub environment · read only | The sole deployment branch policy was `Master`. The Actions variable `HELSINKI_TEST_READY` was `probe`. No workflow dispatch was recorded for this merge at review time. | PASS |
| Helsinki · receiver upgrade, owner probe and publication | No host change or release was part of merge verification. Follow the [operator procedure](../runbooks/helsinki-preview.md#publish-to-helsinki-test) against the then-current Master commit. | NOT RUN |

Use the [register](tracking.md#p01) for full acceptance and the [remaining checks](#remaining-p01-acceptance) for the client, storage, environment and monitoring handoffs. For [P02-01](p02-accounts.md#p02-01-create-and-recover-an-account), these results cover only the exercised storage and isolation behaviors. Verify the required inputs again before using them. External identity, mail and payment services remain subject to [P00-07](entry-review.md#real-integration).

## Relavium account reader

**2026-12-21 · Codex · P00-08 · R5-01 and P01-03.** The owner brought the disconnected comparison forward during MVP review. [Relavium's baseline](../../../Relavium/docs/roadmap/phases/phase-5-managed-inference.md#isolated-client-baseline) and the [Portal ownership table](handoffs.md#cli-contract-ownership) agree for this exercise. The private pair is Portal [PR 1](#pr-1-merge-verification) with the [unchanged JSON digests](#verified-implementation-and-digests) and Relavium `785d85d55ea95e22d5a74821ee6bdee717d14fd4`. The comparison tool is pinned at Portal `f1df6d0351dc9a09856486662b65220fdf96454f`.

| Check on macOS 27.0.1 arm64 · Node 22.23.1 | Result | Verdict |
| --- | --- | --- |
| Relavium · before `1b226ad7a`, initial reader `7734561a4` and corrected reader `785d85d55` | Clean local builds with the locked pnpm 9.12.3 workspace. Historical host comparison, with no preserved command for this exact three-revision selection, passed 43 library, 11 provider, 175 CLI and 3 workflow and chat tests on each revision. It filtered 45 provider and 315 command cases. See the [earlier baselines](#cli-baseline-comparison) separately. | PASS |
| Relavium · account-free execution | In fresh homes the built CLI completed the local example with the same greeting, count 6, zero input and output tokens and zero cost. The entry file SHA-256 remained `f6412765d688191ef90438bea250f8bb30e8a43e4bfa097e5796ba5086e5e264`. The bundle input list excluded the offline reader. | PASS |
| Relavium · workspace and focused verification | The initial reader passed the full lint, typecheck and test run with 28 successful tasks, 52,744 tests passed and 106 skipped. After correction, lint, typecheck, build, formatting, three planning checks, all 28 reader tests and the host comparison passed. | PASS |
| [Private comparison](../runbooks/development-environment.md#reproduce-locally) · `sh tools/client-baseline.sh ../Relavium accounts` | The client read seven original accounts, eight current accounts and eight original errors from the exact pinned envelopes. Both versions preserved absent, unopened, active, exhausted and uncertain windows. The current reader retained the pause. Only current uncertainty yielded a scoped lookup target. Expired, foreign and mismatched inputs were refused. | PASS |
| Portal · `dec751f` · `pnpm run ci` and `pnpm run test:status` | The service suite checked 61 examples including permissions, reversals, withdrawal history and replay. Isolated PostgreSQL passed migrations, role and tenant checks, retries, 800 correction calls and cold restore. The four pinned UptimeFinch comparisons matched expectations. | PASS |
| Shipped MVP and operating systems | Await the actual tag, installed package, approved range, real credential store and host checks. A manifest marked 0.1.1 does not identify this source pair. No Managed connection or release was attempted. | NOT RUN |

**Independent review.** Round one identified catalog-specific number spelling and an invalid error lifetime classified as stale. Two new regression tests failed before correction. The reader now validates integer values under the account schema and rejects impossible validity ranges before checking the clock. Fresh reviewers checked the corrected reader and isolation. The current [accounts command](../../tools/client-check.sh) replays the pinned envelopes and 28 reader tests. The separate hosts command uses 6697f305b, so it cannot reproduce the historical comparison on the reader commits. The final 232 tests and sample were repeated after the second review flagged the earlier evidence date.

Only this exact pair supplies the isolated input. Follow the [release handoff](handoffs.md#resume-after-the-relavium-mvp) before closing R5-01 and P01-03. Repeat the P01-04 review immediately after P01-03 acceptance. No external integration follows from these results.

## Helsinki receiver and owner probe

**2026-12-21 · P01-05 · Codex · operator-authorized CX33 maintenance and one owner-approved probe.** [PR 1](https://github.com/HodeTech/relavium-portal/pull/1) merged into Master at `116c7c03b2562d3fe423a853c2713788f63de11f`. The [operator procedure](../../infra/hetzner/test-deploy/README.md#portal-private-transport) applies to the dedicated Portal listener only.

| Check and environment | Observed result | Verdict |
| --- | --- | --- |
| Clean Master · Darwin arm64 | Frozen offline install, CI, preview and 53 of 55 Python checks passed. Caddy and systemd checks skipped locally. The workstation comparison found the expected Portal index difference from the selected release. | PASS |
| CX33 · maintenance | With dispatch disabled, no running delivery and a separate recovery session, saved the `3a64211` files under root-only custody. Installed only the receiver, dedicated SSH policy and listener unit from the reviewed merge. Verified all three hashes, policy, service limits and unit. Restarted only that listener. Kept the operator backup and disarmed timed recovery after verification. | PASS |
| CX33 · private access | Two local probes returned `portal ready ../1143552 previous=none`. Both private UI origins passed. Shared service processes, release links, keys and firewall were unchanged. After maintenance the preview slice reported 223,653,888 bytes and 35 tasks within 3 GiB and 192 tasks. | PASS |
| [Owner probe](https://github.com/HodeTech/relavium-portal/actions/runs/50833653426) · GitHub Actions | Both jobs passed on the exact Master commit. Python ran 55 tests with one skip. Runner and workstation agreed on the [six candidate hashes and test.tar digest](#verified-implementation-and-digests). The runner verified the dedicated connection, new response format and HTTPS challenges. Readiness remained `probe`. | PASS |
| Helsinki · served content | All six authenticated files still matched [1143552](../../tests/fixtures/preview-1143552.json) after the run. Portal and Admin returned 200 after the challenge. API and gateway remained reserved at 503 after authentication. Website, Catalog and the three UptimeFinch test hosts passed their expected checks. | PASS |
| Application publication, production and external business integrations | Outside this approval. Keep the current pair selected. Do not replay the run. A new operation requires separate approval under [ADR-0011](../decisions/0011-portal-test-delivery.md). | NOT RUN |

For receiver recovery, locate the operator's root-only 2026-12-21 backup, verify the saved set and restore all three files together under a separately authorized maintenance window. Validate the policy and unit and recheck the private listener without moving either application pointer. Keep readiness disabled if the legacy response returns.

## Isolated foundation follow-up

**2026-12-21 · Codex · development `5f515372143fe90a06e89e94828631c8cbc847ee` · P00-08 · Darwin arm64, Node 22.23.1 and Bun 1.5.0.** A clean rebuild with `pnpm run ci` and `pnpm run check:preview` verified the committed inputs. The [product naming decision](../product-scope.md#relavium-access) applies to the local UI. The [client adapter](handoffs.md#cli-contract-ownership) remains with Relavium.

| Check and environment | Observed result | Verdict |
| --- | --- | --- |
| P01-04 · disposable PostgreSQL | [Storage rehearsal](../../tests/storage.ts) matched a private digest of all ten scoped tables before and after cold restore. Both owners reused the same external identifiers. The delivered purchase retained its invoice, funding, signed debit, linked correction and 125,000 micro-USD balance. Replaying the same receipt or outbox job changed no history. A conflicting amount failed. The pending owner received exactly one 1,000,000 micro-USD credit after restore. | PASS |
| P01-05 · isolated staging rehearsal | The five builds passed CI. Built services refused live configuration and external callbacks. Checkout, callback and inference paths stayed unavailable. Portal and Admin retained their separate workspace identities with the new name in English and Turkish at 320 CSS pixels. | PASS |
| P01-06 · isolated worker | [Controlled timers](../../tests/observation-runtime.ts) kept readiness responsive with a stuck account probe, rejected late readiness after stop and bounded a stalled delivery. The built host started and stopped the default timers. Three 20-attempt groups independently reported operational, down and degraded. Only the primary counts entered the local receiver. | PASS |
| P01-06 · offline readers | `pnpm run test:status` reproduced the [four pinned results](../reference/uptimefinch.md#isolated-comparison-with-the-relavium-reader), including three historical 202 responses and the corrected 422 for a new event one millisecond late. | PASS |
| Full P01 acceptance | See [remaining dependencies](#remaining-p01-acceptance) for the released client, subsequent storage review, infrastructure approval and integrated qualification. | BLOCKED |

### First independent review

**2026-12-21 · three Codex reviewers · `946190c..5f51537`.** The storage reviewer confirmed the scoped payment and restore assertions. Both the storage and experience reviewers requested an exact source pin. The experience reviewer identified ambiguous first-install instructions and the missing legacy lookup condition. Separate maintenance from provisioning, preserve static origin titles and keep lookup blocked without an authorized attempt ID.

The runtime reviewer reproduced an incorrect healthy minute when a conflicting attempt arrived with an invalid series. The regression reproduced locally before correction. Check the identity across adjacent minutes even on malformed input. Include both UTC bounds on each retained private report. Keep a referenced shutdown deadline after cancelling both timers. The focused Node 22 harness had exited with an unsettled await while Bun completed. It now terminates on a stalled receiver.

### Second independent review and final checks

**2026-12-21 · three new Codex reviewers · `946190c..2f862c5`.** The runtime and scope reviewers identified the reverse arrival case. The malformed event could arrive first, lose its identity and leave a later conflicting minute healthy. Reproduced the missing rejection. Retain bounded rejected keys through close and report incomplete coverage on overflow. The delivery and scope reviewers found an assertion hidden by transport error handling. The built host now counts sink calls and asserts zero after shutdown. Clarified when the operator can enable a future job and distinguished the development name from the selected Helsinki pair.

**Corrected implementation · `567aa181c10fd199047608e1b47450121cdd89ae` · same isolated workstation.** Use this revision for the checks below. Neither review round granted deployment permission.

| Check | Observed result | Verdict |
| --- | --- | --- |
| `pnpm run ci` | Five applications built. Browser checks, 61 contract cases, staging separation, rollback, scope and restore passed. The 800 concurrent correction calls still produced 100 results. | PASS |
| Worker · Bun and focused Node 22 harness | Both chronological directions and both arrival orders for malformed samples and unknown series produced incomplete empty exports. Rejected-key overflow stayed bounded. A UTC fault retained the previous window, recovery replaced it, and shutdown completed even with an unresponsive receiver. | PASS |
| `pnpm run check:preview` and offline Chromium | Both manifests matched the clean commit. Portal and Admin in EN and TR had no horizontal overflow at 320, 360, 375, 390, 430, 768 and 1280 CSS pixels. At 320 the shorter header kept the language switch beside the product name. | PASS |
| `sh tools/client-baseline.sh ../Relavium accounts` | Relavium `785d85d55` matched 7 original accounts, 8 refusals and 8 supplementary accounts. All 28 decoder tests passed. The shipped host comparison remains outstanding. | PASS |
| `pnpm run test:status` | Repeated all four offline reader comparisons. Historical and corrected late-event behavior matched the recorded results. | PASS |
| Workflow and register | Verified relative links and anchors in the changed documents and checked 116 tasks for cycles with and without conditional inputs. The existing implementation and verification procedures still apply. Recovery and timing regressions live with their tests. | PASS |
| Publication and connected qualification | No new dispatch, production allocation, live inference, checkout or connected staging was part of these checks. | NOT RUN |

**Review prompt.** Compare `946190c..567aa18`. Check the two restored owners before and after a retry, both arrival orders for conflicting attempts, the retained UTC window and the primary-only export. Compare development previews with the unchanged Helsinki release before considering any future publication.
