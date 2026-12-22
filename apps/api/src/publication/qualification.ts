import {
  type Candidate,
  modelId,
  type qualification,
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
const time = z.int().positive().max(8640000000000000);
export const route = z
  .strictObject({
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
    data: z
      .array(z.enum(["general", "eu", "regulated"]))
      .min(1)
      .max(3)
      .refine((items) => new Set(items).size === items.length),
  })
  .refine((r) => r.at < r.until);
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
function checkReason(checks: Route["checks"]) {
  if (!checks.quota) return "quota";
  for (const [key, valid] of Object.entries(checks)) {
    if (valid) continue;
    if (key === "noTraining") return "training";
    if (key === "cacheMeasured") return "cache";
    return key;
  }
}
function dataRestriction(r: Route, model: Technical, data: DataClass) {
  if (data === "unknown" || !r.data.includes(data) || (data === "eu" && r.region !== "eu"))
    return "locality";
  if (
    [model.family, model.developer, r.host].some(
      (id) => id === "deepseek" || id.startsWith("deepseek-"),
    ) &&
    data !== "general"
  )
    return "excluded";
}
export function disposition(r: Route, model: Technical | undefined, data: DataClass, now: number) {
  if (!model || model.withdrawn || !equivalent(model, r.model)) return "definition";
  if (!Number.isSafeInteger(now) || r.until <= now) return "expired";
  if (r.at > now) return "scheduled";
  const restriction = dataRestriction(r, model, data);
  if (restriction) return restriction;
  if (!model.stream) return "stream";
  const reason = checkReason(r.checks);
  if (reason) return reason;
  if (!basis(r.rates, r.region, now)) return "pricing";
  return r.primary ? "qualified" : "alternate";
}
function routeReason(p: Policy, r: Route, source: Candidate, now: number) {
  if (now < p.at) return "scheduled";
  if (now >= p.retest) return "expired";
  return disposition(
    r,
    source.models.find((m) => m.id === r.model.id),
    "eu",
    now,
  );
}
export function entries(p: Policy, source: Candidate, now: number) {
  const routes: z.infer<typeof qualification>[] = p.routes.map((r) => ({
    model: r.model.id,
    deployment: r.id,
    family: r.model.family,
    owner: r.owner,
    at: Math.max(r.at, p.at),
    evidence: {
      region: r.region,
      proof: r.proof,
      primary: r.primary,
      economical: r.economical,
      rate: basis(r.rates, r.region, now)?.revision ?? null,
    },
    retest: Math.min(r.until, p.retest),
    developer: r.model.developer,
    host: r.host,
    reason: routeReason(p, r, source, now),
  }));
  for (const entry of routes) {
    if (
      entry.reason === "qualified" &&
      routes.some(
        (other) =>
          other !== entry &&
          other.model === entry.model &&
          (other.reason === "qualified" || other.reason === "ambiguous"),
      )
    )
      entry.reason = "ambiguous";
  }
  for (const m of source.models)
    if (!routes.some((r) => r.model === m.id))
      routes.push({
        family: m.family,
        model: m.id,
        developer: m.developer,
        host: "unassigned",
        deployment: "unassigned",
        owner: p.owner,
        reason: "missing",
        at: p.at,
        retest: p.retest,
      });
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
