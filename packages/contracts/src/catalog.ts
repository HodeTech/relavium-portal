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
