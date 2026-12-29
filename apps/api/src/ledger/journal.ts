import { ref } from "@portal/contracts";
import { z } from "zod";
import { transition } from "./attempts.ts";
import { allocation, intervene, observe } from "./controls.ts";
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
import { anniversary, clock, valid } from "./windows.ts";

export const event = z.strictObject({
  version: z.literal("ledger-1"),
  rules: z.literal("individual-1").optional(),
  guards: z.literal(2).optional(),
  id: ref,
  at: time,
  actor: z.string().min(1).max(128),
  input: command,
});
type Event = z.infer<typeof event>;
// A return to Free has a new authority boundary but the same usage history.
// Old receipts used independent Free terms. Preserve their original results.
function openFree(b: Book, id: string, anchor: number, months: number) {
  if (!b.individual) b.freeTerms.clear();
  const prior = b.individual ? b.free : undefined;
  b.freeTerms.add(id);
  const start = b.individual ? (prior?.anchor ?? b.fixtureAnchor ?? anchor) : anchor;
  if (!b.individual || start % 1000 || (prior && b.legacyClocks.has(prior.id)))
    b.legacyClocks.add(id);
  b.free = { id, plan: "Free", anchor: start, months, paused: 0 };
  if (prior?.short !== undefined) b.free.short = prior.short;
  b.term = b.free;
}
function entitlement(b: Book, c: Input<"term" | "renew" | "pause" | "restore">, at: number) {
  if (c.type === "restore") {
    requireThat(b.paused?.term.id === c.term);
    if (c.retire) {
      b.paused = undefined;
      b.lastPaid = undefined;
      return;
    }
    b.term = b.paused.term;
    b.term.paused += clock(b, at, b.term) - b.paused.since;
    b.paused = undefined;
    return;
  }
  requireThat(!b.paused);
  if (c.type === "pause") {
    const t = current(b);
    requireThat(t.id === c.term && t.plan !== "Free" && valid(t, at));
    once(b.terms, c.free);
    b.paused = { term: t, since: clock(b, at, t) };
    openFree(b, c.free, at, 1);
    return;
  }
  if (c.type === "renew") {
    const t = current(b);
    const end = anniversary(t.anchor, t.months) + t.paused;
    const guarded = b.guards ? t : undefined;
    requireThat(
      t.plan !== "Free" &&
        t.id === c.term &&
        at >= end &&
        clock(b, at, guarded) === clock(b, end, guarded),
      "renewal",
    );
    t.months += c.months;
    b.cadence = c.months;
    return;
  }
  if (c.upgradeOf) {
    const prior = b.lastPaid;
    requireThat(
      b.individual &&
        prior?.id === c.upgradeOf &&
        valid(prior, c.anchor) &&
        c.anchor <= at &&
        !c.renewalOf &&
        c.calendar === "utc-clamp-fixture" &&
        (b.cadence === 1 || c.months === 12) &&
        (plans.options.indexOf(c.plan) > plans.options.indexOf(prior.plan) ||
          (prior.plan === c.plan && b.cadence === 1 && c.months === 12)),
      "upgrade",
    );
    installTerm(b, c, clock(b, c.anchor));
    return;
  }
  if (c.renewalOf) return renewPayment(b, c, at);
  startTerm(b, c, at);
}
// The ledger append can follow Free activity. Activation uses the verified capture second.
function renewPayment(b: Book, c: Input<"term">, at: number) {
  const previous = b.lastPaid;
  requireThat(
    b.individual &&
      previous &&
      previous.id === c.renewalOf &&
      current(b).plan === "Free" &&
      c.plan !== "Free" &&
      c.calendar === "utc-clamp-fixture" &&
      c.anchor <= at,
    "renewal",
  );
  const end = anniversary(previous.anchor, previous.months) + previous.paused;
  const paid = clock(b, c.anchor);
  requireThat(paid >= end && paid < end + 3 * 86400000, "renewal");
  if (previous.plan === c.plan && paid === end) {
    once(b.terms, c.term);
    // Preserve monthly anniversary, weekly and active short clocks on a continuous renewal.
    if (c.release) previous.release = c.release;
    else delete previous.release;
    previous.months += c.months;
    b.cadence = c.months;
    b.term = previous;
  } else installTerm(b, c, paid);
}
function canChangeTerm(b: Book, c: Input<"term">, at: number, active: boolean, end: number) {
  const old = current(b);
  if (c.anchor !== at) return false;
  if (!active) return clock(b, at, b.guards ? old : undefined) > end || old.plan !== c.plan;
  if (plans.options.indexOf(c.plan) > plans.options.indexOf(old.plan)) return true;
  return (
    b.individual && old.plan !== "Free" && old.plan === c.plan && b.cadence === 1 && c.months === 12
  );
}
function validateActivation(b: Book, c: Input<"term">) {
  if (c.calendar === "utc-activation-1")
    requireThat(
      b.individual && !b.term && c.plan === "Free" && c.months === 1 && c.anchor % 1000 === 0,
      "activation",
    );
}
function installTerm(b: Book, c: Input<"term">, anchor: number) {
  once(b.terms, c.term);
  b.cadence = c.months;
  if (c.plan === "Free") openFree(b, c.term, anchor, c.months);
  else {
    if (!b.individual || anchor % 1000) b.legacyClocks.add(c.term);
    b.term = {
      id: c.term,
      plan: c.plan,
      anchor,
      months: c.months,
      paused: 0,
      ...(c.release ? { release: c.release } : {}),
    };
    b.lastPaid = b.term;
  }
}
function startTerm(b: Book, c: Input<"term">, at: number) {
  validateActivation(b, c);
  let anchor = clock(b, c.anchor);
  if (b.term) {
    const old = b.term;
    const active = valid(old, at);
    const end = anniversary(old.anchor, old.months) + old.paused;
    // Do not backdate a new term into a fractional legacy period.
    if (b.guards && !active && anchor < end) anchor = at;
    if (b.individual && active && old.plan !== "Free" && b.cadence === 12)
      requireThat(c.months === 12, "cadence");
    requireThat(canChangeTerm(b, c, at, active, end), "term");
  } else {
    if (!b.policy.at) b.policy.at = anchor;
    // A paid-first synthetic history supplies its activation with the fixture.
    if (c.calendar === "utc-clamp-fixture") b.fixtureAnchor = anchor;
  }
  installTerm(b, c, anchor);
  requireThat(valid(current(b), at), "term");
}
function edit(b: Book, c: Input<"policy">, at: number) {
  const p = b.policy,
    d = c.change;
  requireThat(c.expected === p.revision, "stale");
  if (d.control === "extra") p.extra = d.enabled;
  if (d.control === "daily") p.daily = d.capUSD;
  if (d.control === "fallback") {
    requireThat(
      (current(b).plan === "Free" && (!d.enabled || d.monthlyUSD)) ||
        (b.guards && !d.enabled && !d.monthlyUSD && (p.fallback || p.monthly)),
      "fallback",
    );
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
    case "sent":
      return c.mediaReceipt ? `media/${c.attempt}` : null;
    default:
      return null;
  }
}
function acceptChoice(b: Book, c: Input<"choice">) {
  return (
    b.term?.id === c.term &&
    c.expected === b.policy.revision &&
    c.revision === c.observed &&
    (c.change.control !== "fallback" ||
      b.term?.plan === "Free" ||
      (b.guards &&
        !c.change.enabled &&
        !c.change.monthlyUSD &&
        (b.policy.fallback || !!b.policy.monthly)))
  );
}
function priorEffect(b: Book, c: Event["input"], id: string) {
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
}
function handedOff(b: Book, c: Extract<Event["input"], { type: "sent" }>) {
  const a = b.attempts.get(c.attempt);
  requireThat(
    a?.request.operation === c.operation &&
      a.request.gateway?.request.format === "image" &&
      a.settlement?.outcome === "success" &&
      !a.settlement.delivery &&
      a.settlement.receipt === c.mediaReceipt,
    "delivery",
  );
  // Do not touch the original settlement, allocation or holds revision.
  a.mediaDelivered = true;
  return { mediaDelivered: true };
}
function advance(
  b: Book,
  c: Event["input"],
  at: number,
  rules: Event["rules"],
  guards: Event["guards"],
) {
  requireThat((!b.individual || rules) && (!b.guards || guards) && (!guards || rules), "rules");
  b.guards = guards === 2;
  if (c.type === "adopt") requireThat(rules && !b.individual && b.term, "rules");
  b.individual = rules === "individual-1";
  requireThat(at >= b.at, "clock");
  b.at = at;
  b.seq++;
}
export function apply(b: Book, { input: c, at, id, rules, guards }: Event) {
  advance(b, c, at, rules, guards);
  const duplicate = priorEffect(b, c, id);
  if (duplicate) return duplicate;
  if (c.type === "sent" && c.mediaReceipt) return handedOff(b, c);
  switch (c.type) {
    case "adopt":
      return { rules };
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
      const accepted = acceptChoice(b, c);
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
      const observation =
        b.individual && c.type === "dispatch"
          ? observe(b, b.attempts.get(c.attempt)?.request.series, at)
          : undefined;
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
        observation,
      };
    }
  }
}
export type Entry = { sequence: number; body: string; result: string };
export function checkScope(input: Event["input"], scope: string | undefined) {
  if (input.type === "reserve" && input.gateway)
    requireThat(input.gateway.request.scope === scope, "scope");
}
export function replay(rows: Entry[], scope?: string) {
  const book = empty(),
    prior = new Map<string, Event>();
  for (const row of rows) {
    const e = event.parse(JSON.parse(row.body));
    requireThat(
      !prior.has(e.id) && row.sequence === book.seq + 1 && row.body === JSON.stringify(e),
      "history",
    );
    if ("device" in e.input) requireThat(e.actor === e.input.device, "actor");
    checkScope(e.input, scope);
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
