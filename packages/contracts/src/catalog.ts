import { z } from "zod";
export const modelId = z.string().regex(/^[a-z][a-z0-9-]{0,47}$/);
export const label = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9 .-]{0,63}$/);
export const freshnessMs = 300_000;
export const picks = ["speed", "everyday", "complex"] as const;
export const issues = z.enum([
  "catalog",
  "portal",
  "cli",
  "gateway",
  "paid",
  "detail",
  "search",
  "families",
  "count",
  "missing",
  "unpublished",
  "stale",
  "unexpected",
]);
const revision = z.int().positive().max(2147483647);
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
    revision,
    models: z.array(technical).min(1).max(128),
  })
  .refine(({ models }) => new Set(models.map((m) => m.id)).size === models.length);
export type Candidate = z.infer<typeof candidate>;
export type Technical = z.infer<typeof technical>;

export const changeType = z.enum(["addition", "display", "behavior", "restriction", "withdrawal"]);
const diff = z
  .strictObject({
    id: modelId,
    kind: changeType,
    before: technical.nullable(),
    after: technical.nullable(),
  })
  .refine(({ id, before, after, kind }) => {
    if ((!before && !after) || (before && before.id !== id) || (after && after.id !== id))
      return false;
    if (!after || after.withdrawn) return kind === "withdrawal";
    if (!before || before.withdrawn) return kind === "addition";
    return kind !== "addition" && kind !== "withdrawal";
  });
export type Difference = z.infer<typeof diff>;
export const plan = z.enum(["free", "one", "plus", "pro", "ultra", "max"]);
export type Plan = z.infer<typeof plan>;
const distinct = (ids: string[]) => new Set(ids).size === ids.length;
const three = z.array(modelId).length(3).refine(distinct);
export const selection = z
  .strictObject({
    included: z.array(modelId).min(3).max(128).refine(distinct),
    free: three,
    paid: three,
  })
  .refine((s) => s.free.every((id) => s.included.includes(id)));
export type Selection = z.infer<typeof selection>;
export const admission = z.strictObject({
  offer: modelId,
  plan,
  input: tokens,
  output: tokens,
  funding: z.enum(["included", "extra"]),
  version: revision,
  release: revision,
});
const identity = {
  validUntil: z.int().positive(),
  release: z.int().positive(),
  version: z.int().positive(),
};
export const card = definition
  .omit({ withdrawn: true, evidence: true })
  .refine((m) => m.output <= m.context);
export type Card = z.infer<typeof card>;
export const inventory = z.strictObject({ ...identity, offers: z.array(card) });
export const accountInventory = z.strictObject({
  ...identity,
  plan,
  offers: z.array(
    card.safeExtend({
      access: z.enum(["included", "extra"]),
      pick: z.enum(picks).nullable(),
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
  evidence: z
    .strictObject({
      region: z.enum(["eu", "us"]),
      proof: modelId,
      primary: z.boolean(),
      economical: z.boolean(),
      rate: z.int().positive().nullable(),
    })
    .optional(),
  at: z.int().positive(),
  host: modelId,
  developer: modelId,
  retest: z.int().positive(),
});
export const publication = z.strictObject({
  observedAt: z.int().positive(),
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
  mismatch: z.array(issues),
  preflight: z.array(issues),
  validUntil: z.int().positive(),
  compared: z.int().nonnegative(),
});
export const decision = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("stage"), selection }),
  z.strictObject({ kind: z.enum(["promote", "restore", "discard"]) }),
  z.strictObject({ kind: z.enum(["approve", "reject"]) }),
  z.strictObject({ kind: z.enum(["suspend", "resume"]), id: modelId }),
]);
export type Decision = z.infer<typeof decision>;
export const desk = z.strictObject({
  resource: z.uuid(),
  review: z.boolean(),
  publish: z.boolean(),
  version: revision,
  source: revision,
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
