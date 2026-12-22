# Portal ADR-0014 — Rehearse the official model release offline

**2026-12-22 · Codex under owner delegation · Accepted for isolated P03 only.** [ADR-0002](0002-official-provider.md) assigns publication authority. [ADR-0007](0007-isolated-development.md) limits this decision to disposable inputs. The [P00-05 handoff](../roadmap/p00-reconciliation.md) leaves shared policy decisions with R5-00.

## Context

A generic directory rejects the reserved provider name. Reading the storefront as a source would also feed Portal's own approvals back into the queue. Publishing each projection separately leaves a window in which a reader can buy an older offer.

## Decision

Extend the [private toolchain](0008-isolated-toolchain.md), [writer](0009-private-recovery.md) and [staff sessions](0012-isolated-accounts.md) to the [P03 exercise](../roadmap/p03-model-publication.md). Use a separate, bounded, versioned first-party fixture. Compare exact bytes with a private trusted input selected outside the message. A self-declared provider, account, checksum or route grants no authority. No live transport, automatic installation, signing service, production key or public API is selected.

Use a single serialized writer for immutable input, review decisions and complete release snapshots. Preserve the last valid selection on failure. Verify staff authority on the current resource at every mutation. Review and publication are distinct grants. Bind approvals to the proposed source and policy. Refresh the evidence before switching. Verified withdrawals and stricter limits take effect independently and survive corrective releases. Admitted work retains its basis. Keep every price, route and grant synthetic.

Exercise readback with independent consumers. A stale screen can explain the last observation but cannot grant a dispatch. Disable new work on unverified freshness. Keep the published test pair separate from the private entry points. [The next decision](README.md#decisions-still-needed) must qualify actual transport, publisher authentication, production refresh limits and recovery with the owners.

## Consequences

A single writer simplifies races, restart and audit in the isolated pilot. Serial promotion limits throughput and full snapshots cost storage. Bound input and avoid copying private policy to public readers. Reconsider partitioning and retention with measured production load. Do not split approval into independent reader writes to reduce contention.

Roll back a reader by withholding incompatible work. Keep prior evidence, revalidate the intended configuration and issue a higher revision with all current restrictions. Stop the fixture on disagreement. Real integration, route qualification and any public change still require their own approvals.
