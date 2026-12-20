import { z } from "zod";
import { decodeObject } from "./wire.ts";

const obj = z.strictObject;
export const ref = z.string().regex(/^[a-z][a-z0-9-]{0,63}$/);
export const instant = z.iso.datetime({ precision: 0 });
export const usd = z.string().regex(/^(0|[1-9]\d{0,11})\.\d{6}$/);
export const positive = usd.refine((x) => x !== "0.000000");
const seq = z.int().positive();
const percent = z.int().min(0).max(10000);
const timed = {
  interval: ref,
  start: instant,
  reset: instant,
  pausedSeconds: z.int().positive().max(31536000).optional(),
};
export const windowState = z
  .discriminatedUnion("state", [
    obj({ state: z.literal("absent") }),
    obj({ state: z.literal("unopened"), next: z.enum(["first", "next"]), usedBps: z.literal(0) }),
    obj({ state: z.literal("uncertain"), operation: ref, attempt: ref, candidate: instant }),
    obj({ state: z.literal("active"), ...timed, usedBps: percent.max(9999) }),
    obj({ state: z.literal("exhausted"), ...timed, usedBps: z.literal(10000) }),
  ])
  .refine(
    (w) =>
      !("start" in w) ||
      Date.parse(w.reset) - Date.parse(w.start) === 18000000 + 1000 * (w.pausedSeconds ?? 0),
  );
export type WindowState = z.infer<typeof windowState>;
const paidPlan = z.enum(["one", "plus", "pro", "ultra", "max"]);
const plan = paidPlan.or(z.literal("free"));
function applicableWindow(value: { plan: z.infer<typeof plan>; short: WindowState }) {
  return ["ultra", "max"].includes(value.plan) === (value.short.state === "absent");
}
export const account = obj({
  kind: z.literal("account"),
  owner: ref,
  term: ref,
  revision: seq,
  plan,
  short: windowState,
}).refine(applicableWindow);
const offer = { offer: ref, release: ref };
const basis = z.discriminatedUnion("kind", [
  obj({ kind: z.literal("ceiling"), currency: z.literal("USD"), maximum: positive }),
  obj({ kind: z.literal("included"), term: ref, proof: ref }),
]);
const dispatch = { owner: ref, operation: ref, attempt: ref };
const customer = { owner: ref, operation: ref };
const refund = {
  owner: ref,
  term: ref,
  case: ref,
  payment: ref,
  originalPlan: paidPlan,
  revision: seq,
  frozenUSD: positive,
};
const purchase = {
  fromPlan: plan,
  targetPlan: paidPlan,
  cadence: z.enum(["monthly", "annual"]),
  quote: ref,
  amountUSD: positive,
};
const receipt = {
  kind: z.literal("receipt"),
  outcome: z.enum(["applied", "duplicate"]),
  receipt: ref,
};
const frame = { ...dispatch, sequence: seq };
const streamPhase = z.enum(["ack", "progress", "usage", "complete", "interrupted"]);
type Phase = z.infer<typeof streamPhase>;
const transitions: Record<Phase | "start", readonly Phase[]> = {
  start: ["ack"],
  ack: ["progress", "usage", "interrupted"],
  progress: ["usage", "interrupted"],
  usage: ["complete", "interrupted"],
  complete: [],
  interrupted: [],
};
export const message = z.union([
  account,
  obj({
    kind: z.literal("challenge"),
    challenge: ref,
    verification: z.literal("https://portal.invalid/device"),
    pollSeconds: z.int().min(5).max(60),
    expires: instant,
  }),
  obj({
    kind: z.literal("approval"),
    ...customer,
    challenge: ref,
    device: ref,
    action: z.enum(["approve", "deny", "consume", "disconnect"]),
  }),
  obj({
    kind: z.literal("device"),
    owner: ref,
    device: ref,
    challenge: ref,
    revision: seq,
    state: z.enum([
      "pending",
      "approved",
      "consumed",
      "denied",
      "expired",
      "revoked",
      "cancelled",
      "slowdown",
    ]),
  }),
  obj({ kind: z.literal("public"), ...offer, state: z.enum(["available", "withdrawn"]) }),
  obj({
    kind: z.literal("offer"),
    ...offer,
    owner: ref,
    route: ref,
    price: ref,
    basis,
    expires: instant,
  }),
  obj({
    kind: z.literal("admission"),
    ...offer,
    ...dispatch,
    route: ref,
    price: ref,
    basis,
    policyRevision: seq,
  }),
  obj({
    kind: z.literal("frame"),
    ...frame,
    phase: streamPhase,
  }),
  obj({ kind: z.literal("lookup"), ...dispatch }),
  obj({
    kind: z.literal("status"),
    ...dispatch,
    state: z.enum(["active", "unknown"]),
    action: z.literal("lookup"),
  }),
  obj({
    kind: z.literal("status"),
    ...dispatch,
    state: z.enum(["settled", "failed", "cancelled"]),
    action: z.literal("none"),
  }),
  obj({
    kind: z.literal("usage"),
    ...dispatch,
    posting: ref,
    price: ref,
    source: z.enum(["included", "purchased", "goodwill", "promotion"]),
    deductedUSD: usd,
  }).refine((x) => x.source !== "included" || x.deductedUSD === "0.000000"),
  obj({ ...receipt, ...customer, purpose: z.literal("device-consume") }),
  obj({ ...receipt, ...dispatch, purpose: z.literal("usage"), posting: ref }),
  obj({
    kind: z.literal("refund"),
    ...refund,
    state: z.literal("pending"),
    plan: z.literal("free"),
    payout: z.literal("none"),
    paused: z.literal(true),
  }),
  obj({
    kind: z.literal("refund"),
    ...refund,
    state: z.enum(["withdrawn", "denied"]),
    decidedAt: instant,
    plan: paidPlan,
    restoredTerm: ref,
    short: windowState,
    monthlyRemainingBps: percent,
    remainingDays: seq,
    originalDays: seq,
    payout: z.literal("none"),
  }).refine(
    (x) =>
      x.restoredTerm === x.term &&
      x.plan === x.originalPlan &&
      applicableWindow(x) &&
      x.remainingDays <= x.originalDays,
  ),
  obj({
    kind: z.literal("refund"),
    ...refund,
    state: z.literal("approved"),
    decidedAt: instant,
    plan: z.literal("free"),
    payout: obj({ id: ref, state: z.enum(["pending", "paid", "failed"]) }),
  }),
  obj({
    kind: z.literal("withdraw"),
    ...customer,
    case: ref,
    expected: seq,
    consent: z.literal("withdraw-only"),
  }),
  obj({
    kind: z.literal("order"),
    ...customer,
    ...purchase,
    afterCase: ref,
    caseRevision: seq,
    afterDecision: z.enum(["withdrawn", "denied", "approved"]),
    order: ref,
    consent: z.literal("pay-only"),
  }),
  obj({
    kind: z.literal("payment"),
    ...customer,
    order: ref,
    event: ref,
    payment: ref,
    amountUSD: positive,
    state: z.enum(["pending", "confirmed", "failed"]),
    occurred: instant,
  }),
  obj({
    kind: z.literal("error"),
    correlation: ref,
    reason: z.enum([
      "unauthenticated",
      "denied",
      "stale",
      "conflict",
      "unsupported",
      "expired",
      "cancelled",
      "unavailable",
    ]),
  }),
]);
export function serviceVersion(kind: string) {
  return ["device", "receipt", "refund", "order"].includes(kind) ? "pilot-2" : "pilot-1";
}
export const envelope = obj({
  version: z.enum(["pilot-1", "pilot-2"]),
  asOf: instant,
  expires: instant,
  body: message,
}).refine((x) => {
  const b = x.body;
  if (x.version !== serviceVersion(b.kind) || ("decidedAt" in b && b.decidedAt > x.asOf))
    return false;
  if (x.expires <= x.asOf || ("expires" in b && b.expires < x.expires)) return false;
  if (!("short" in b)) return true;
  const w = b.short;
  if (w.state === "uncertain") return w.candidate <= x.asOf;
  return !("start" in w) || (w.start <= x.asOf && x.expires <= w.reset);
});
export function read(
  input: unknown,
  now: number,
  owner: string | null,
  versions: readonly string[],
  minimumRevision = 1,
) {
  const parsed = envelope.safeParse(input instanceof Uint8Array ? decodeObject(input) : input);
  if (!parsed.success || !versions.includes(parsed.data.version)) return "unsupported";
  const { body, expires, asOf } = parsed.data;
  if (!Number.isFinite(now) || now < Date.parse(asOf) || now >= Date.parse(expires)) return "stale";
  if ("owner" in body && (!owner || body.owner !== owner)) return "denied";
  if ("revision" in body || "policyRevision" in body) {
    const revision = "revision" in body ? body.revision : body.policyRevision;
    if (!Number.isSafeInteger(minimumRevision) || revision < minimumRevision) return "stale";
  }
  return body;
}
export function ordered(frames: unknown[]) {
  let previous = "";
  let phase: Phase | "start" = "start";
  for (const [i, value] of frames.entries()) {
    const parsed = message.safeParse(value);
    if (!parsed.success || parsed.data.kind !== "frame") return false;
    const f = parsed.data;
    const id = [f.owner, f.operation, f.attempt].join("/");
    if (f.sequence !== i + 1 || (previous && previous !== id)) return false;
    if (!transitions[phase].includes(f.phase)) return false;
    previous = id;
    phase = f.phase;
  }
  return phase === "complete" || phase === "interrupted";
}

export const orderQuote = obj({
  ...purchase,
  owner: ref,
  case: ref,
  term: ref,
  payment: ref,
  originalPlan: paidPlan,
  revision: seq,
  decision: z.enum(["withdrawn", "approved", "denied"]),
  notBefore: instant,
  expires: instant,
}).refine((q) => q.notBefore < q.expires);

// Compare a proposed decision against the authoritative row at the point of
// transition. Authorization and atomic serialization belong to the writer.
export function followsPending(current: unknown, decision: unknown) {
  const before = message.safeParse(current);
  const after = message.safeParse(decision);
  if (!before.success || !after.success) return false;
  const p = before.data;
  const d = after.data;
  return (
    p.kind === "refund" &&
    p.state === "pending" &&
    d.kind === "refund" &&
    d.state !== "pending" &&
    d.owner === p.owner &&
    d.case === p.case &&
    d.revision === p.revision + 1 &&
    d.term === p.term &&
    d.payment === p.payment &&
    d.originalPlan === p.originalPlan &&
    d.frozenUSD === p.frozenUSD
  );
}

// Match a new payment command to trusted current evidence. This never executes the order.
export function matchesOrder(
  input: unknown,
  currentCase: unknown,
  quote: unknown,
  principal: string,
  clock: number,
) {
  const order = message.safeParse(input);
  const current = message.safeParse(currentCase);
  const fresh = orderQuote.safeParse(quote);
  if (
    !order.success ||
    order.data.kind !== "order" ||
    !current.success ||
    current.data.kind !== "refund" ||
    !fresh.success
  )
    return false;
  const o = order.data,
    c = current.data,
    q = fresh.data;
  return (
    principal === o.owner &&
    principal === c.owner &&
    principal === q.owner &&
    c.case === o.afterCase &&
    q.case === c.case &&
    q.term === c.term &&
    q.payment === c.payment &&
    q.originalPlan === c.originalPlan &&
    q.fromPlan === c.plan &&
    o.fromPlan === q.fromPlan &&
    o.targetPlan === q.targetPlan &&
    o.cadence === q.cadence &&
    c.state === o.afterDecision &&
    q.decision === c.state &&
    c.revision === o.caseRevision &&
    c.revision === q.revision &&
    q.quote === o.quote &&
    q.amountUSD === o.amountUSD &&
    Number.isSafeInteger(clock) &&
    clock > 0 &&
    c.decidedAt <= q.notBefore &&
    Date.parse(q.notBefore) <= clock &&
    clock < Date.parse(q.expires)
  );
}
