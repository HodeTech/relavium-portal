import { z } from "zod";
import { campaignAction, campaignReply, principal, reason } from "./campaign-desk.ts";

export * from "./campaign-desk.ts";

import { decision, desk } from "./catalog.ts";
import { operationsMail } from "./mail.ts";
import { manage, manageReply } from "./management.ts";

export { operationsMail } from "./mail.ts";

import { timeline, timelineReply } from "./operations.ts";
import { inboxAction, inboxReply } from "./support.ts";

export * from "./management.ts";
export * from "./operations.ts";

import { planName } from "./limits.ts";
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
  "campaign.edit",
  "campaign.publish",
  "campaign.expense",
  "report",
]);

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
const uuid = z.uuid().toLowerCase();
const amountUSD = z
  .string()
  .regex(/^(0|[1-9]\d{0,6})\.\d{6}$/)
  .refine((x) => Number(x) > 0);
const finance = z.strictObject({
  action: z.literal("finance"),
  why: reason,
  actor: principal,
  revision: z.int().positive(),
  resource: uuid,
  decisionId: uuid,
  task: z.discriminatedUnion("kind", [
    z.strictObject({
      kind: z.literal("inspect"),
      order: uuid,
      includeClosed: z.literal(true).optional(),
    }),
    z.strictObject({
      kind: z.literal("dismiss"),
      order: uuid,
      reference: uuid,
      evidence: uuid,
      reason: z.literal("not-effective"),
    }),
    z.strictObject({
      kind: z.literal("refund"),
      order: uuid,
      amount,
      expected: amount.positive(),
      reason: z.enum(["eligible", "ineligible"]),
    }),
    z.strictObject({
      kind: z.literal("goodwill"),
      amountUSD,
      validDays: amount.positive().max(3650).optional(),
      reference: uuid,
      reason: z.literal("service-recovery"),
    }),
    z.strictObject({
      kind: z.literal("correction"),
      amountUSD: z
        .string()
        .regex(/^(0|[1-9]\d{0,6})\.\d{6,7}$/)
        .refine((x) => Number(x) > 0),
      reference: uuid,
      reason: z.literal("meter-error"),
    }),
  ]),
});
export type Finance = z.infer<typeof finance>;
export const financeReply = z.union([
  z.strictObject({
    order: uuid,
    closed: z.enum(["withdrawn", "denied", "approved", "submitted", "failed", "posted"]),
  }),
  z.strictObject({ recorded: z.literal(true) }),
  z.strictObject({
    order: uuid,
    amount,
    expected: amount.positive(),
    filed: amount.positive(),
    blocked: z.boolean(),
    waiting: z.boolean(),
    plan: planName,
    restoredPlan: planName,
    subscription: z.boolean(),
  }),
]);
const receipt = {
  actor: principal,
  resource: uuid,
  kind: z.enum(["refund", "goodwill", "correction"]),
  decisionId: uuid,
};
const financeStatus = z.strictObject({
  action: z.literal("finance-status"),
  revision: change.revision,
  ...receipt,
});
export type FinanceStatus = z.infer<typeof financeStatus>;
export const financeStatusReply = z.strictObject({
  ...receipt,
  state: z.enum(["recorded", "refused", "unknown"]),
});
export const staffAction = z.discriminatedUnion("action", [
  financeStatus,
  campaignAction,
  finance,
  manage,
  inboxAction,
  timeline,
  z.strictObject({
    action: z.literal("mail-summary"),
    actor: principal,
    revision: z.int().positive(),
  }),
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
  finance: z.array(uuid).optional(),
  queue: z
    .array(
      z.strictObject({
        resource: uuid,
        open: amount,
        waiting: amount,
        assigned: amount,
        updated: amount,
      }),
    )
    .optional(),
  accounts: z.array(uuid).optional(),
  planResource: uuid.optional(),
  campaignResource: uuid.optional(),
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
  campaign: campaignReply,
  finance: financeReply,
  "finance-status": financeStatusReply,
  manage: manageReply,
  timeline: timelineReply,
  "mail-summary": operationsMail,
  inbox: inboxReply,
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
