import { z } from "zod";
import { modelId } from "./catalog.ts";
import { planName } from "./limits.ts";
import { positive, ref } from "./service.ts";

// Private service boundary. The host sends intent and transient bytes separately.
// Only the trusted device service resolves an owner, model binding and tariff.
const count = z.int().nonnegative().max(10000000);
const revision = z.int().positive();
export const gatewayTime = revision.max(4_000_000_000_000);
export const gatewayMoney = positive.refine((x) => x.length <= 14);
export const jobClass = z.enum(["chat", "agent", "subagent", "workflow", "background"]);
// Disjoint metered units. Adapters subtract cached input and hidden reasoning
// from inclusive totals before reporting ordinary input and visible output.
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
    maxUSD: gatewayMoney.nullable(),
    region: z.enum(["eu", "us"]),
    deadline: gatewayTime,
    cache: z.enum(["off", "5m"]).default("off"),
    format: z.enum(["text", "stream", "image"]),
    output: count.positive(),
    reasoning: count,
    tool: count,
  })
  .refine((r) => r.format !== "image" || (r.output <= 4 && !r.reasoning && !r.tool))
  .refine((r) => r.cache === "off" || (r.kind === "chat" && r.format !== "image"))
  .refine((r) => new Set([r.offer, ...r.alternatives]).size === r.alternatives.length + 1);
export type Intent = z.infer<typeof intent>;
export const pinned = z.strictObject({
  request: intent,
  country: z.string().regex(/^[A-Z]{2}$/),
  data: z.enum(["general", "eu", "regulated"]),
  term: ref,
  input: count.positive(),
  until: gatewayTime,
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
export const transfer = z.enum(["delivered", "interrupted", "timeout"]);
export type Transfer = z.infer<typeof transfer>;
export const hostView = address
  .extend({
    model: modelId,
    format: intent.shape.format,
    pending: z.boolean(),
    included: z.boolean(),
    customerTenths: z.int().nonnegative(),
    usage: measures.optional(),
    delivery: transfer.optional(),
    state: z.enum(["reserved", "unknown", "sent", "void", "cancelled", "failure", "success"]),
  })
  .refine((v) => v.pending === ["reserved", "unknown", "sent"].includes(v.state));
export type View = z.infer<typeof hostView>;
export const termCapacity = z
  .tuple([z.int().positive().max(1000), z.int().positive().max(1000)])
  .refine(([normal, peak]) => normal <= peak);
export const ticket = address.extend({
  capacity: termCapacity.optional(),
  host: modelId,
  region: intent.shape.region,
  model: modelId,
  deployment: modelId,
  quota: revision,
  until: gatewayTime,
});
export type Ticket = z.infer<typeof ticket>;
export type Admission = {
  ticket: Ticket;
  hold(): Promise<void>;
  arm(): Promise<boolean>;
  start(launch: (at: number) => boolean): Promise<void>;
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
  withStatus(token: string, id: Address, act: (view: View) => void): Promise<void>;
  mediaDelivered(id: Address, receipt: string): Promise<void>;
  record(id: Address, result: Report, delivery?: Transfer): Promise<void>;
};
