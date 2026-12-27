import {
  type Activity,
  type ActivityRequest,
  activityPage,
  activityView,
} from "@portal/contracts/access";
import { type Attempt, type Book, exact, requireThat, transferOf } from "./model.ts";

type Line = Activity["rows"][number];
type Summary = Activity["totals"];

export function outcome(a: Attempt) {
  const delivery = transferOf(a);
  if (delivery === "timeout" || delivery === "interrupted") return delivery;
  return a.settlement?.outcome ?? "pending";
}

export function successful(book: Book) {
  for (const a of book.attempts.values()) if (outcome(a) === "success") return true;
  return false;
}

// Never serialize a journal object. Separate the confirmed customer debit
// from any later correction. A hold is neither a cost nor a completion.
export function debit(b: Book, a: Attempt) {
  const r = a.request;
  const amounts = { goodwill: 0, promotion: 0, purchased: 0, corrected: 0 };
  for (const part of a.actual?.parts ?? []) {
    const lot = b.lots.get(part.lot);
    requireThat(lot);
    const correction = b.corrections.get(`${r.attempt}/${part.lot}`)?.total ?? 0;
    amounts[lot.source] += exact(part.amount - correction);
    amounts.corrected += correction;
  }
  return amounts;
}
function customerLine(b: Book, a: Attempt, at: number): Line {
  const r = a.request;
  return {
    operation: r.operation,
    index: r.replaces ? 2 : 1,
    at,
    plan: a.plan,
    model: r.route.model,
    funding: a.parts.length ? "balance" : "included",
    kind: r.gateway?.request.format === "image" ? "image" : "text",
    outcome: outcome(a),
    ...debit(b, a),
  };
}

function summarize(rows: Line[]): Summary {
  const operations = new Set<string>();
  const total = {
    requests: 0,
    attempts: rows.length,
    pending: 0,
    included: 0,
    goodwill: 0,
    promotion: 0,
    purchased: 0,
    corrected: 0,
  };
  for (const r of rows) {
    operations.add(r.operation);
    if (r.outcome === "pending") total.pending++;
    else if (r.funding === "included") total.included++;
    total.goodwill = exact(total.goodwill + r.goodwill);
    total.promotion = exact(total.promotion + r.promotion);
    total.purchased = exact(total.purchased + r.purchased);
    total.corrected = exact(total.corrected + r.corrected);
  }
  total.requests = operations.size;
  return total;
}
function byModel(lines: Line[]) {
  const groups = new Map<string | null, Line[]>();
  for (const row of lines) {
    const key = groups.has(row.model) || groups.size < 12 ? row.model : null;
    const group = groups.get(key) ?? [];
    group.push(row);
    groups.set(key, group);
  }
  return Array.from(groups, ([model, rows]) => ({ model, ...summarize(rows) }));
}

export function activity(b: Book, query: ActivityRequest): Activity {
  const { scope, revision, sequence, edges, offset, detail } = query;
  const start = edges.at(0),
    end = edges.at(-1);
  requireThat(sequence === b.seq && start !== undefined && end !== undefined, "stale");
  const lines: Line[] = [];
  const attempts: NonNullable<Activity["detail"]>["attempts"] = [];
  for (const a of b.attempts.values()) {
    const at = a.candidate;
    if (at === undefined || at < start || at >= end || a.status === "void") continue;
    const line = customerLine(b, a, at);
    lines.push(line);
    if (detail === line.operation) {
      const units = a.settlement?.actual;
      attempts.push({
        ...line,
        ...(units
          ? {
              tokens: {
                input: exact(units.input + units.cacheRead + units.cacheWrite),
                output: units.output,
              },
            }
          : {}),
      });
    }
  }
  lines.sort((a, b) => b.at - a.at);
  const rows = lines.slice(offset, offset + activityPage);
  requireThat(!detail || rows.some((r) => r.operation === detail), "stale");
  // Rows are newest first. Walk the same order once across the local midnight boundaries.
  let cursor = 0;
  const days = edges.slice(0, -1).map((at) => ({ at, ...summarize([]) }));
  for (let i = days.length - 1; i >= 0; i--) {
    const at = edges[i];
    requireThat(at !== undefined);
    const first = cursor;
    while (cursor < lines.length && (lines[cursor]?.at ?? -1) >= at) cursor++;
    days[i] = { at, ...summarize(lines.slice(first, cursor)) };
  }
  return activityView.parse({
    scope,
    revision,
    sequence,
    edges,
    offset,
    unit: "tenthMicroUSD",
    totals: summarize(lines),
    days,
    models: byModel(lines),
    rows,
    ...(detail ? { detail: { operation: detail, attempts } } : {}),
  });
}
