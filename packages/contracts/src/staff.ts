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
  id: z.uuid(),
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
const assignment = { staff: principal, role: z.uuid(), resource: z.uuid() };
const change = { actor: principal, revision: z.int().positive(), operation: z.uuid(), reason };
export const staffAction = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("view") }),
  z.strictObject({
    action: z.literal("catalog"),
    ...change,
    resource: z.uuid(),
    version: z.int().positive(),
    source: z.int().positive(),
    decision,
  }),
  z.strictObject({ action: z.literal("signin") }),
  z.strictObject({ action: z.literal("signout") }),
  z.strictObject({ action: z.literal("save"), ...change, role }),
  z.strictObject({ action: z.literal("assign"), ...change, ...assignment, enabled: z.boolean() }),
  z.strictObject({
    action: z.literal("exercise"),
    ...change,
    resource: z.uuid(),
    permission: capability,
  }),
]);
export const staffView = z.strictObject({
  catalog: desk.optional(),
  actor: principal,
  owner: z.boolean(),
  revision: z.int().positive(),
  expires: z.int().positive(),
  staff: z.array(z.strictObject({ id: principal, active: z.boolean() })),
  roles: z.array(role),
  assignments: z.array(z.strictObject(assignment)),
  resources: z.array(
    z.strictObject({ id: z.uuid(), label: z.string(), permissions: z.array(capability) }),
  ),
});
export type StaffView = z.infer<typeof staffView>;
const recorded = z.union([
  z.strictObject({ recorded: z.literal(true), outcome: z.literal("allowed") }),
  z.strictObject({ outcome: z.literal("allowed"), revision: z.int().positive() }),
]);
export const staffReplies = {
  view: staffView,
  signin: z.strictObject({ signedIn: z.literal(true) }),
  signout: z.strictObject({ signedOut: z.literal(true) }),
  catalog: recorded,
  save: recorded,
  exercise: recorded,
  assign: recorded,
} satisfies Record<z.infer<typeof staffAction>["action"], z.ZodType>;
export type StaffAction = z.infer<typeof staffAction>;
export type StaffChange = Extract<z.infer<typeof staffAction>, { operation: string }>;
