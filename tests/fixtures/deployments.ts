import { policy, type Route } from "../../apps/api/src/publication/qualification.ts";
import { verifiedSource } from "../../apps/api/src/publication/source.ts";
import { row } from "./catalog.ts";
import { syntheticRate } from "./rates.ts";

export const selection = {
  included: ["haiku", "luna", "terra"],
  free: ["haiku", "luna", "terra"],
  paid: ["luna", "sonnet", "opus"],
};
export const instant = Date.UTC(2026, 11, 22);
export function deployments() {
  const routes: Route[] = [];
  for (const rev of [11, 13, 15]) {
    const verified = verifiedSource(row(rev));
    if (!verified) throw new Error("unverified");
    for (const model of verified.source.models) {
      if (routes.some((r) => r.model.id === model.id && r.model.context === model.context))
        continue;
      routes.push({
        id: `demo-${model.id}-${rev}`,
        model,
        region: "eu",
        account: "pilot",
        tier: "fixture",
        host: "example-host",
        owner: "operator",
        proof: "synthetic",
        at: Date.UTC(2026, 0, 1),
        until: Date.UTC(2036, 0, 1),
        primary: true,
        economical: selection.included.includes(model.id),
        rates: [syntheticRate()],
        data: ["eu", "general"],
        checks: {
          metered: true,
          pilot: true,
          commercial: true,
          residency: true,
          retention: true,
          disclosure: true,
          noTraining: true,
          dpa: true,
          subprocessors: true,
          accounting: true,
          features: true,
          pricing: true,
          quota: 10,
          approved: true,
          cacheMeasured: true,
        },
      });
    }
  }
  const first = routes[0];
  if (!first) throw new Error("empty");
  routes.push(
    {
      ...first,
      id: "cheaper",
      primary: false,
      host: "alternate",
      checks: { ...first.checks, commercial: false },
    },
    {
      ...first,
      id: "deepseek",
      model: { ...first.model, family: "deepseek", developer: "deepseek", id: "deepseek" },
      data: ["general", "regulated", "eu"],
    },
  );
  return policy.parse({
    revision: 1,
    owner: "operator",
    at: Date.UTC(2026, 0, 1),
    retest: Date.UTC(2036, 0, 1),
    routes,
  });
}
