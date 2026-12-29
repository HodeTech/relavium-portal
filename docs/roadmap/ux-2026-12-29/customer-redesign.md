# Customer dashboard and task pages

**29 December 2026 · Codex · Private individual pilot · Starting revision d4e8b05**

Follow-up to the [first delivery](delivery.md) for [P08-01, P08-02, P08-04 and P08-05](../p08-operations.md). The [entry decision](../entry-review.md#isolated-development) and [previous evidence](delivery.md) cover isolated inputs. Keep existing ownership, [presentation rules](../../standards/frontend-and-localization.md), [consent](../../reference/commerce.md) and command contracts. No new dependency, policy, integration, staff grant or schema is required.

## Design and verification plan

- Add Dashboard to the private customer shell. Keep first-run guidance until a successful Managed request and honor explicit device, spending and billing destinations. New visits then show plan and billing verification, actual windows, three distinct balances, device activity and a report shortcut. Never infer a running clock from success or a balance from a report.
- Keep limits independent of the period. Separate history from spending without losing the report, draft or direct links. Check stale views, empty periods, keyboard focus, retries and Back. Keep tokens in details.
- Help readers narrow the model list by capability and scope, compare applicable plan limits and reach billing tasks. Preserve quote changes, payment and refund confirmations, pending actions and recovery. A filter cannot change authority or initiate a purchase.
- Group device pairing and revocation, account preferences, support and privacy by user intent. Verify device identifiers, unsent messages, destructive actions, mobile menus, both languages and themes. The first durable effects remain existing explicit commands, including account preferences.
- Build and exercise isolated browser journeys, inspect desktop and small screens, review the diff and record any remaining gaps. The offline design example and authenticated rehearsal are separate evidence.
