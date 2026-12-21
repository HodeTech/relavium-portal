# Private development environment

**Product Phase 2 · Build Phase 5 · 2026-12-19 · P00-08**

Read the [current position](../roadmap/current.md), [task inputs](../roadmap/tracking.md) and [workspace map](../project-structure.md). Keep actual environments, external sandboxes and publication outside these checks. No production credentials, Docker daemon or sibling checkout are needed for the Portal suite.

## Reproduce locally

Run from the root of a Git checkout as a non-root user. [ADR-0008](../decisions/0008-isolated-toolchain.md) pins Node 22.23.1 with Corepack and pnpm 10.34.10. Darwin arm64 and the Ubuntu x64 PR runner have [isolated evidence](../roadmap/p01-evidence.md#pr-1-review). Recheck the native database and Chromium on each target. Use a trusted dependency cache. For initial preparation run `pnpm install --frozen-lockfile` and `pnpm exec playwright install chromium --only-shell`. Both database packages declare a symlink hydration script. The Darwin pin has an empty map and its script is explicitly ignored. Only the pinned Linux package may run the lifecycle script.

Keep the browser sandbox enabled. The [Ubuntu 24.04 workflow](../../.github/workflows/helsinki-test.yml) uses the runner's preinstalled [Chrome channel](https://playwright.dev/docs/browsers#google-chrome--microsoft-edge) with `PORTAL_BROWSER=chrome` for the browser probes. The [AppArmor profile](https://chromium.googlesource.com/chromium/src/+/main/docs/security/apparmor-userns-restrictions.md) applies to the installed Chrome path. The runner records the browser version on each run. It may change independently of the pinned Playwright version. The local default uses the Playwright headless shell.

After [checking isolation](#isolation-check), run the following with the dependencies, package manager and browser cached.

```sh
pnpm install --offline --frozen-lockfile
pnpm run ci
```

This local CI entry point runs the checks below in order. The lock and application manifests govern the graph. The [Helsinki workflow](helsinki-preview.md#publish-to-helsinki-test) uses this same local suite on a GitHub-hosted Linux runner. Only a fresh owner dispatch for a reviewed `Master` commit can publish the two isolated UI builds.

| Command | Check |
| --- | --- |
| `pnpm lint` and `pnpm typecheck` | Biome checks including formatting and strict TypeScript validation. Use `pnpm format` to rewrite formatting and inspect the diff. |
| `pnpm test:stack` | Reject unsafe configuration, start a private database, verify Bun, Hono, PostgreSQL, Drizzle, stream backpressure, concurrent read, disconnect and drain. Build and keyboard-check a browser fixture. |
| `pnpm build` | Rebuild all five contract consumers into independent `apps/*/dist` directories with local artifact manifests. For a single target use `pnpm build portal`, substituting admin, api, gateway or worker as needed. |
| `pnpm test` | Check [versioned examples](../reference/service-contracts.md#isolated-pilot-1), permission races, simulator and local telemetry. Exercise prior and current readers during a portal-only reversal with an active gateway stream. Check EN/TR previews in offline Chromium. |
| `pnpm test:storage` | Apply [transactional migrations](../../packages/database/migrations) inside a disposable writer. Test role scope, concurrency and replay. Restart from an encrypted cold copy and recheck balances, privileged corrections and pending work. |

Both the full build and direct package commands such as `pnpm --filter @portal/api build` check the installed pnpm lock against the checkout. They copy the captured source to a private directory and run a fresh frozen offline install there with store integrity checks enabled and lifecycle scripts disabled. Only that private graph supplies the compiler and application dependencies. Keep the pinned pnpm store available and trusted. A missing cache entry or stale installed lock stops the build. Workspace checks also run for single targets.

Builds verify the source again before replacing local outputs. The [local exchange helper](../../tools/exchange.py) requires system Python 3 with ctypes and a filesystem supporting `RENAME_SWAP` on Darwin or [`RENAME_EXCHANGE` on Linux](https://man7.org/linux/man-pages/man2/rename.2.html). Each application stages a complete directory beside `dist`. The first build renames it into place. Later builds exchange the two directories atomically and stop if the host cannot perform the exchange. A failed exchange leaves the old directory selected. Keep builds and artifact checks sequential because the five applications change independently. Reject mixed artifacts and rebuild the complete set after an interruption.

Rebuild all five consumers before `pnpm test` when the commit, clean or dirty state, inputs or lock changes. A mismatched artifact is a failed check. Inspect the manifest before rebuilding. Preserve the prior release and follow the [reversal procedure](production-readiness.md#future-build-and-reversal-order) for any incompatible deployable change.

For the separate R5-01 input use `sh tools/client-baseline.sh` with the [pinned Relavium source](../roadmap/p01-evidence.md#stack-and-client-input), cached pnpm 9.12.3 and its offline store. The script uses a supervised child process group and Python 3 to extract only regular files from relative paths in the pinned Git archive. It stages that source in a temporary directory and rebuilds its library dependencies there. A missing cache or source leaves this check unverified.

Use `sh tools/client-baseline.sh ../Relavium prior-hosts` and then `sh tools/client-baseline.sh ../Relavium hosts` to compare the two pinned CLI revisions. These additional checks build SQLite from the dependency source with local Node headers, npm's node-gyp and a native build toolchain. On macOS they also require rustup, Rust 1.98.0 and cached locked crates for Relavium's filesystem adapter. A missing adapter prevents the test provider registry from verifying file permissions. Check the unmodified catalog verifier and installation tests, mock keychain, local Home and resume behavior, provider setup, scripted workflow and chat. The checks use disposable homes. Keep these source results separate from distributed builds and actual operating-system credential qualification.

## Isolation check

Inspect effective configuration without printing secrets. Use only a private writable temporary directory, loopback and the [approved memory substitutes](private-environments.md#access-and-custody). Do not expose a real account, callback, production queue or funds. The isolated launcher creates a new owner-only HOME in the operating system’s temporary directory, checks the environment, and starts PostgreSQL on its own Unix socket. Missing substitutes, mixed destinations and unmapped callbacks must fail before an external request. Stop on a failed isolation check.

The launcher uses a fresh private directory per invocation. Its children share this directory, and browser probes use separate homes. These process settings and in-memory substitutes do not enforce a system-wide network block. Use a network-restricted host or runner for OS-level egress isolation.

The launcher stops the writer and cleans up its scratch directory on normal completion. An immediate shutdown (SIGQUIT) disqualifies the writer from a cold copy even on exit code zero. If clean shutdown cannot be confirmed, identify the exact isolated process and directory and verify exit before removing that directory. Retain redacted failure evidence. Build output stays in the ignored application directories. No persistent migration or recovery command targets an existing database.

## Preview and status checks

Run `pnpm run check:preview` after a full build from a clean reviewed checkout. The command checks local consistency and loads the referenced module and stylesheet in offline Chromium. It checks local `apps/{portal,admin}/dist` directories against Git, input fingerprints, lockfile and manifest digests. The [Helsinki server](../../infra/hetzner/Caddyfile) serves two manifest-free roots under the same release pointer. The local rollback test switches a temporary Portal pointer independently. Verify a real preview reversal separately, including the Admin root. Each root has one index, one script and one stylesheet. Compare the six listed paths and hashes to the intended release. Keep manifests, credentials, server configuration and services outside those roots. This command neither packages nor uploads files. The local suite also rehearses rejection of extra files, altered bytes and links. Keep the prior revision for rollback.

Run `(cd infra/hetzner/test-deploy && python3 -B -m unittest)` for offline receiver, operator, deployment policy and rollback checks. The policy tests require Python 3 with PyYAML, Bash, `jq` and `sha256sum` and evaluate synthetic GitHub settings without making any API requests. On the authorized workstation only, follow the [shared host procedure](../architecture/helsinki-test.md#publishing-and-future-services) after the clean build. Run the health check before comparing files and follow [the dispatch rules](helsinki-preview.md#publish-to-helsinki-test). Leave the release selected on a match. Keep credentials and remote requests outside local CI.

For byte parity with the first Helsinki source use `pnpm run check:preview --baseline`. This additionally compares all six files to [independently rebuilt digests](../../tests/fixtures/preview-1143552.json) from clean `1143552`. Treat this as a historical regression check only. After intentional UI changes, obtain a separate reviewed digest record before promotion. Keep the prior evidence. Neither a self-reported manifest nor a local comparison proves what a remote server actually serves.

For status changes run `pnpm run test:status` separately with the UptimeFinch checkout at `../UptimeFinch`, or supply its local path as the final argument. This optional comparison needs Python 3, npm and a populated npm cache for all four [pinned revisions](../../tools/status-baseline.mjs). The launcher builds private synthetic vectors once, extracts only relative regular files from committed source without replacement objects or network fetches, copies locked package content into a disposable cache, installs from each lock offline with scripts disabled, then runs the [in-process comparison](../../tools/status-reader.mjs) with a separate disposable database for each revision. It opens no listener. A missing revision or cache leaves paired verification pending. Portal CI exercises its producer without requiring a sibling. Check the [version-specific late-event boundary](../reference/uptimefinch.md#isolated-comparison-with-the-relavium-reader) even if the characterization passes.

## Further checks

Use the [evidence record](../roadmap/p01-evidence.md) for tested boundaries. Account linking, real host recovery, deployed routes, remote delivery, real spending and full site recovery require the applicable task and [integration prerequisites](../roadmap/entry-review.md#real-integration). Preserve separate simulated, staged and live verdicts.
