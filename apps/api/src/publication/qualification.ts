import {
  type Candidate,
  modelId,
  selection,
  type Technical,
  technical,
} from "@portal/contracts/catalog";
import { z } from "zod";
import { basis, tariff } from "./rates.ts";

export const families = [
  "gpt",
  "claude",
  "gemini",
  "deepseek",
  "kimi",
  "glm",
  "qwen",
  "grok",
  "minimax",
  "muse",
  "nemotron",
  "subq",
  "future",
];
const checks = z.strictObject({
  metered: z.boolean(),
  pilot: z.boolean(),
  commercial: z.boolean(),
  residency: z.boolean(),
  retention: z.boolean(),
  disclosure: z.boolean(),
  noTraining: z.boolean(),
  dpa: z.boolean(),
  subprocessors: z.boolean(),
  accounting: z.boolean(),
  features: z.boolean(),
  pricing: z.boolean(),
  quota: z.int().nonnegative(),
  approved: z.boolean(),
  cacheMeasured: z.boolean(),
});
const time = z.int().positive();
export const route = z.strictObject({
  id: modelId,
  host: modelId,
  region: z.enum(["eu", "us"]),
  model: technical,
  tier: modelId,
  account: modelId,
  owner: modelId,
  proof: modelId,
  at: time,
  until: time,
  checks,
  rates: z.array(tariff).max(16),
  primary: z.boolean(),
  economical: z.boolean(),
  data: z.array(z.enum(["general", "eu", "regulated"])).min(1),
});
export type Route = z.infer<typeof route>;
export const policy = z
  .strictObject({
    revision: time,
    at: time,
    owner: modelId,
    retest: time,
    routes: z.array(route).max(256),
  })
  .refine((p) => p.at < p.retest && new Set(p.routes.map((r) => r.id)).size === p.routes.length);
export type Policy = z.infer<typeof policy>;
export const bundle = z.strictObject({
  source: time,
  policy: time,
  staff: time,
  selection,
  bindings: z.array(z.strictObject({ model: technical, route, rate: tariff })),
  restore: z.boolean(),
});
export const release = bundle.extend({ release: time, at: time });
export type Release = z.infer<typeof release>;
export type DataClass = "eu" | "regulated" | "general" | "unknown";
export function equivalent(a: Technical, b: Technical) {
  return JSON.stringify({ ...a, name: b.name }) === JSON.stringify(b);
}
export function disposition(r: Route, model: Technical | undefined, data: DataClass, now: number) {
  if (!model || model.withdrawn || !equivalent(model, r.model)) return "definition";
  if (!Number.isSafeInteger(now) || r.at > now || r.until <= now) return "expired";
  if (data === "unknown" || !r.data.includes(data) || (data === "eu" && r.region !== "eu"))
    return "locality";
  if ([model.family, model.developer, r.host].includes("deepseek") && data !== "general")
    return "excluded";
  if (!model.stream) return "stream";
  if (!r.checks.quota) return "quota";
  for (const [key, valid] of Object.entries(r.checks))
    if (!valid) return key === "noTraining" ? "training" : key === "cacheMeasured" ? "cache" : key;
  if (!basis(r.rates, r.region, now)) return "pricing";
  return "qualified";
}
export function entries(p: Policy, source: Candidate, now: number) {
  const routes: Array<{
    model: string;
    deployment: string;
    family: string;
    owner: string;
    at: number;
    retest: number;
    developer: string;
    host: string;
    reason: string;
  }> = p.routes.map((r) => ({
    model: r.model.id,
    deployment: r.id,
    family: r.model.family,
    owner: r.owner,
    at: r.at,
    retest: Math.min(r.until, p.retest),
    developer: r.model.developer,
    host: r.host,
    reason:
      now < p.at || now >= p.retest
        ? "expired"
        : disposition(
            r,
            source.models.find((m) => m.id === r.model.id),
            "eu",
            now,
          ),
  }));
  for (const family of new Set([...families, ...source.models.map((m) => m.family)])) {
    if (!routes.some((r) => r.family === family))
      routes.push({
        model: "unassigned",
        deployment: "unassigned",
        family,
        owner: p.owner,
        at: p.at,
        retest: p.retest,
        developer: "unknown",
        host: "unassigned",
        reason: "missing",
      });
  }
  return routes;
}
export function bind(p: Policy, models: Technical[], now: number, data: DataClass = "eu") {
  if (p.at > now || p.retest <= now) return [];
  return models.flatMap((model) => {
    const candidates = p.routes.filter(
      (r) =>
        r.primary && r.model.id === model.id && disposition(r, model, data, now) === "qualified",
    );
    const deployment = candidates[0];
    if (!deployment || candidates.length !== 1) return [];
    const rate = basis(deployment.rates, deployment.region, now);
    return rate ? [{ model, route: deployment, rate }] : [];
  });
}
