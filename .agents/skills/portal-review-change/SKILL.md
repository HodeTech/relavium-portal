---
name: portal-review-change
description: Review a Portal change against product decisions, contracts and acceptance evidence, reporting concrete regressions and missing coverage.
---

# Portal review change

Read the requested diff or documents, affected [product mapping](../../../docs/roadmap/decisions.md) and [review standard](../../../docs/standards/review-and-delivery.md). Inspect changed assumptions at the immediate caller and downstream reader.

Identify a specific condition under which a promised behavior fails. Distinguish reproducible errors, missing acceptance evidence, unresolved product choices and optional improvements. Check the stated prerequisites against the behavior a task must demonstrate. A graph can be acyclic while acceptance requires a later surface.

Report findings first with location, priority, effect, correction and verification. Name any coverage gap even when no defect is found. For review-only requests leave the working tree unchanged.
