# Relavium service health in UptimeFinch

**For Portal, Gateway and UptimeFinch engineers and incident responders · 2026-12-21**

A visitor should be able to tell whether Relavium is reachable, which Managed capabilities are affected and when to expect another update, even during a Portal outage. [ADR-0006](../decisions/0006-uptimefinch.md) settles the product choice. The following **proposed pilot profile** translates the supplied status study into Relavium requirements for joint validation.

## Ownership and versions

The [UptimeFinch handoff](../../../UptimeFinch/docs/integrations/relavium.md) was reviewed again as a **v0.2 proposal** on 2026-12-20. UptimeFinch owns the [v1.0 interface draft](../../../UptimeFinch/docs/reference/contracts.md) and evaluation rules. This page owns the Portal interpretation of the signals. Reconcile the latest draft, payload examples, measurement parameters and map revision before integration. Pin both revisions in the release record. Use [UptimeFinch's M1 measurement draft](../../../UptimeFinch/docs/reference/measurement.md) as the starting point for shared fixtures. A draft or local simulator result cannot establish service readiness.

| Responsibility | Source of truth | Consumer and limits |
| --- | --- | --- |
| Internal observations | Portal and Gateway compute outcomes, timings and private operating metrics. | Internal dashboards and responders. Keep raw telemetry inside its approved environment. |
| Public component map | Relavium approves display names and associates private routes with opaque versioned identifiers. | UptimeFinch receives only reviewed associations. Remap or withdraw alongside offer changes. Stale mapping must never revive a withdrawn offer. |
| Reachability and service health | UptimeFinch checks approved public targets from independent locations and evaluates incoming aggregates. | Show scope, observation time, coverage and impact. An upstream bulletin is corroboration, never sufficient evidence of Relavium-wide failure. |
| Incident communication | Relavium responders investigate. The independently authenticated communications owner approves narrative, corrections, maintenance and subscriber notices. | UptimeFinch publishes verified updates under its [editorial](../../../UptimeFinch/docs/reference/states.md) and [delivery](../../../UptimeFinch/docs/reference/delivery.md) proposals. A staff or support session conveys no publishing rights. |
| Customer actions | Portal and local hosts retain their normal authority. | Public status cannot authorize a purchase, resend, fallback, route change, refund or account access. Use authenticated operation lookup for an uncertain request. |

UptimeFinch owns subscriber delivery through its own [HodeConnect](hodeconnect.md#coverage-and-producer-requests) scope. Portal sends no subscriber list and cannot send on its behalf. Rehearse an unavailable HodeConnect service while status publishing and independent non-email escalation remain usable.

### Independent checks

The study considered checks every 30–60 seconds. Start joint tests with two vetted locations observing each approved critical target every minute, as proposed in M1. Verify actual infrastructure diversity. Test a missing observer separately from a failing target. Check the status page itself from another independent service. Reprice any additional checks before activation. The [secondary probe example](../pilot-launch-review.md#uptimefinch) illustrates cost only.

Gateway readiness should reflect fresh local admission capability on the actual ingress. Verify DNS, certificate, deadline and a bounded response marker. Exclude individual account state and upstream availability. An expired local snapshot must not report ready. Compare the proxy against a simulated admission failure, a blocked stream and a healthy route in P10-02.

## Pilot experience

Provide a direct, optional link to `status.relavium.ai` on sign-in, Portal and support surfaces. Visitors need no Relavium session. Show impact and last observation first, then component details, scheduled maintenance, incident history and subscription controls. Provide a confirmed independent fallback address to users before relying on it. Test [public read](../../../UptimeFinch/docs/reference/contracts.md#public-read) without a session and verify expired, unavailable and unknown-host responses. Never invent a deployed URL.

| Public group | What the visitor can learn | Limits of the evidence |
| --- | --- | --- |
| Platform | Website, Portal, sign-in entry, account API and model catalog | Verify the intended response marker. Distinguish an available login screen from successful account access, and catalog reachability from a fresh approved inventory. |
| Billing | Confirmed checkout or renewal disruption and last update | Keep payment lag, recovery details and affected accounts private. Start with a reviewed manual report until aggregate evidence is approved. No live purchase probe. |
| Managed inference | Gateway readiness, streaming and qualified media jobs | Readiness does not prove first output, completed delivery or a finished media job. Hide unsupported modalities. |
| Model availability | Impact on active public families, with detail for frequent or critical choices | Derive labels from the reviewed offer map. OpenAI, Claude, Gemini, DeepSeek, Kimi or Qwen are examples, never a release list. Group less-used offers only if the grouping preserves visible impact. |

Target a branded, accessible EN/TR page, status history for up to 90 days as observations accumulate, planned maintenance, scoped opt-in email, unsubscribe and a read-only public status interface. Confirm feed availability separately. Use text as well as color. Distinguish operational, degraded, partial and major outage, maintenance and **unknown / insufficient data**. Show when the last usable observation was made. A blank history has no implied uptime. The old hosted plan's 20-component ceiling has no standing here.

**Later evaluation.** Consider public performance charts, Slack and webhook subscriptions during Team planning, then regional or organization-specific views and negotiated reporting for Enterprise. Keep these separate from individual pilot readiness. Review routing, alerting and any future recommendations independently. UptimeFinch has no authority to select a model. Add Desktop, VS Code or cloud surfaces only after separate qualification.

## Observation and disclosure

| Evidence | Portal interpretation | Value that may leave Portal |
| --- | --- | --- |
| External reachability | A local, bounded readiness result can be checked without login, inference, payment or calls to UptimeFinch. A slow dependency must not hang the check. | Minimal health outcome only. Check region independence and confirm consecutive observations before widening the reported scope. |
| Request outcomes | Count one terminal outcome per physical route attempt. Keep logical user operations and any replacements separate. A reconnect, status lookup or repeated acknowledgement creates no new attempt. Count an observed interruption with unknown cause once as an uncertain health failure. Keep financial reconciliation open independently. Incomplete monitoring evidence is a coverage gap. | Eligible totals by approved environment, opaque route, operation class and interval. Report confirmed completion, interrupted streams, upstream failures, throttling and timeouts using mutually exclusive terminal categories agreed with the reader. |
| Performance | Compute queue delay from enqueue to admission, time to first useful output from dispatch, stream duration and output tokens per second during generation. Keep populations, units and sample counts distinct. Pre-dispatch queue expiry belongs to a separate journey series. Flag sustained slowness for staff review. Latency alone cannot establish downtime. | Only agreed aggregates with documented units and denominators. Follow M1 for eligible samples. Never merge per-instance percentiles into a fleet percentile. Retain raw thresholds and distributions internally unless separately cleared. |
| Exclusions | Exclude account limits, balance refusal, invalid input and proven voluntary cancellation. Distinguish a local disconnect from an unexplained interruption. Provider capacity refusal can affect the route. Unknown attribution requires investigation. | No account reasons or identities in public results. Never treat an unexplained stream interruption as a successful completion. |

[Operational measures](operations.md) govern gateway and route downtime. Count overlap once for each affected route. Report coverage and elapsed downtime separately from request success. Preserve the source observation when correcting a public report. Review minimum sample size, failure and recovery thresholds, quorum, maintenance treatment, tolerated lateness and freshness limits at P10-02. Only an approved method may support a published percentage.

**Audience boundary.** Public status and `/v1/status` share reviewed current impact, component labels and notices. The [pinned public read contract](https://github.com/HodeTech/UptimeFinch/blob/9a32958cb1b280b9f017357f04ae3ba805757305/docs/reference/contracts.md#public-read) reserves full history for HTML. A signed-in customer can consult their own authorized history separately. Keep raw volumes, per-request timings, key pool capacity, private supplier names and mappings, pricing, cost, margins, host details and customer counts in restricted operations views. Subscriber addresses stay within UptimeFinch's consent and delivery process. Never attach account, organization, request or device identifiers to status links.

## Asynchronous delivery proposal

1. At P01-03 prepare synthetic examples for the [observation submission draft](../../../UptimeFinch/docs/reference/contracts.md#private-observation-submission). Use UTC minute buckets, a mapping revision, approved scope and operation class. Preserve stable bucket identity across retries. Distinguish a submitted zero from a missing interval. Agree on corrections, units, permitted labels and maximum lag before a real exchange.
2. Use an environment-scoped producer identity and an allowlisted, bounded, asynchronous exporter. A request handler never publishes or waits for delivery. Exclude prompts, output, media, tool data, credentials, traces, raw errors and payment details. Test this at the export boundary. Keep production and staging audiences separate.
3. Compare the proposed reader and the last compatible reader using the same examples. Install reader support before enabling a new writer. An unsupported version, wrong environment, revoked key, unknown mapping or conflicting duplicate must leave the last valid observation intact. Quarantine the reason privately. Do not silently reinterpret the event. During a first integration use the local receiver as a test double and record the absence of a prior production version.
4. A repeated identical delivery counts once. A storage acknowledgement does not prove display or notification. Accept delayed data only within the agreed correction policy, preserving the original interval. Out-of-order data must not replace a newer current state. A gap reduces coverage. Mark an expired series unknown even when its last sample was healthy. Retain independent probe results.
5. Bound buffering and retry time. On saturation or expiry, record loss locally and preserve Portal's own evidence. Disable export or restore the last compatible producer and reader pair during rollback. Reconcile permitted intervals before resuming. Retire old readers after the replay and rollback windows close. Never replay customer work to fill a telemetry gap.

### Isolated comparison with the Relavium reader

Use [the local comparison](../runbooks/development-environment.md#preview-and-status-checks) to exchange JSON with the [Relavium onboarding fixture](../../../UptimeFinch/fixtures/onboarding/relavium.json). Preserve the original [pilot-1 examples](pilot-1.json). Both profiles use traffic schema 1.0. The map, producer, release and series also have to match.

| Scope | Producer and revision | Series and interpretation |
| --- | --- | --- |
| Generic Portal example | `aggregate`, `map-seven`, `build-nine` | `route-a-stream`. Valid draft syntax, outside the Relavium fixture grant. |
| Relavium local review | `portal-review-export`, `review-map-one`, `review-portal-one` | `family-a-stream` and `family-b-stream`. Distinct event IDs per series and minute. Synthetic gateway observations use two local runners. Leave the independent streaming journey and image job series unknown. |

Only the [fixture generator](../../tests/status-profile.ts) applies the second set of labels, with no private timing samples. The worker still accepts just the generic profile. Never relabel queued traffic, translate unknown input or submit to a preview host. Roll back by dropping the review fixture and returning to the generic local receiver. A real writer requires a separately approved map, per-environment identity and reader-first rollout.

**Offline boundary check · 2026-12-20.** The [current draft](https://github.com/HodeTech/UptimeFinch/blob/9a32958cb1b280b9f017357f04ae3ba805757305/docs/reference/contracts.md#private-observation-submission) and [reader at `9a32958`](https://github.com/HodeTech/UptimeFinch/blob/9a32958cb1b280b9f017357f04ae3ba805757305/src/services/intake.ts) agree. An unseen event at exactly 24 hours from minute start received 202. At one millisecond later a replay received 200 and a new event received 422. The three historical [pinned readers](../../tools/status-baseline.mjs), including [the rename at `4140f82`](https://github.com/HodeTech/UptimeFinch/blob/4140f82e7a92da835a053359750eda8b508b1cac/src/services/intake.ts), returned 202 for the new late event. It changed neither the public display nor revised history. All four retained exact duplicates through seven days from receipt and denied replay after revocation. Keep the Portal 24-hour ceiling and [short retry window](operations.md#isolated-observation-profile). Preserve the bounded `expired` reason in the local sink result so a late event cannot interrupt a compatible series. Retain quarantine for a missing or unrecognized 422 reason. Repeat this separate offline check for any candidate pair before exchange.

### Example for joint review

In the [traffic example](../../../UptimeFinch/docs/reference/contracts.md#private-observation-submission), 19 completions and one loss of uncertain origin count as 20 eligible attempts. Two plan limits and one balance refusal are excluded. The request success rate is 19 / 20 = 95%. A healthy readiness check can coexist with degradation in that route. Its payment outcome still requires separate evidence. Do not merge these counts with a second copy of the same bucket or use the status report to infer spend.

Use the [phase handoffs](../roadmap/handoffs.md#uptimefinch-in-parallel), [acceptance cases](../roadmap/verification.md#uptimefinch-acceptance) and [continuity procedure](../runbooks/incident-response.md#public-status-during-an-incident) together.
