import { z } from "zod";
export const modelId = z.string().regex(/^[a-z][a-z0-9-]{0,47}$/);
export const label = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9 .-]{0,63}$/);
const tokens = z.int().positive().max(10_000_000);
export const technical = z
  .strictObject({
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
  })
  .refine((m) => m.output <= m.context);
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
export const decision = z.discriminatedUnion("kind", [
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
