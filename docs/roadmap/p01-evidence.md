# Isolated P01 evidence

**2026-12-19 · Codex · development · P00-08 only.** Clean documentation baseline `0346274`. Darwin arm64, Node 22.23.1. All input synthetic. Recheck changed inputs at their consumers. No deployment, provider, identity, payment, email or status service connected.

## Stack and client input

[ADR-0008](../decisions/0008-isolated-toolchain.md) and [entry boundaries](entry-review.md). Initial evaluation at 15:18–15:21 UTC. Use the first P01 commit in this branch for the initial workspace and repeat with the matching lock.

| Check and environment | Expected and observed | Verdict |
| --- | --- | --- |
| Temporary candidate directory, exact ADR versions | React rendered Turkish button text, Router in memory, Query cache cleared, Tailwind compiled flex. Better Auth device plugin returned endpoints and BullMQ Queue imported in Bun. Import checks only. | PASS |
| Local `pnpm test:stack` | Clean process rejected mixed or missing inputs before service startup. Drizzle read PostgreSQL 16.16 on a private Unix socket. Loopback Hono stream slowed on paused read, second request completed, abort observed within 1.5 s, server stopped and cluster shut down. | PASS |
| Local client source `sh tools/client-baseline.sh` | Relavium `e18cd3bce9b49dc265990871873f51ece4a564a5`, CLI 0.1.1 source. 43 estimator, catalog and usage tests and 11 provider selection tests passed. 45 unrelated CLI tests filtered. | PASS |
| Full R5-01 | Relavium owns remaining Home, chat, signed seed, keychain, offline resume, before/after run and host matrix. Require clean client artifacts and joint review before accepting any release. | NOT RUN |
| Redis failover, queue operations, real identity and deployment | Require dedicated qualification and scope review at consuming milestones. | NOT RUN |

The client probe archives pinned sources and uses the prepared sibling's installed dependencies. Local changes exist outside those tests. No client artifact is certified. P01-03 consumes only the observed local provider selection, cost ceiling and usage semantics for offline examples. No Managed transport version is supported by this baseline. Relavium owns provider discovery, host budget decisions, device custody and the reader. Portal owns account, prices, permissions, admission, status and settlement. No conversion of private procurement cost into a client price. Keep legacy login, domain and ownership differences at P00-05/R5-00. Repeat on the client owner's reviewed baseline before interoperability claims.
