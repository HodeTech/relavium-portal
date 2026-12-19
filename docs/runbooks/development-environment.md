# Private development environment

**Product Phase 2 · Build Phase 5 · 2026-12-19 · P00-08**

Read the [current position](../roadmap/current.md), [task inputs](../roadmap/tracking.md) and [workspace map](../project-structure.md). Keep actual environments, external sandboxes and publication outside these checks. No production credentials, Docker daemon or sibling checkout are needed for the Portal suite.

## Reproduce locally

Run from the root of a Git checkout as a non-root user. [ADR-0008](../decisions/0008-isolated-toolchain.md) pins Node 22.23.1 with Corepack and pnpm 10.34.10. Darwin arm64 is the tested host. Linux x64 needs separate qualification, including the native PostgreSQL package and browser prerequisites. Use a trusted dependency cache. For initial preparation run `pnpm install --frozen-lockfile` and `pnpm exec playwright install chromium --only-shell`. The Darwin database wrapper needs no install script.

After [checking isolation](#isolation-check), run the following with the dependencies, package manager and browser cached.

```sh
pnpm install --offline --frozen-lockfile
pnpm run ci
```

This local CI entry point runs the checks below in order. The lock and application manifests govern the graph. No remote runner or deployment job is enabled.

| Command | Check |
| --- | --- |
| `pnpm lint` and `pnpm typecheck` | Biome checks including formatting and strict TypeScript validation. Use `pnpm format` to rewrite formatting and inspect the diff. |
| `pnpm test:stack` | Reject unsafe configuration, start a private database, verify Bun, Hono, PostgreSQL, Drizzle, stream backpressure, concurrent read, disconnect and drain. Build and keyboard-check a browser fixture. |
| `pnpm build` | Rebuild all five contract consumers into independent `apps/*/dist` directories with local artifact manifests. For a single target use `pnpm build portal`, substituting admin, api, gateway or worker as needed. |
| `pnpm test` | Check [versioned examples](../reference/service-contracts.md#isolated-pilot-1), permission races, simulator and local telemetry. Exercise prior and current readers during a portal-only reversal with an active gateway stream. Check EN/TR previews in offline Chromium. |
| `pnpm test:storage` | Apply [transactional migrations](../../packages/database/migrations) inside a disposable writer. Test role scope, concurrency and replay. Restart from an encrypted cold copy and recheck balances, privileged corrections and pending work. |

Rebuild all five consumers before `pnpm test` when the commit, clean or dirty state, inputs or lock changes. A mismatched artifact is a failed check. Inspect the manifest before rebuilding. Preserve the prior release and follow the [reversal procedure](private-environments.md#sizing-and-reversal) for any incompatible deployable change.

For the separate R5-01 input use `sh tools/client-baseline.sh` with the [pinned Relavium source](../roadmap/p01-evidence.md#stack-and-client-input), cached pnpm 9.12.3 and its offline store. The script archives that Git object in a temporary directory and rebuilds its library dependencies there. A missing cache or source leaves this check unverified.

## Isolation check

Inspect effective configuration without printing secrets. Use only a private writable temporary directory, loopback and the [approved memory substitutes](private-environments.md#access-and-custody). Do not expose a real account, callback, production queue or funds. The isolated launcher creates a new HOME under `/tmp`, checks the environment, and starts PostgreSQL on its own Unix socket. Missing substitutes, mixed destinations and unmapped callbacks must fail before an external request. Stop on a failed isolation check.

The launcher stops the writer and cleans up its scratch directory on normal completion. If shutdown cannot be confirmed, identify the exact isolated process and directory and verify exit before removing that directory. Retain redacted failure evidence. Build output stays in the ignored application directories. No persistent migration or recovery command targets an existing database.

## Further checks

Use the [evidence record](../roadmap/p01-evidence.md) for tested boundaries. Account linking, real host recovery, deployed routes, remote delivery, real spending and full site recovery require the applicable task and [integration prerequisites](../roadmap/entry-review.md#real-integration). Preserve separate simulated, staged and live verdicts.
