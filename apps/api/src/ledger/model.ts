import { planName as plans, preference } from "@portal/contracts/access";
import { type PlanRelease, planRelease } from "@portal/contracts/checkout";
import { gatewayTime, gatewayMoney as money, pinned, transfer } from "@portal/contracts/gateway";

export { plans };

import { ref } from "@portal/contracts";
import { z } from "zod";
import { type Tariff, tariff, usage } from "../publication/rates.ts";

export const day = 86_400_000;
export const time = gatewayTime;
export type Plan = z.infer<typeof plans>;
const o = z.strictObject;
const kind = z.literal;
const adjustment = z
  .string()
  .regex(/^(0|[1-9]\d{0,6})\.\d{6,7}$/)
  .refine((x) => units(x) > 0);
const route = o({
  model: ref,
  deployment: ref,
  release: z.int().positive(),
  region: tariff.shape.region,
  rates: z.array(tariff).min(1).max(16),
  // Only the private ledger reader accepts explicitly scaled client examples.
  rateUnit: z.literal("microCent").optional(),
  mode: z.enum(["eligible", "manual", "fallback"]),
  freeUnavailable: z.boolean(),
  cacheAllowed: z.boolean(),
});
const attempt = { operation: ref, attempt: ref };
const origin = { lot: ref, origin: ref, currency: kind("USD"), amountUSD: money };
export const command = z.discriminatedUnion("type", [
  o({
    type: kind("term"),
    release: planRelease.optional(),
    term: ref,
    plan: plans,
    anchor: time,
    months: z.union([kind(1), kind(12)]),
    renewalOf: ref.optional(),
    upgradeOf: ref.optional(),
    calendar: z.enum(["utc-clamp-fixture", "utc-activation-1"]),
  }).refine(
    (t) =>
      !(t.renewalOf && t.upgradeOf) &&
      (!t.release || (t.release.plan === t.plan && t.release.number > 0)),
  ),
  o({ type: kind("adopt") }),
  o({ type: kind("renew"), term: ref, months: z.union([kind(1), kind(12)]) }),
  o({ type: kind("pause"), term: ref, free: ref }),
  o({ type: kind("restore"), term: ref, retire: z.literal(true).optional() }),
  o({
    type: kind("purchase"),
    ...origin,
    purpose: kind("prepaid"),
    source: z.enum(["manual", "automatic"]),
    issued: time,
  }),
  o({
    type: kind("grant"),
    ...origin,
    source: z.enum(["goodwill", "promotion"]),
    validDays: z.int().positive().max(3650),
  }),
  o({ type: kind("file"), lot: ref, claim: ref }),
  o({
    type: kind("refund"),
    lot: ref,
    claim: ref,
    reference: ref,
    release: z.literal(true).optional(),
  }),
  o({
    type: kind("correct"),
    lot: ref,
    attempt: ref,
    verifiedOvercharge: adjustment,
    amountUSD: adjustment,
    reason: kind("meter-error"),
  }),
  o({
    type: kind("isolate"),
    incident: z.uuid().toLowerCase(),
    profile: kind("runaway-fixture-1"),
    loop: ref,
    evidence: z.array(ref).length(3),
  }),
  o({
    type: kind("release"),
    incident: z.uuid().toLowerCase(),
    reason: z.enum(["false-positive", "loop-stopped"]),
  }),
  o({
    type: kind("choice"),
    term: ref,
    revision: z.int().positive(),
    observed: z.int().nonnegative(),
    expected: z.int().positive(),
    change: preference,
  }),
  o({ type: kind("policy"), expected: z.int().positive(), change: preference }),
  o({
    type: kind("reserve"),
    gateway: pinned.optional(),
    series: ref.optional(),
    ...attempt,
    device: z.uuid(),
    route,
    maximum: usage,
    expires: time,
    replaces: ref.nullable(),
    maxUSD: money.nullable(),
    policy: z.int().positive(),
    cache: z.enum(["on", "off"]),
  }),
  o({ type: kind("dispatch"), ...attempt, device: z.uuid(), route }),
  o({ type: kind("cancel"), ...attempt }),
  // A receipt identifies a post-settlement handoff to the host. Without it
  // this remains the original acknowledgement of a send to the provider.
  o({ type: kind("sent"), ...attempt, mediaReceipt: ref.optional() }),
  o({ type: kind("void"), ...attempt, proof: ref }),
  o({
    type: kind("settle"),
    ...attempt,
    safeFailure: ref.optional(),
    delivery: transfer.optional(),
    receipt: ref,
    actual: usage,
    outcome: z.enum(["success", "failure", "cancelled"]),
  }),
]);
export type Command = z.infer<typeof command>;
export type Input<T extends Command["type"]> = Extract<Command, { type: T }>;
export type Term = {
  release?: PlanRelease;
  id: string;
  plan: Plan;
  anchor: number;
  months: number;
  paused: number;
  short?: number;
};
export type Lot = {
  id: string;
  source: "purchased" | "promotion" | "goodwill";
  issued: number;
  expires: number | null;
  amount: number;
  spent: number;
  restored: number;
  claim?: string;
  refunded?: string;
};
export type Part = { lot: string; amount: number };
export type Measurement = { provider: number; reference: number; customer: number; parts: Part[] };
export type Attempt = {
  request: Input<"reserve">;
  rate: Tariff;
  term: string;
  plan: Plan;
  maximum: number;
  parts: Part[];
  reserved: number;
  deadline: number;
  status: "reserved" | "unknown" | "sent" | "cancelled" | "void" | "settled";
  proof?: string;
  candidate?: number;
  sentPolicy?: number;
  service?: number;
  actual?: Measurement;
  settlement?: Input<"settle">;
  mediaDelivered?: true;
};
export function transferOf(a: Attempt) {
  const bill = a.settlement;
  if (bill && a.request.gateway?.request.format === "image") {
    // A legacy settlement could claim delivery before the host acknowledged the media.
    if (a.mediaDelivered) return "delivered";
    if (bill.delivery === "delivered") return "interrupted";
    return bill.delivery ?? (bill.outcome === "success" ? "interrupted" : undefined);
  }
  // A lookup can confirm the bill after the stream disconnects. Only
  // direct delivery proves that output reached the host.
  if (a.request.gateway && bill?.outcome === "success" && bill.actual.output > 0)
    return bill.delivery ?? "interrupted";
  return bill?.delivery;
}
export function empty() {
  return {
    seq: 0,
    individual: false,
    guards: false,
    free: undefined as Term | undefined,
    freeTerms: new Set<string>(),
    legacyClocks: new Set<string>(),
    fixtureAnchor: undefined as number | undefined,
    cadence: 0,
    holdsRevision: 0,
    revokedExtra: 0,
    revokedFallback: 0,
    at: 0,
    lastPaid: undefined as Term | undefined,
    term: undefined as Term | undefined,
    paused: undefined as { term: Term; since: number } | undefined,
    terms: new Set<string>(),
    incident: null as string | null,
    isolatedLoop: null as string | null,
    reviewed: new Set<string>(),
    decisions: new Map<string, boolean>(),
    effects: new Map<string, { intent: string; id: string }>(),
    origins: new Set<string>(),
    proofs: new Set<string>(),
    receipts: new Set<string>(),
    rates: new Map<string, string>(),
    lots: new Map<string, Lot>(),
    attempts: new Map<string, Attempt>(),
    operations: new Map<string, Attempt>(),
    corrections: new Map<string, { limit: number; total: number }>(),
    policy: {
      revision: 1,
      at: 0,
      extra: false,
      fallback: false,
      daily: null as string | null,
      monthly: null as string | null,
    },
  };
}
export type Book = ReturnType<typeof empty>;
export class Denied extends Error {}
export function requireThat(ok: unknown, reason = "conflict"): asserts ok {
  if (!ok) throw new Denied(reason);
}
export function once(set: Set<string>, key: string) {
  requireThat(!set.has(key));
  set.add(key);
}
export function exact(n: number) {
  requireThat(Number.isSafeInteger(n) && n >= 0, "precision");
  return n;
}
export function units(amount: string) {
  requireThat(/^(0|[1-9]\d{0,6})\.\d{6,7}$/.test(amount), "precision");
  const [whole, fraction] = amount.split(".");
  return exact(Number(whole + (fraction ?? "").padEnd(7, "0")));
}
export function open(a: Attempt) {
  return a.status === "reserved" || a.status === "unknown" || a.status === "sent";
}
export function current(b: Book) {
  requireThat(b.term, "term");
  return b.term;
}
