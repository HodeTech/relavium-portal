import { z } from "zod";
import { modelId } from "./catalog.ts";
import { planName } from "./limits.ts";
import { positive, ref } from "./service.ts";

// Private service boundary. The host sends intent and transient bytes separately.
// Only the trusted device service resolves an owner, model binding and tariff.
const count = z.int().nonnegative().max(10000000);
const revision = z.int().positive();
export const jobClass = z.enum(["chat", "agent", "subagent", "workflow", "background"]);
export const measures = z.strictObject({
  input: count,
  output: count,
  reasoning: count,
  cacheRead: count,
  cacheWrite: count,
  tool: count,
  media: count,
});
export type Measures = z.infer<typeof measures>;
export const intent = z
  .strictObject({
    protocol: z.literal("gateway-1"),
    scope: z.uuid().toLowerCase(),
    plan: planName,
    operation: ref,
    series: ref,
    kind: jobClass,
    release: revision,
    version: revision,
    policy: revision,
    offer: modelId,
    access: z.enum(["included", "extra"]),
    alternatives: z.array(modelId).max(16),
    maxUSD: positive.nullable(),
    region: z.enum(["eu", "us"]),
    deadline: revision,
    cache: z.enum(["off", "5m"]).default("off"),
    format: z.enum(["text", "stream", "image"]),
    output: count.positive(),
    reasoning: count,
    tool: count,
  })
  .refine((r) => new Set([r.offer, ...r.alternatives]).size === r.alternatives.length + 1);
export type Intent = z.infer<typeof intent>;
export const pinned = z.strictObject({
  request: intent,
  country: z.string().regex(/^[A-Z]{2}$/),
  data: z.enum(["general", "eu", "regulated"]),
  term: ref,
  input: count.positive(),
  until: revision,
});
export const address = z.strictObject({
  scope: z.uuid().toLowerCase(),
  operation: ref,
  attempt: ref,
});
export type Address = z.infer<typeof address>;
export const report = z.discriminatedUnion("state", [
  z.strictObject({
    state: z.literal("void"),
    proof: ref,
    reason: z.enum(["throttle", "auth", "unavailable"]),
  }),
  z
    .strictObject({
      state: z.literal("settled"),
      receipt: ref,
      actual: measures,
      outcome: z.enum(["success", "failure", "cancelled"]),
      safeFailure: ref.optional(),
    })
    .refine((x) => !x.safeFailure || x.outcome === "failure"),
]);
export type Report = z.infer<typeof report>;
export type View = Address & {
  model: string;
  format: Intent["format"];
  pending: boolean;
  included: boolean;
  customerTenths: number;
  usage?: Measures;
  state: "reserved" | "unknown" | "sent" | "void" | "cancelled" | "failure" | "success";
};
export type Ticket = Address & {
  host: string;
  region: Intent["region"];
  model: string;
  deployment: string;
  quota: number;
  until: number;
};
export type Admission = {
  ticket: Ticket;
  hold(): Promise<void>;
  arm(): Promise<boolean>;
  ready(): Promise<number | undefined>;
  abandon(): Promise<void>;
  sent(): Promise<void>;
};
export type Authority = {
  prepare(
    token: string,
    request: Intent,
    input: number,
    attempt: string,
    until: number,
    previous: string | null,
  ): Promise<Admission>;
  status(token: string, id: Address): Promise<View>;
  recover(token: string, id: Omit<Address, "attempt">): Promise<View>;
  record(id: Address, result: Report): Promise<void>;
};
