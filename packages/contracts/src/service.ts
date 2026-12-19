import { z } from "zod";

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
export const account = obj({
  kind: z.literal("account"),
  owner: ref,
  term: ref,
  revision: seq,
  plan: z.enum(["free", "one", "plus", "pro", "ultra", "max"]),
  short: windowState,
}).refine((a) => ["ultra", "max"].includes(a.plan) === (a.short.state === "absent"));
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
  revision: seq,
  frozenUSD: positive,
};
const frame = { ...dispatch, sequence: seq };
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
    phase: z.enum(["ack", "progress", "usage", "complete", "interrupted"]),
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
  obj({
    kind: z.literal("receipt"),
    ...customer,
    outcome: z.enum(["applied", "duplicate"]),
    receipt: ref,
  }),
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
    restoredTerm: ref,
    short: windowState,
    monthlyRemainingBps: percent,
    remainingDays: seq,
    originalDays: seq,
    payout: z.literal("none"),
  }).refine((x) => x.restoredTerm === x.term && x.remainingDays <= x.originalDays),
  obj({
    kind: z.literal("refund"),
    ...refund,
    state: z.literal("approved"),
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
    quote: ref,
    afterCase: ref,
    caseRevision: seq,
    afterDecision: z.enum(["withdrawn", "denied", "approved"]),
    order: ref,
    amountUSD: positive,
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
export const envelope = obj({
  version: z.literal("pilot-1"),
  asOf: instant,
  expires: instant,
  body: message,
}).refine((x) => {
  const b = x.body;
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
  const parsed = envelope.safeParse(input);
  if (!parsed.success || !versions.includes(parsed.data.version)) return "unsupported";
  const { body, expires, asOf } = parsed.data;
  if (!Number.isFinite(now) || now < Date.parse(asOf) || now >= Date.parse(expires)) return "stale";
  if ("owner" in body && (!owner || body.owner !== owner)) return "denied";
  if (
    "revision" in body &&
    (!Number.isSafeInteger(minimumRevision) || body.revision < minimumRevision)
  )
    return "stale";
  return body;
}
export function ordered(frames: unknown[]) {
  let previous = "";
  let ended = false;
  for (const [i, value] of frames.entries()) {
    const parsed = message.safeParse(value);
    if (!parsed.success || parsed.data.kind !== "frame" || ended) return false;
    const f = parsed.data;
    const id = [f.owner, f.operation, f.attempt].join("/");
    if (f.sequence !== i + 1 || (i === 0) !== (f.phase === "ack") || (previous && previous !== id))
      return false;
    previous = id;
    ended = f.phase === "complete" || f.phase === "interrupted";
  }
  return ended;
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
  const fresh = obj({
    owner: ref,
    case: ref,
    revision: seq,
    decision: z.enum(["withdrawn", "approved", "denied"]),
    quote: ref,
    amountUSD: positive,
    expires: instant,
  }).safeParse(quote);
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
    c.state === o.afterDecision &&
    q.decision === c.state &&
    c.revision === o.caseRevision &&
    c.revision === q.revision &&
    q.quote === o.quote &&
    q.amountUSD === o.amountUSD &&
    Number.isFinite(clock) &&
    clock < Date.parse(q.expires)
  );
}
