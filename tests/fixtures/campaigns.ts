import type postgres from "postgres";
import { type Terms, terms } from "../../packages/contracts/src/campaigns.ts";

export const discount = { kind: "discount", plan: "Plus", cents: 400 } as const;
export const credit = { kind: "grant", cents: 500, days: 30 } as const;
export async function campaign(root: postgres.Sql, code: string, changes: Partial<Terms> = {}) {
  const value = terms.parse({
    code,
    format: "shared",
    distribution: "portal",
    audience: { kind: "all" },
    starts: Date.UTC(2020, 0, 1),
    ends: Date.UTC(2040, 0, 1),
    combine: true,
    count: 100,
    budget: 50000,
    perAccount: 1,
    benefit: credit,
    ...changes,
  });
  const id = crypto.randomUUID();
  await root`insert into campaigns.revision values(${id},1,${root.json(value)},'live')`;
  return id;
}
export async function browserCampaigns(root: postgres.Sql) {
  await campaign(root, "PLUS4", {
    benefit: { ...discount, alternatives: [{ plan: "Pro", cents: 1000 }] },
  });
  await campaign(root, "CREDIT5");
}
