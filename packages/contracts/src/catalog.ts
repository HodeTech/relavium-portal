import { z } from "zod";
export const modelId = z.string().regex(/^[a-z][a-z0-9-]{0,47}$/);
export const label = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9 .-]{0,63}$/);
const tokens = z.int().positive().max(10_000_000);
const definition = z.strictObject({
  id: modelId,
  family: modelId,
  developer: modelId,
  name: label,
  variant: modelId,
  context: tokens,
  output: tokens,
  tools: z.boolean(),
  reasoning: z.boolean(),
  cache: z.boolean(),
  media: z.boolean(),
  stream: z.boolean(),
  withdrawn: z.boolean(),
  evidence: modelId,
});
export const technical = definition.refine((m) => m.output <= m.context);
export const candidate = z
  .strictObject({
    schema: z.literal("relavium-offline-1"),
    provider: z.literal("relavium"),
    revision: z.int().positive(),
    models: z.array(technical).max(128),
  })
  .refine(({ models }) => new Set(models.map((m) => m.id)).size === models.length);
export type Candidate = z.infer<typeof candidate>;
export type Technical = z.infer<typeof technical>;

export const changeType = z.enum(["addition", "display", "behavior", "restriction", "withdrawal"]);
const diff = z.strictObject({
  id: modelId,
  kind: changeType,
  before: technical.nullable(),
  after: technical.nullable(),
});
export type Difference = z.infer<typeof diff>;
export const plan = z.enum(["free", "one", "plus", "pro", "ultra", "max"]);
export type Plan = z.infer<typeof plan>;
const three = z.array(modelId).length(3);
export const selection = z.strictObject({
  included: z.array(modelId).min(3).max(128),
  free: three,
  paid: three,
});
export type Selection = z.infer<typeof selection>;
const identity = {
  validUntil: z.int().positive(),
  release: z.int().positive(),
  version: z.int().positive(),
};
export const card = definition.omit({ withdrawn: true, evidence: true });
export type Card = z.infer<typeof card>;
export const inventory = z.strictObject({ ...identity, offers: z.array(card) });
export const accountInventory = z.strictObject({
  ...identity,
  plan,
  offers: z.array(
    card.extend({
      access: z.enum(["included", "extra"]),
      pick: z.enum(["speed", "everyday", "complex"]).nullable(),
    }),
  ),
  checked: z.int().positive(),
  fresh: z.boolean(),
});
export type AccountInventory = z.infer<typeof accountInventory>;
export const qualification = z.strictObject({
  model: modelId,
  deployment: modelId,
  family: modelId,
  owner: modelId,
  reason: modelId,
  at: z.int().positive(),
  host: modelId,
  developer: modelId,
  retest: z.int().positive(),
});
export const publication = z.strictObject({
  release: z.int().nonnegative(),
  checked: z.int().positive(),
  fresh: z.boolean(),
  policy: z.int().positive(),
  entries: z.array(qualification),
  eligible: z.array(modelId),
  economical: z.array(modelId),
  staged: selection.nullable(),
  canPromote: z.boolean(),
  waiting: z.boolean(),
  stagedPaid: z.array(modelId),
  activePaid: z.array(modelId),
  selected: selection.nullable(),
  restore: z.boolean(),
  rolledBack: z.boolean(),
  mismatch: z.array(modelId),
  compared: z.int().nonnegative(),
});
export const decision = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("stage"), selection }),
  z.strictObject({ kind: z.enum(["promote", "restore"]) }),
  z.strictObject({ kind: z.enum(["approve", "reject"]) }),
  z.strictObject({ kind: z.enum(["suspend", "resume"]), id: modelId }),
]);
export type Decision = z.infer<typeof decision>;
export const desk = z.strictObject({
  resource: z.uuid(),
  review: z.boolean(),
  publish: z.boolean(),
  version: z.int().positive(),
  source: z.int().positive(),
  approved: z.int().nonnegative(),
  recheck: z.boolean(),
  publication: publication.optional(),
  status: z.enum(["pending", "automatic", "approved", "rejected"]),
  checked: z.int().positive(),
  missed: z.int().nonnegative(),
  effective: z.int().positive(),
  changes: z.array(diff),
  suspended: z.array(modelId),
  withdrawn: z.array(modelId),
  models: z.array(technical),
  limits: z.array(technical),
});
export type Desk = z.infer<typeof desk>;
