import { z } from "zod";
import { campaignReportSchema, terms } from "./campaigns.ts";

const o = z.strictObject;
const uuid = z.uuid().toLowerCase();
const positive = z.int().positive().max(2147483647);
const state = z.enum(["draft", "live", "closed"]);
const target = { id: uuid, expected: positive };
export const expenseReference = uuid;
export const expenseKind = z.enum(["advertising", "sponsorship", "partner"]);
export const campaignAction = o({
  action: z.literal("campaign"),
  actor: z.string().regex(/^[a-z][a-z0-9-]{0,63}$/),
  revision: positive,
  resource: uuid,
  reason: z.enum(["case-review", "access-review", "training"]),
  decisionId: uuid,
  task: z.discriminatedUnion("kind", [
    o({ kind: z.literal("list"), after: uuid.optional() }),
    o({ kind: z.literal("review"), ...target }),
    o({ kind: z.literal("draft"), id: uuid, expected: z.int().min(0).max(2147483647), terms }),
    o({
      kind: z.literal("publish"),
      ...target,
      review: uuid,
      contribution: z.int().nullable(),
      acknowledge: z.boolean(),
    }),
    o({ kind: z.literal("close"), ...target }),
    o({
      kind: z.literal("expense"),
      ...target,
      reference: expenseReference,
      category: expenseKind,
      cents: positive,
    }),
    o({
      kind: z.literal("report"),
      ids: z
        .array(uuid)
        .min(1)
        .max(20)
        .refine((ids) => new Set(ids).size === ids.length),
    }),
  ]),
});
const summary = o({ id: uuid, revision: positive, state, code: z.string().optional() });
const entry = summary.extend({ terms });
export const campaignReply = o({
  actor: campaignAction.shape.actor,
  resource: uuid,
  decisionId: uuid,
  result: z.discriminatedUnion("kind", [
    o({ kind: z.literal("list"), items: z.array(summary).max(20), next: uuid.nullable() }),
    o({ kind: z.literal("review"), entry }),
    o({ kind: z.literal("recorded"), id: uuid, revision: positive }),
    o({ kind: z.literal("report"), report: campaignReportSchema }),
  ]),
});
export type CampaignAction = z.infer<typeof campaignAction>;
export type CampaignReply = z.infer<typeof campaignReply>;
export type CampaignEntry = z.infer<typeof entry>;
