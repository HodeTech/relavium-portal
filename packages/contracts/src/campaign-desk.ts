import { z } from "zod";
import { campaignReportSchema, monthlyPrices, terms } from "./campaigns.ts";

const o = z.strictObject;
const uuid = z.uuid().toLowerCase();
const positive = z.int().positive().max(2147483647);
const state = z.enum(["draft", "live", "closed"]);
const selection = z
  .array(uuid)
  .min(1)
  .max(20)
  .refine((ids) => new Set(ids).size === ids.length);
const target = { id: uuid, expected: positive };
const advancing = { id: uuid, expected: positive.max(2147483646) };
export const expenseReference = uuid;
export const expenseKind = z.enum(["advertising", "sponsorship", "partner"]);
export const reason = z.enum(["access-review", "case-review", "training"]);
export const principal = z.string().regex(/^[a-z][a-z0-9-]{0,63}$/);
export const campaignAction = o({
  action: z.literal("campaign"),
  actor: principal,
  revision: positive,
  resource: uuid,
  reason,
  decisionId: uuid,
  task: z.discriminatedUnion("kind", [
    o({ kind: z.literal("list"), after: uuid.optional() }),
    o({ kind: z.literal("review"), ...target }),
    o({ kind: z.literal("draft"), id: uuid, expected: z.int().min(0).max(2147483646), terms }),
    o({
      kind: z.literal("publish"),
      ...advancing,
      review: uuid,
      // Only the projection uses half-cents. Actual discounts remain whole cents.
      contribution: z.number().multipleOf(0.5).min(-1000000).max(1000000).nullable(),
      acknowledge: z.boolean(),
    }),
    o({ kind: z.literal("close"), ...advancing }),
    o({
      kind: z.literal("expense"),
      ...target,
      reference: expenseReference,
      category: expenseKind,
      cents: positive,
    }),
    o({
      kind: z.literal("report"),
      ids: selection,
    }),
  ]),
});
const summary = o({ id: uuid, revision: positive, state, code: z.string().optional() });
const entry = summary.extend({
  terms,
  previous: terms.optional(),
  monthlyPrices,
  pausedPlans: z.array(monthlyPrices.keyType).max(5).optional(),
});
export const campaignReply = o({
  actor: campaignAction.shape.actor,
  resource: uuid,
  decisionId: uuid,
  result: z.discriminatedUnion("kind", [
    o({
      kind: z.literal("list"),
      items: z.array(summary).max(20),
      monthlyPrices: monthlyPrices.optional(),
      next: uuid.nullable(),
    }),
    o({ kind: z.literal("review"), entry }),
    o({ kind: z.literal("recorded"), id: uuid, revision: positive }),
    o({ kind: z.literal("report"), ids: selection, report: campaignReportSchema }),
  ]),
});
export type CampaignAction = z.infer<typeof campaignAction>;
export type CampaignReply = z.infer<typeof campaignReply>;
export type CampaignEntry = z.infer<typeof entry>;
