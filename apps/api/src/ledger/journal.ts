import { ref } from "@portal/contracts";
import { z } from "zod";
import { transition } from "./attempts.ts";
import { allocation, intervene } from "./controls.ts";
import { funds } from "./funds.ts";
import {
  type Book,
  command,
  current,
  empty,
  type Input,
  once,
  open,
  plans,
  requireThat,
  time,
} from "./model.ts";
import { anniversary, valid } from "./windows.ts";

export const event = z.strictObject({
  version: z.literal("ledger-1"),
  id: ref,
  at: time,
  actor: z.string().min(1).max(128),
  input: command,
});
type Event = z.infer<typeof event>;
function entitlement(b: Book, c: Input<"term" | "renew" | "pause" | "restore">, at: number) {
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
  if (c.type === "renew") {
    const t = current(b);
    requireThat(
      t.plan !== "Free" && t.id === c.term && at === anniversary(t.anchor, t.months) + t.paused,
      "renewal",
    );
    t.months += c.months;
    return;
  }
  if (b.term) {
    const old = b.term;
    requireThat(
      c.anchor === at &&
        (!valid(old, at)
          ? at > anniversary(old.anchor, old.months) + old.paused || old.plan !== c.plan
          : plans.options.indexOf(c.plan) > plans.options.indexOf(old.plan)),
      "term",
    );
  }
  if (!b.term && !b.policy.at) b.policy.at = c.anchor;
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
  if (d.control === "extra" && !d.enabled) b.revokedExtra = p.revision;
  if (d.control === "fallback" && !d.enabled) b.revokedFallback = p.revision;
  p.at = at;
  p.revision++;
}
function economicKey(c: Event["input"]) {
  switch (c.type) {
    case "purchase":
    case "grant":
      return `${c.type}/${c.origin}`;
    case "file":
      return `file/${c.claim}`;
    case "refund":
      return `refund/${c.reference}`;
    case "correct":
      return `correct/${c.attempt}/${c.lot}`;
    case "settle":
      return `settle/${c.attempt}`;
    default:
      return null;
  }
}
export function apply(b: Book, { input: c, at, id }: Event) {
  requireThat(at >= b.at, "clock");
  b.at = at;
  b.seq++;
  const key = economicKey(c);
  if (key) {
    const prior = b.effects.get(key),
      intent = JSON.stringify(c);
    if (prior) {
      requireThat(prior.intent === intent);
      return { duplicateOf: prior.id };
    }
    b.effects.set(key, { intent, id });
  }
  switch (c.type) {
    case "isolate":
    case "release":
      return intervene(b, c, at);
    case "term":
    case "renew":
    case "pause":
    case "restore":
      entitlement(b, c, at);
      return current(b);
    case "choice": {
      const accepted =
        b.term?.id === c.term &&
        c.expected === b.policy.revision &&
        c.revision === c.observed &&
        (c.change.control !== "fallback" || b.term?.plan === "Free");
      b.decisions.set(id, accepted);
      const before = { ...b.policy };
      if (accepted) edit(b, { type: "policy", change: c.change, expected: c.expected }, at);
      return { accepted, before, after: b.policy };
    }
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
      if (c.type === "reserve" || c.type === "dispatch") requireThat(!b.incident, "review");
      const a = transition(b, c, at);
      if (a.actual) allocation(b, a);
      b.holdsRevision = b.seq;
      return {
        status: a.status,
        term: a.term,
        plan: a.plan,
        rate: a.rate.revision,
        maximum: a.maximum,
        sentPolicy: a.sentPolicy,
        parts: a.parts,
        actual: a.actual,
        receipt: a.settlement?.receipt,
        outcome: a.settlement?.outcome,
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
    if ("device" in e.input) requireThat(e.actor === e.input.device, "actor");
    const result = apply(book, e);
    requireThat(JSON.stringify(result) === row.result, "history");
    prior.set(e.id, e);
  }
  return { book, prior };
}
export function projection(b: Book) {
  return JSON.stringify([
    b.holdsRevision,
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
  ]);
}
