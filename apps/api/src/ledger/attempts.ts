import { basis, quote, type Tariff, usage } from "../publication/rates.ts";
import { consume, select } from "./funds.ts";
import {
  type Attempt,
  type Book,
  current,
  exact,
  type Input,
  once,
  requireThat,
  units,
} from "./model.ts";
import { ceilings, clock, included, shortStart } from "./windows.ts";

function peak(rate: Tariff, r: Input<"reserve">) {
  if (r.gateway && r.cache === "on") {
    // Each input unit is charged exactly once, whichever cache class is metered.
    const bound = (prices: Tariff["provider"]) =>
      quote(
        {
          ...rate,
          threshold: Number.MAX_SAFE_INTEGER,
          provider: {
            ...prices,
            input: Math.max(prices.input, prices.cacheRead, prices.cacheWrite),
          },
        },
        { ...r.maximum, cacheRead: 0, cacheWrite: 0 },
      ).provider;
    return exact(
      Math.max(
        bound(rate.provider),
        r.maximum.input > rate.threshold ? bound(rate.longContext) : 0,
      ),
    );
  }
  const q = quote(rate, r.maximum);
  // A cheaper long-context band must never underprotect a smaller actual input.
  const normal = quote({ ...rate, threshold: Number.MAX_SAFE_INTEGER }, r.maximum);
  const maximum = exact(Math.max(q.provider, normal.provider));
  requireThat(maximum > 0, "empty");
  return maximum;
}
// A streaming operation may finish at any smaller quantity, including one unit.
// Require a lossless conversion for every component before taking a hold.
function normalizeRate(rate: Tariff) {
  function convert(prices: Tariff["provider"]) {
    const result = { ...prices };
    for (const key of usage.keyof().options) result[key] = exact(prices[key] / 100);
    return result;
  }
  return {
    ...rate,
    provider: convert(rate.provider),
    reference: convert(rate.reference),
    longContext: convert(rate.longContext),
  };
}
function price(b: Book, r: Input<"reserve">, now: number) {
  const { rates, region, deployment, cacheAllowed } = r.route;
  const raw = basis(rates, region, now);
  requireThat(raw, "price");
  const scaled = r.route.rateUnit === "microCent";
  requireThat(!scaled || b.individual, "rules");
  const rate = scaled ? normalizeRate(raw) : raw;
  if (r.cache === "on") requireThat(cacheAllowed, "cache");
  if (r.maximum.cacheRead || r.maximum.cacheWrite)
    requireThat(cacheAllowed && r.cache === "on", "cache");
  const key = [deployment, region, rate.revision].join("/");
  const previous = b.rates.get(key);
  const definition = JSON.stringify(scaled ? [r.route.rateUnit, raw] : raw);
  requireThat(!previous || previous === definition, "revision");
  b.rates.set(key, definition);
  return rate;
}
function validateIntent(b: Book, c: Input<"reserve">) {
  if (!c.gateway) return;
  const { request: r, term, input, until } = c.gateway;
  const max = c.maximum;
  const manual = r.access === "extra" && c.route.model === r.offer;
  requireThat(
    (c.route.mode === "manual") === manual &&
      (c.route.mode === "fallback") === c.route.freeUnavailable &&
      (c.route.model !== r.offer || c.route.mode !== "fallback"),
    "mode",
  );
  requireThat(
    b.guards &&
      term === current(b).id &&
      r.plan === current(b).plan &&
      r.operation === c.operation &&
      c.operation !== c.attempt &&
      r.policy === c.policy &&
      r.series === c.series &&
      r.maxUSD === c.maxUSD &&
      r.release === c.route.release &&
      r.region === c.route.region &&
      c.expires === until &&
      until <= r.deadline &&
      (c.route.model === r.offer || r.alternatives.includes(c.route.model)),
    "intent",
  );
  const cached = r.cache === "5m";
  requireThat(
    (c.cache === "on") === cached &&
      max.input === input &&
      max.cacheRead === (cached ? input : 0) &&
      max.cacheWrite === max.cacheRead &&
      max.output === (r.format === "image" ? 0 : r.output) &&
      max.media === (r.format === "image" ? r.output : 0) &&
      max.tool === r.tool &&
      max.reasoning === r.reasoning,
    "units",
  );
}
function sameRoute(c: Input<"reserve">, prev: Attempt, guards: boolean) {
  const prior = prev.request;
  if (c.gateway || prior.gateway)
    return !!c.gateway && JSON.stringify(c.gateway) === JSON.stringify(prior.gateway);
  return (
    c.route.model === prior.route.model &&
    c.route.mode === prior.route.mode &&
    (!guards ||
      (c.route.release === prior.route.release &&
        c.route.freeUnavailable === prior.route.freeUnavailable)) &&
    c.route.deployment === prior.route.deployment &&
    c.route.region === prior.route.region
  );
}
function reserve(b: Book, c: Input<"reserve">, now: number) {
  validateIntent(b, c);
  const prev = b.operations.get(c.operation);
  requireThat(!b.attempts.has(c.attempt) && c.policy === b.policy.revision);
  if (prev) {
    requireThat(
      (prev.status === "void" ||
        (c.gateway && prev.status === "settled" && prev.settlement?.safeFailure)) &&
        prev.request.replaces === null &&
        c.replaces === prev.request.attempt &&
        prev.request.device === c.device,
      "replacement",
    );
    requireThat(
      JSON.stringify(c.maximum) === JSON.stringify(prev.request.maximum) &&
        c.maxUSD === prev.request.maxUSD &&
        c.cache === prev.request.cache &&
        c.series === prev.request.series &&
        sameRoute(c, prev, b.guards) &&
        prev.term === current(b).id,
      "intent",
    );
  } else requireThat(c.replaces === null);
  const deadline = prev?.deadline ?? c.expires;
  requireThat(c.expires <= deadline && now < c.expires && c.expires <= now + 300000, "expired");
  const rate = price(b, c, now),
    maximum = peak(rate, c);
  const parts = select(b, c, maximum, now);
  if (prev && c.gateway && parts.length) {
    requireThat(
      c.maxUSD && exact((prev.actual?.customer ?? 0) + maximum * 24) <= units(c.maxUSD),
      "budget",
    );
  }
  if (prev && !c.gateway)
    requireThat(
      JSON.stringify(parts.map((p) => p.lot)) === JSON.stringify(prev.parts.map((p) => p.lot)),
      "payer",
    );
  const t = current(b);
  const a: Attempt = {
    request: c,
    rate,
    term: t.id,
    plan: t.plan,
    maximum,
    parts,
    reserved: now,
    deadline,
    status: "reserved",
  };
  b.attempts.set(c.attempt, a);
  b.operations.set(c.operation, a);
  return a;
}
function submit(b: Book, a: Attempt, c: Input<"dispatch">, now: number) {
  const r = a.request,
    t = current(b);
  requireThat(a.status === "reserved" && r.device === c.device && a.term === t.id);
  requireThat(now < r.expires, "expired");
  requireThat(
    JSON.stringify(r.route) === JSON.stringify(c.route) &&
      price(b, r, now).revision === a.rate.revision,
    "route",
  );
  if (a.parts.some((p) => b.lots.get(p.lot)?.source === "purchased")) {
    requireThat(
      r.policy > b.revokedExtra && (r.route.mode !== "fallback" || r.policy > b.revokedFallback),
      "policy",
    );
  }
  if (r.gateway) requireThat(b.policy.revision === r.policy, "policy");
  a.sentPolicy = b.policy.revision;
  const parts = select(b, r, a.maximum, now, a);
  requireThat(JSON.stringify(parts) === JSON.stringify(a.parts), "payer");
  a.status = "unknown";
  a.candidate = now;
  a.service = clock(b, now, t) - t.paused;
}
function sent(b: Book, a: Attempt) {
  requireThat(a.status === "unknown" && a.service !== undefined);
  const free = b.freeTerms.has(a.term) ? b.free : undefined;
  const t = free ?? (b.paused?.term.id === a.term ? b.paused.term : current(b));
  if (
    included(a) &&
    (free || a.term === t.id) &&
    ceilings[a.plan][2] &&
    shortStart(t, a.service) === undefined
  )
    t.short = a.service;
  a.status = "sent";
}
function settle(b: Book, a: Attempt, c: Input<"settle">) {
  if (a.status === "unknown") sent(b, a);
  requireThat(a.status === "sent");
  if (c.delivery) requireThat(a.request.gateway && !c.safeFailure, "delivery");
  if (c.safeFailure) {
    requireThat(a.request.gateway && c.outcome === "failure", "proof");
    once(b.proofs, c.safeFailure);
  }
  if (a.request.gateway)
    requireThat(
      c.actual.input + c.actual.cacheRead + c.actual.cacheWrite <= a.request.gateway.input,
      "overrun",
    );
  once(b.receipts, c.receipt);
  requireThat(
    usage.keyof().options.every((k) => c.actual[k] <= a.request.maximum[k]),
    "overrun",
  );
  const { provider, reference } = quote(a.rate, c.actual);
  requireThat(provider <= a.maximum, "overrun");
  a.actual = {
    provider,
    reference,
    customer: included(a) ? 0 : exact(provider * 24),
    parts: consume(b, a, provider),
  };
  a.settlement = c;
  a.status = "settled";
}
export function transition(
  b: Book,
  c: Input<"reserve" | "cancel" | "dispatch" | "sent" | "void" | "settle">,
  now: number,
) {
  if (c.type === "reserve") return reserve(b, c, now);
  const a = b.attempts.get(c.attempt);
  requireThat(a && a.request.operation === c.operation);
  switch (c.type) {
    case "dispatch":
      submit(b, a, c, now);
      break;
    case "cancel":
      requireThat(a.status === "reserved");
      a.status = "cancelled";
      break;
    case "void":
      requireThat(a.status === "unknown");
      once(b.proofs, c.proof);
      a.proof = c.proof;
      a.status = "void";
      break;
    case "sent":
      sent(b, a);
      break;
    case "settle":
      settle(b, a, c);
      break;
  }
  return a;
}
