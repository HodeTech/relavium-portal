import { ref } from "@portal/contracts";
import { z } from "zod";
import { transition } from "./attempts.ts";
import { funds } from "./funds.ts";
import {
  type Book,
  command,
  current,
  empty,
  type Input,
  once,
  open,
  requireThat,
  time,
} from "./model.ts";
import { valid } from "./windows.ts";

export const event = z.strictObject({
  version: z.literal("ledger-1"),
  id: ref,
  at: time,
  actor: z.string().min(1).max(128),
  input: command,
});
type Event = z.infer<typeof event>;
function entitlement(b: Book, c: Input<"term" | "pause" | "restore">, at: number) {
  if (c.type === "restore") {
    requireThat(b.paused?.term.id === c.term);
    b.term = b.paused.term;
    b.term.paused += at - b.paused.since;
    b.paused = undefined;
    return;
  }
  requireThat(!b.paused);
  if (c.type === "pause") {
    const t = current(b);
    requireThat(t.id === c.term && t.plan !== "Free" && valid(t, at));
    once(b.terms, c.free);
    b.paused = { term: t, since: at };
    b.term = { id: c.free, plan: "Free", anchor: at, months: 1, paused: 0 };
    return;
  }
  requireThat(!b.term || !valid(b.term, at) || c.anchor === at);
  once(b.terms, c.term);
  b.term = { id: c.term, plan: c.plan, anchor: c.anchor, months: c.months, paused: 0 };
  requireThat(valid(b.term, at), "term");
}
function edit(b: Book, c: Input<"policy">, at: number) {
  const p = b.policy,
    d = c.change;
  requireThat(c.expected === p.revision, "stale");
  if (d.control === "extra") p.extra = d.enabled;
  if (d.control === "daily") p.daily = d.capUSD;
  if (d.control === "fallback") {
    requireThat(current(b).plan === "Free" && (!d.enabled || d.monthlyUSD), "fallback");
    p.fallback = d.enabled;
    p.monthly = d.monthlyUSD;
  }
  p.at = at;
  p.revision++;
}
export function apply(b: Book, { input: c, at }: Event) {
  requireThat(at >= b.at, "clock");
  b.at = at;
  b.seq++;
  switch (c.type) {
    case "term":
    case "pause":
    case "restore":
      entitlement(b, c, at);
      return current(b);
    case "policy":
      edit(b, c, at);
      return b.policy;
    case "purchase":
    case "grant":
    case "file":
    case "refund":
    case "correct":
      funds(b, c, at);
      return b.lots.get(c.lot);
    default: {
      const a = transition(b, c, at);
      return {
        status: a.status,
        term: a.term,
        plan: a.plan,
        rate: a.rate.revision,
        maximum: a.maximum,
        parts: a.parts,
        actual: a.actual,
      };
    }
  }
}
export type Entry = { sequence: number; body: string; result: string };
export function replay(rows: Entry[]) {
  const book = empty(),
    prior = new Map<string, Event>();
  for (const row of rows) {
    const e = event.parse(JSON.parse(row.body));
    requireThat(
      !prior.has(e.id) && row.sequence === book.seq + 1 && row.body === JSON.stringify(e),
      "history",
    );
    const result = apply(book, e);
    requireThat(JSON.stringify(result) === row.result, "history");
    prior.set(e.id, e);
  }
  return { book, prior };
}
export function projection(b: Book) {
  return JSON.stringify(
    Array.from(b.attempts.values())
      .filter(open)
      .map((a) => [
        a.request.operation,
        a.request.attempt,
        a.term,
        a.request.policy,
        a.status,
        a.maximum,
        a.parts,
        a.candidate ?? null,
      ]),
  );
}
