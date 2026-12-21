import {
  bucket,
  empty,
  envelope,
  mutation,
  orderQuote,
  serviceVersion,
  suspension,
} from "../../packages/contracts/src/index.ts";
import { now, owner, Policy } from "./policy.ts";

const expires = "2026-12-19T14:05:00Z";
const interval = {
  interval: "interval-a",
  start: "2026-12-19T13:55:00Z",
  reset: "2026-12-19T18:55:00Z",
};
const windows = [
  { state: "absent" },
  { state: "unopened", usedBps: 0, next: "first" },
  { state: "unopened", usedBps: 0, next: "next" },
  { state: "active", ...interval, usedBps: 0 },
  { state: "active", ...interval, usedBps: 3800 },
  { state: "exhausted", ...interval, usedBps: 10000 },
  { state: "uncertain", operation: "op-a", attempt: "attempt-a", candidate: interval.start },
];
const logical = { owner, operation: "op-a" },
  attempt = { ...logical, attempt: "attempt-a" };
const offer = { offer: "offer-a", release: "release-a" };
const quote = {
  ...offer,
  owner,
  price: "price-a",
  route: "route-a",
  basis: { kind: "ceiling", currency: "USD", maximum: "0.010001" },
};
const refund = {
  owner,
  term: "term-a",
  case: "case-a",
  payment: "payment-a",
  originalPlan: "plus",
  frozenUSD: "16.000000",
};
const receipt = {
  kind: "receipt",
  ...attempt,
  purpose: "usage",
  posting: "post-a",
  receipt: "receipt-a",
};
const purchase = {
  kind: "order",
  owner,
  afterCase: "case-a",
  caseRevision: 2,
  targetPlan: "pro",
  cadence: "monthly",
  consent: "pay-only",
};
const frame = { kind: "frame", ...attempt };
const stream = ["ack", "progress", "usage", "complete"].map((phase, i) => ({
  ...frame,
  sequence: i + 1,
  phase,
}));
const interrupted = [
  { ...frame, sequence: 1, phase: "ack" },
  { ...frame, sequence: 2, phase: "interrupted" },
];
const bodies = [
  ...windows.map((short) => ({
    kind: "account",
    owner,
    term: "term-a",
    revision: 1,
    plan: short.state === "absent" ? "ultra" : "plus",
    short,
  })),
  {
    kind: "challenge",
    challenge: "challenge-a",
    verification: "https://portal.invalid/device",
    pollSeconds: 5,
    expires,
  },
  ...["approve", "deny", "consume", "disconnect"].map((action) => ({
    kind: "approval",
    owner,
    operation: `device-${action}`,
    device: "device-a",
    challenge: "challenge-a",
    action,
  })),
  ...["applied", "duplicate"].map((outcome) => ({
    kind: "receipt",
    owner,
    operation: "device-consume",
    purpose: "device-consume",
    receipt: "consume-a",
    outcome,
  })),
  ...Object.entries({
    pending: 1,
    approved: 2,
    consumed: 3,
    denied: 3,
    expired: 3,
    revoked: 4,
    cancelled: 3,
    slowdown: 2,
  }).map(([state, revision]) => ({
    kind: "device",
    owner,
    device: "device-a",
    challenge: "challenge-a",
    revision,
    state,
  })),
  ...["available", "withdrawn"].map((state, i) => ({
    kind: "public",
    ...offer,
    state,
    revision: i + 1,
  })),
  { kind: "offer", revision: 1, releaseRevision: 1, ...quote, expires },
  {
    kind: "offer",
    revision: 1,
    releaseRevision: 1,
    ...quote,
    basis: { kind: "included", term: "term-a", proof: "basis-a" },
    expires,
  },
  { kind: "admission", ...quote, ...attempt, policyRevision: 1 },
  ...stream,
  ...interrupted,
  { kind: "lookup", ...attempt },
  { kind: "status", ...attempt, revision: 1, state: "unknown", action: "lookup" },
  { kind: "status", ...attempt, revision: 2, state: "settled", action: "none" },
  {
    kind: "usage",
    ...attempt,
    price: "price-a",
    posting: "post-a",
    source: "purchased",
    deductedUSD: "0.010000",
  },
  { ...receipt, outcome: "applied" },
  { ...receipt, outcome: "duplicate" },
  { ...receipt, attempt: "attempt-b", posting: "post-b", receipt: "receipt-b", outcome: "applied" },
  {
    kind: "refund",
    ...refund,
    revision: 1,
    state: "pending",
    plan: "free",
    payout: "none",
    paused: true,
  },
  {
    kind: "withdraw",
    owner,
    case: "case-a",
    expected: 1,
    operation: "withdraw-a",
    consent: "withdraw-only",
  },
  ...["withdrawn", "denied"].map((state) => ({
    kind: "refund",
    ...refund,
    revision: 2,
    state,
    decidedAt: now,
    plan: "plus",
    restoredTerm: "term-a",
    short: {
      ...interval,
      start: "2026-12-17T13:55:00Z",
      pausedSeconds: 172800,
      state: "active",
      usedBps: 3800,
    },
    monthlyRemainingBps: 9000,
    remainingDays: 24,
    originalDays: 30,
    payout: "none",
  })),
  {
    kind: "refund",
    ...refund,
    revision: 2,
    state: "approved",
    decidedAt: now,
    plan: "free",
    payout: { id: "payout-a", state: "pending" },
  },
  {
    ...purchase,
    fromPlan: "plus",
    operation: "buy-a",
    quote: "quote-a",
    afterDecision: "withdrawn",
    order: "order-a",
    amountUSD: "34.000000",
  },
  {
    ...purchase,
    fromPlan: "free",
    operation: "buy-b",
    quote: "quote-b",
    afterDecision: "approved",
    order: "order-b",
    amountUSD: "50.000000",
  },
  {
    ...purchase,
    fromPlan: "plus",
    operation: "buy-c",
    quote: "quote-c",
    afterDecision: "denied",
    order: "order-c",
    amountUSD: "34.000000",
  },
  ...["pending", "confirmed", "failed", "reversed"].map((state) => ({
    kind: "payment",
    quote: "quote-a",
    owner,
    operation: "buy-a",
    order: "order-a",
    event: `event-${state}`,
    payment: "payment-b",
    amountUSD: "34.000000",
    occurred: now,
    state,
  })),
  ...[
    "unauthenticated",
    "denied",
    "stale",
    "conflict",
    "unsupported",
    "expired",
    "cancelled",
    "unavailable",
  ].map((reason) => ({ kind: "error", reason, correlation: "ref-a" })),
];
const examples = bodies.map((body) =>
  envelope.parse({ version: serviceVersion(body.kind), asOf: now, expires, body }),
);
export const supplement = {
  suspension: suspension.parse({
    ...refund,
    revision: 1,
    pausedAt: "2026-12-17T14:00:00Z",
    short: {
      state: "active",
      interval: "interval-a",
      start: "2026-12-17T13:55:00Z",
      reset: "2026-12-17T18:55:00Z",
      usedBps: 3800,
    },
    monthlyRemainingBps: 9000,
    remainingDays: 24,
    originalDays: 30,
  }),
  examples: examples.filter((x) => x.version === "pilot-2"),
  quotes: examples
    .map((x) => x.body)
    .filter((b) => b.kind === "order")
    .map((order) =>
      orderQuote.parse({
        owner,
        case: refund.case,
        term: refund.term,
        payment: refund.payment,
        originalPlan: refund.originalPlan,
        revision: 2,
        decision: order.afterDecision,
        fromPlan: order.fromPlan,
        targetPlan: order.targetPlan,
        cadence: order.cadence,
        quote: order.quote,
        amountUSD: order.amountUSD,
        notBefore: now,
        expires,
      }),
    ),
};
const changes = [
  { control: "extra", enabled: true },
  { control: "monthly", capUSD: "10.000000", stopFallback: false },
  { control: "fallback", enabled: true },
  { control: "daily", capUSD: "10.000000" },
  {
    control: "recharge",
    settings: {
      thresholdUSD: "2.000000",
      amountUSD: "10.000000",
      monthlyUSD: "20.000000",
      method: "default-a",
    },
  },
  { control: "backup", method: "backup-a" },
  { control: "extra", enabled: false },
].map((change, i) =>
  mutation.parse({
    version: "pilot-1",
    owner,
    expected: i + 1,
    operation: `change-${i}`,
    consent: "change-control",
    change,
  }),
);
const policy = new Policy();
const initial = policy.read(owner);
for (const m of changes) {
  policy.change(owner, m);
  if (policy.revision === 7 && !policy.reserveFallback(owner, "op-held", 1000000n))
    throw new Error("reservation");
}
const final = policy.read(owner);
const start = Date.parse(now);
const traffic = bucket(start, { ...empty(), ok: 19, uncertain: 1, limit: 2, balance: 1 });
export const fixtures = {
  examples,
  controls: {
    initial,
    changes,
    final,
    notifications: policy.events,
    conflict: { ...changes[0], change: { control: "extra", enabled: false } },
    revokedAfterHold: {
      operation: "op-held",
      reservedAt: 7,
      dispatchAt: policy.revision,
      outcome: policy.dispatch(owner, "op-held"),
      afterRefusal: policy.read(owner),
    },
  },
  status: {
    traffic,
    zero: bucket(start + 60000, empty()),
    missing: "2026-12-19T14:02:00Z",
    unsupported: { ...traffic, schema: "2.0" },
    withdrawn: { ...traffic, map: "map-old" },
  },
};
if (import.meta.main)
  await Bun.write("docs/reference/pilot-2.json", `${JSON.stringify(supplement, null, 2)}\n`);
