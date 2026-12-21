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
function applicableWindow(value: {
  plan: z.infer<typeof plan>;
  short: Pick<WindowState, "state">;
}) {
  return ["ultra", "max"].includes(value.plan) === (value.short.state === "absent");
}
const accountFields = {
  kind: z.literal("account"),
  owner: ref,
  term: ref,
  revision: seq,
  plan,
};
export const account = obj({ ...accountFields, short: windowState }).refine(applicableWindow);
// The first account reader cannot represent a pause or an attempt identity.
const priorAccount = obj({
  ...accountFields,
  short: z.union([
    obj({ state: z.literal("uncertain"), operation: ref, candidate: instant }),
    windowState.refine((w) => w.state !== "uncertain" && !("pausedSeconds" in w)),
  ]),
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
  obj({
    kind: z.literal("public"),
    ...offer,
    revision: seq,
    state: z.enum(["available", "withdrawn"]),
  }),
  obj({
    kind: z.literal("offer"),
    revision: seq,
    releaseRevision: seq,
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
    revision: seq,
    ...dispatch,
    state: z.enum(["active", "unknown"]),
    action: z.literal("lookup"),
  }),
  obj({
    kind: z.literal("status"),
    revision: seq,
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
    quote: ref,
    event: ref,
    payment: ref,
    amountUSD: positive,
    state: z.enum(["pending", "confirmed", "failed", "reversed"]),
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
const serviceVersions = {
  account: "pilot-2",
  challenge: "pilot-1",
  approval: "pilot-2",
  device: "pilot-2",
  public: "pilot-2",
  offer: "pilot-2",
  admission: "pilot-1",
  frame: "pilot-1",
  lookup: "pilot-2",
  status: "pilot-2",
  usage: "pilot-1",
  receipt: "pilot-2",
  refund: "pilot-2",
  withdraw: "pilot-2",
  order: "pilot-2",
  payment: "pilot-2",
  error: "pilot-1",
} as const satisfies Record<z.infer<typeof message>["kind"], "pilot-1" | "pilot-2">;

export function serviceVersion(kind: keyof typeof serviceVersions) {
  return serviceVersions[kind];
}
const priorRead = z.union([priorAccount, obj({ kind: z.literal("lookup"), ...customer })]);
const retainedBody = z.union([message, priorAccount]);
const validity = { asOf: instant, expires: instant };
export const envelope = z
  .union([
    obj({ version: z.literal("pilot-1"), ...validity, body: priorRead }),
    obj({ version: z.enum(["pilot-1", "pilot-2"]), ...validity, body: message }).refine(
      (x) => x.version === serviceVersion(x.body.kind),
    ),
  ])
  .refine((x) => {
    const b = x.body;
    if ("decidedAt" in b && b.decidedAt > x.asOf) return false;
    if (b.kind === "payment" && b.occurred > x.asOf) return false;
    if (x.expires <= x.asOf || ("expires" in b && b.expires < x.expires)) return false;
    if (!("short" in b)) return true;
    const w = b.short;
    // Refund history describes the restored rights at the decision instant. A later
    // read of that decision cannot itself grant a live window.
    if (b.kind === "refund")
      return (
        w.state !== "uncertain" &&
        (!("start" in w) || (w.start <= b.decidedAt && b.decidedAt < w.reset))
      );
    if (w.state === "uncertain") return w.candidate <= x.asOf;
    return !("start" in w) || (w.start <= x.asOf && x.expires <= w.reset);
  });
type Body = z.infer<typeof envelope>["body"];
type Versioned = Extract<Body, { revision: number }>;

function scopeKey(body: Versioned): string {
  switch (body.kind) {
    case "account":
      return body.owner;
    case "device":
      return [body.owner, body.device, body.challenge].join("/");
    case "status":
      return [body.owner, body.operation, body.attempt].join("/");
    case "refund":
      return [body.owner, body.case].join("/");
    case "offer":
      return [body.owner, body.offer].join("/");
    case "public":
      return body.offer;
  }
}

function advances(prior: Versioned, next: Versioned): boolean {
  if (prior.kind !== next.kind || scopeKey(prior) !== scopeKey(next)) return false;
  if (next.revision < prior.revision) return false;
  // Both bodies were normalized by the same strict schema, including nested fields.
  if (next.revision === prior.revision) return JSON.stringify(next) === JSON.stringify(prior);
  switch (prior.kind) {
    case "public":
      return (
        next.kind === "public" &&
        (prior.state !== "withdrawn" ||
          next.state === "withdrawn" ||
          prior.release !== next.release)
      );
    case "offer":
      return (
        next.kind === "offer" &&
        (next.releaseRevision > prior.releaseRevision ||
          (next.releaseRevision === prior.releaseRevision && next.release === prior.release))
      );
    case "device":
      return next.kind === "device" && deviceTransition(prior.state, next.state);
    case "status":
      return prior.action === "lookup";
    case "refund":
      return next.kind === "refund" && refundTransition(prior, next);
    case "account":
      return true;
  }
}

type DeviceState = Extract<Body, { kind: "device" }>["state"];
const waiting = [
  "pending",
  "slowdown",
  "approved",
  "denied",
  "expired",
  "cancelled",
  "revoked",
] as const;
const deviceTransitions: Record<DeviceState, readonly DeviceState[]> = {
  pending: waiting,
  slowdown: waiting,
  approved: ["consumed", "cancelled", "expired", "revoked"],
  consumed: ["revoked"],
  denied: [],
  cancelled: [],
  expired: [],
  revoked: [],
};
function deviceTransition(before: DeviceState, after: DeviceState) {
  return deviceTransitions[before].includes(after);
}

type Refund = Extract<Body, { kind: "refund" }>;
function refundTransition(before: Refund, after: Refund) {
  if (!sameCase(before, after)) return false;
  if (before.state === "pending") return after.state !== "pending";
  return (
    before.state === "approved" &&
    after.state === "approved" &&
    before.decidedAt === after.decidedAt &&
    before.payout.id === after.payout.id &&
    before.payout.state === "pending" &&
    after.payout.state !== "pending"
  );
}

function sameCase(
  a: Refund,
  b: Pick<Refund, "owner" | "case" | "term" | "payment" | "originalPlan" | "frozenUSD">,
) {
  return (
    a.owner === b.owner &&
    a.case === b.case &&
    a.term === b.term &&
    a.payment === b.payment &&
    a.originalPlan === b.originalPlan &&
    a.frozenUSD === b.frozenUSD
  );
}

// The consumer supplies its trusted last body, or null on initial load. A numeric
// revision is meaningful only for admission against the exact trusted policy.
function current(body: Body, previous: unknown) {
  if (body.kind === "admission")
    return (
      Number.isSafeInteger(previous) &&
      typeof previous === "number" &&
      previous > 0 &&
      body.policyRevision === previous
    );
  if (!("revision" in body) || previous === null) return true;
  const prior = retainedBody.safeParse(previous);
  return prior.success && "revision" in prior.data && advances(prior.data, body);
}

export function read(
  input: unknown,
  now: number,
  owner: string | null,
  versions: readonly string[],
  previous: unknown,
  publication?: unknown,
) {
  const parsed = envelope.safeParse(input instanceof Uint8Array ? decodeObject(input) : input);
  if (!parsed.success || !versions.includes(parsed.data.version)) return "unsupported";
  const { body, expires, asOf } = parsed.data;
  if (!Number.isSafeInteger(now) || now < Date.parse(asOf) || now >= Date.parse(expires))
    return "stale";
  if ("owner" in body && (!owner || body.owner !== owner)) return "denied";
  if (!current(body, previous)) return "stale";
  if (
    (body.kind === "offer" || (body.kind === "public" && body.state === "available")) &&
    !published(body, publication, now)
  )
    return "stale";
  return body;
}

// The adapter supplies durable retirement history independently of the incoming wire data.
const publicationEvidence = obj({
  offer: ref,
  retired: z.array(ref),
  current: envelope.optional(),
});
function published(
  offer: Extract<Body, { kind: "offer" | "public" }>,
  publication: unknown,
  now: number,
) {
  const parsed = publicationEvidence.safeParse(publication);
  if (
    !parsed.success ||
    parsed.data.offer !== offer.offer ||
    parsed.data.retired.includes(offer.release)
  )
    return false;
  if (offer.kind === "public") return true;
  if (!parsed.data.current) return false;
  const { body, asOf, expires } = parsed.data.current;
  return (
    body.kind === "public" &&
    body.state === "available" &&
    body.offer === offer.offer &&
    body.release === offer.release &&
    body.revision === offer.releaseRevision &&
    Date.parse(asOf) <= now &&
    now < Date.parse(expires)
  );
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

// Issued at suspension and retained by the writer independently of the proposed decision.
export const suspension = obj({
  ...refund,
  pausedAt: instant,
  short: windowState,
  monthlyRemainingBps: percent,
  remainingDays: seq,
  originalDays: seq,
}).refine(
  (x) =>
    x.remainingDays <= x.originalDays &&
    applicableWindow({ plan: x.originalPlan, short: x.short }) &&
    x.short.state !== "uncertain" &&
    (!("start" in x.short) || (x.short.start <= x.pausedAt && x.pausedAt < x.short.reset)),
);

function restored(
  snapshot: z.infer<typeof suspension>,
  decision: Extract<Refund, { state: "denied" | "withdrawn" }>,
) {
  const window = snapshot.short;
  const pause = Date.parse(decision.decidedAt) - Date.parse(snapshot.pausedAt);
  const after = decision.short;
  if (
    snapshot.originalDays !== decision.originalDays ||
    snapshot.remainingDays !== decision.remainingDays ||
    snapshot.monthlyRemainingBps !== decision.monthlyRemainingBps
  )
    return false;
  if (!("start" in window)) return JSON.stringify(window) === JSON.stringify(after);
  return (
    "start" in after &&
    after.state === window.state &&
    after.usedBps === window.usedBps &&
    after.interval === window.interval &&
    after.start === window.start &&
    Date.parse(after.reset) === Date.parse(window.reset) + pause
  );
}

export function followsPending(
  current: unknown,
  decision: unknown,
  frozen: unknown,
  clock: number,
) {
  const before = message.safeParse(current);
  const after = message.safeParse(decision);
  const snapshot = suspension.safeParse(frozen);
  if (
    !before.success ||
    !after.success ||
    !snapshot.success ||
    !Number.isSafeInteger(clock) ||
    clock <= 0
  )
    return false;
  const p = before.data,
    d = after.data,
    f = snapshot.data;
  if (p.kind !== "refund" || p.state !== "pending" || d.kind !== "refund" || d.state === "pending")
    return false;
  if (
    !sameCase(p, d) ||
    !sameCase(p, f) ||
    f.revision !== p.revision ||
    d.revision !== p.revision + 1 ||
    d.decidedAt < f.pausedAt ||
    Date.parse(d.decidedAt) !== Math.floor(clock / 1000) * 1000
  )
    return false;
  return d.state === "approved" ? d.payout.state === "pending" : restored(f, d);
}

// Run inside the same serialized transition as followsPending, after checking for
// a stored operation receipt. A repeated command never authorizes a second effect.
export function matchesWithdrawal(input: unknown, current: unknown, billingOwner: string) {
  const command = message.safeParse(input);
  const before = message.safeParse(current);
  if (!command.success || !before.success) return false;
  const w = command.data,
    p = before.data;
  return (
    w.kind === "withdraw" &&
    p.kind === "refund" &&
    p.state === "pending" &&
    w.owner === billingOwner &&
    p.owner === billingOwner &&
    w.case === p.case &&
    w.expected === p.revision
  );
}

// A trusted prepaid authorization is a separate internal record. A subscription
// order never justifies a spendable balance, even for the same amount.
const prepayment = obj({
  kind: z.literal("prepaid"),
  ...customer,
  order: ref,
  quote: ref,
  amountUSD: positive,
  consent: z.literal("pay-only"),
});

export function matchesPayment(
  input: unknown,
  authorizedOrder: unknown,
  purpose: "subscription" | "prepaid" = "subscription",
) {
  const event = message.safeParse(input);
  const accepted =
    purpose === "prepaid"
      ? prepayment.safeParse(authorizedOrder)
      : message.safeParse(authorizedOrder);
  if (!event.success || !accepted.success) return false;
  const p = event.data,
    o = accepted.data;
  return (
    p.kind === "payment" &&
    (o.kind === "order" || o.kind === "prepaid") &&
    p.owner === o.owner &&
    p.order === o.order &&
    p.operation === o.operation &&
    p.quote === o.quote &&
    p.amountUSD === o.amountUSD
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
