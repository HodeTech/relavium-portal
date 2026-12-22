import { z } from "zod";

// Exact integer micro-USD per unit. No customer tariff is chosen by this exercise.
const unit = z.int().positive().max(10_000);
const dimensions = z.strictObject({
  input: unit,
  output: unit,
  reasoning: unit,
  cacheRead: unit,
  cacheWrite: unit,
  tool: unit,
  media: unit,
});
export const tariff = z
  .strictObject({
    revision: z.int().positive(),
    region: z.enum(["eu", "us"]),
    starts: z.int().positive(),
    ends: z.int().positive(),
    threshold: z.int().positive(),
    provider: dimensions,
    longContext: dimensions,
    reference: dimensions,
    allowance: unit.max(100),
    deduction: unit.max(100),
  })
  .refine((t) => t.starts < t.ends);
export type Tariff = z.infer<typeof tariff>;
const count = z.int().nonnegative().max(10_000_000);
export const usage = z.strictObject({
  input: count,
  output: count,
  reasoning: count,
  cacheRead: count,
  cacheWrite: count,
  tool: count,
  media: count,
});
export function basis(rates: Tariff[], region: string, at: number) {
  const definitions = z.array(tariff).safeParse(rates);
  if (
    !definitions.success ||
    new Set(definitions.data.map((r) => [r.region, r.revision].join("/"))).size !== rates.length
  )
    return;
  const matches = definitions.data.filter(
    (r) => r.region === region && r.starts <= at && at < r.ends,
  );
  if (matches.length !== 1 || !Number.isSafeInteger(at)) return;
  return matches[0];
}
export function quote(rate: Tariff, input: unknown) {
  const counts = usage.parse(input);
  const context = counts.input + counts.cacheRead + counts.cacheWrite;
  const cost = context > rate.threshold ? rate.longContext : rate.provider;
  const total = (prices: z.infer<typeof dimensions>) =>
    usage.keyof().options.reduce((sum, key) => sum + counts[key] * prices[key], 0);
  return {
    unit: "microUSD",
    revision: rate.revision,
    region: rate.region,
    provider: total(cost),
    reference: total(rate.reference),
    allowance: total(cost) * rate.allowance,
    deduction: total(cost) * rate.deduction,
  };
}
