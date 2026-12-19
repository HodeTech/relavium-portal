# First development environment

**Product Phase 2 · Build Phase 5 · 2026-12-19 · Design baseline**

Use this sequence for P01 under [P00-08](../roadmap/entry-review.md#isolated-development). Run as a non-root user. The [toolchain](../decisions/0008-isolated-toolchain.md) is pinned for private builds.

## Reproduce locally

Use Node 22.23.1 with Corepack and pnpm 10.34.10. Prepare dependencies with `pnpm install --frozen-lockfile` and `pnpm exec playwright install chromium --only-shell`. Once cached, add `--offline` to the install and reuse that browser. The Darwin PostgreSQL wrapper has an empty symlink list and its install script stays disabled. Linux x64 is a separate target. No Docker daemon is required.

Run `pnpm lint`, `pnpm typecheck` and `pnpm test:stack`. Use `pnpm format` for source formatting. The launcher creates and removes a private cluster and temporary HOME. It requires a loopback socket, a writable /tmp and no product secrets. Run `sh tools/client-baseline.sh` separately with the pinned Relavium Git object, cached pnpm 9.12.3 and its offline store. No sibling is required for Portal builds.

## Background

Read the three roadmap indexes from the [repository guide](../../README.md), identify the task and inspect local changes. Markdown work needs no customer data, credentials, infrastructure or dependency installation. Use the actual repository layout and treat the [proposed workspace](../project-structure.md) as future structure.

## Isolation check

Before running a service, inspect effective configuration without printing secrets. Limit application connections to the named local substitutes. No inherited provider, payment, identity or production credentials may be available. Verify with a local test that an unmapped destination, callback or missing substitute stops the request before any external call. Record the revision and result. Keep remote deployment and publication jobs disabled. Treat isolation failure as a stop condition.

## Local work as components become available

1. Record the approved runtime, package manager, lockfile, workspace toolchain and supported host platforms in [technology evaluation](../tech-stack.md). Verify a clean checkout using the approved versions. Record the real install, format, lint, typecheck, migration, test, build and teardown commands here once they exist.
2. Isolate local databases, transient state, mail capture, simulated upstream and simulated merchant. Give each environment a distinct namespace and disposable identities. No production account, callback, payment method, queue or provider credit may be reachable by default.
3. Create synthetic customers with different owners, one CLI device each, one limited staff role, an alternative deployment and a separate organization fixture. Use a deterministic clock and independent initial balances. Confirm one account cannot read another's documents.
4. Start with identity and contract examples. Then introduce a verified offer, reserve a bounded call, interrupt the stream and reconcile by operation identity. Record the result before enabling customer-facing payment flows.
5. Exercise a simulated payment twice with the same business reference. Verify a single activation, one settlement and history on the correct owner. Change the display currency and verify that posted USD does not move.
6. Confirm that rebuilding short-lived state preserves pending holds and withdrawals. Clean up only the named disposable resources. Record setup duration, host, revisions, reproducibility and failures.

## Automation expected from P01

A clean isolated job should validate source formatting, types, tests and dependency direction. Detect affected consumers of shared contracts. Add isolated storage, accessibility and compatibility tests to the relevant changes. Build independent artifacts and record their revisions. After [P00-07](../roadmap/entry-review.md#real-integration) run a separate approved staging workflow for integration checks requiring external service access. No pull-request check should need production credentials.

Return the actual commands, observed results, approved exceptions and rollback procedure to the owning tasks. Until those commands exist, report documentation verification alone.
