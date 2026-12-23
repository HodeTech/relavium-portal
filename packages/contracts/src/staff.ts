import { z } from "zod";
import { decision, desk } from "./catalog.ts";
export const capability = z.enum([
  "catalog.review",
  "catalog.publish",
  "support",
  "payment.read",
  "refund",
  "correction",
  "goodwill",
  "subscription.edit",
  "plan.edit",
  "suspension",
  "campaign.expense",
  "report",
]);
export const reason = z.enum(["access-review", "case-review", "training"]);
const principal = z.string().regex(/^[a-z][a-z0-9-]{0,63}$/);
export const role = z.strictObject({
  id: z.uuid().toLowerCase(),
  label: z
    .string()
    .trim()
    .min(1)
    .max(48)
    .regex(/^[\p{L}\p{N} ._-]+$/u),
  permissions: z
    .array(capability)
    .max(capability.options.length)
    .refine((items) => new Set(items).size === items.length),
});
const assignment = {
  staff: principal,
  role: z.uuid().toLowerCase(),
  resource: z.uuid().toLowerCase(),
};
const change = {
  actor: principal,
  revision: z.int().positive().max(2147483647),
  operation: z.uuid().toLowerCase(),
  reason,
};
const amount = z.int().nonnegative();
export const costSums = z.strictObject({
  free: amount,
  subscription: amount,
  purchased: amount,
  promotion: amount,
  goodwill: amount,
});
export const pastAlerts = z.array(
  z.strictObject({ month: z.string().regex(/^\d{4}-\d{2}$/), parts: amount }),
);
export const cases = z.array(
  z.strictObject({
    scope: z.uuid().toLowerCase(),
    incident: z.uuid().toLowerCase(),
    label: z.string().optional(),
    atRisk: amount,
    pending: amount,
    evidence: z.array(principal).length(3),
  }),
);
const budget = z.strictObject({
  version: z.literal("portfolio-1"),
  start: amount,
  end: amount,
  asOf: amount,
  target: z.literal(12000000000),
  projected: amount,
  partsPerUSD: z.literal(24000000),
  sums: costSums,
  alert: z.enum(["normal", "approaching", "reached", "exceeded"]),
  incidents: cases,
  previous: pastAlerts,
});
export const staffAction = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("view") }),
  z.strictObject({
    action: z.literal("resolve"),
    decision: z.uuid().toLowerCase(),
    actor: principal,
    revision: z.int().positive(),
    scope: z.uuid().toLowerCase(),
    incident: z.uuid().toLowerCase(),
    reason: z.enum(["false-positive", "loop-stopped"]),
  }),
  z.strictObject({
    action: z.literal("catalog"),
    ...change,
    resource: z.uuid().toLowerCase(),
    version: z.int().positive().max(2147483647),
    source: z.int().positive().max(2147483647),
    decision,
  }),
  z.strictObject({ action: z.literal("signin") }),
  z.strictObject({ action: z.literal("signout") }),
  z.strictObject({ action: z.literal("save"), ...change, role }),
  z.strictObject({ action: z.literal("assign"), ...change, ...assignment, enabled: z.boolean() }),
  z.strictObject({
    action: z.literal("exercise"),
    ...change,
    resource: z.uuid().toLowerCase(),
    permission: capability,
  }),
]);
export const staffView = z.strictObject({
  budget: budget.optional(),
  catalog: desk.optional(),
  actor: principal,
  owner: z.boolean(),
  revision: z.int().positive().max(2147483647),
  expires: z.int().positive(),
  staff: z.array(z.strictObject({ id: principal, active: z.boolean() })),
  roles: z.array(role),
  assignments: z.array(z.strictObject(assignment)),
  resources: z.array(
    z.strictObject({
      id: z.uuid().toLowerCase(),
      label: z.string(),
      permissions: z.array(capability),
    }),
  ),
});
export type StaffView = z.infer<typeof staffView>;
const recorded = z.union([
  z.strictObject({ recorded: z.literal(true), outcome: z.literal("allowed") }),
  z.strictObject({ outcome: z.literal("allowed"), revision: z.int().positive().max(2147483647) }),
]);
export const staffReplies = {
  view: staffView,
  resolve: z.strictObject({ resolved: z.literal(true) }),
  signin: z.strictObject({ signedIn: z.literal(true) }),
  signout: z.strictObject({ signedOut: z.literal(true) }),
  catalog: recorded,
  save: recorded,
  exercise: recorded,
  assign: recorded,
} satisfies Record<z.infer<typeof staffAction>["action"], z.ZodType>;
export type StaffAction = z.infer<typeof staffAction>;
export type StaffChange = Extract<z.infer<typeof staffAction>, { operation: string }>;
