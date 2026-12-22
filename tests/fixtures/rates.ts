import { tariff } from "../../apps/api/src/publication/rates.ts";
export function syntheticRate(revision = 1, starts = 1, ends = 4_000_000_000_000) {
  const provider = {
    input: revision,
    output: 3,
    reasoning: 2,
    cacheRead: 1,
    cacheWrite: 2,
    tool: 5,
    media: 6,
  };
  return tariff.parse({
    revision,
    region: "eu",
    starts,
    ends,
    threshold: 128000,
    provider,
    longContext: { ...provider, input: 4 },
    reference: { ...provider, input: 6 },
    allowance: 1,
    deduction: 2,
  });
}
