import {
  type Candidate,
  candidate,
  type Decision,
  type Difference,
  desk,
  modelId,
  type Technical,
} from "@portal/contracts/catalog";
import { z } from "zod";

import { bundle, policy, release } from "./qualification.ts";

const fields = ["tools", "reasoning", "cache", "media", "stream"] as const;
const cap = z.strictObject({
  id: modelId,
  context: z.int().positive().optional(),
  output: z.int().positive().optional(),
  disabled: z.array(z.enum(fields)),
});
export const state = z.strictObject({
  version: z.int().positive(),
  denied: z.array(modelId).default([]),
  deferred: z.int().positive().optional(),
  rules: policy.optional(),
  stage: bundle.optional(),
  active: release.optional(),
  previous: release.optional(),
  source: candidate,
  approved: candidate.nullable(),
  status: desk.shape.status,
  decision: z
    .strictObject({
      actor: z.string().max(64),
      rules: z.int().positive().optional(),
      policy: z.int().positive(),
      at: z.int().positive(),
    })
    .nullable(),
  changes: desk.shape.changes,
  suspended: z.array(modelId),
  withdrawn: z.array(modelId),
  limits: z.array(cap),
});
export type State = z.infer<typeof state>;
function classify(before: Technical | null, after: Technical | null): Difference["kind"] {
  if (!after || after.withdrawn) return "withdrawal";
  if (!before || before.withdrawn) return "addition";
  if (
    before.name.toLowerCase() === after.name.toLowerCase() &&
    before.name !== after.name &&
    JSON.stringify({ ...before, name: after.name }) === JSON.stringify(after)
  )
    return "display";
  if (
    after.context < before.context ||
    after.output < before.output ||
    fields.some((k) => before[k] && !after[k])
  )
    return "restriction";
  return "behavior";
}
export function differences(approved: Candidate | null, next: Candidate) {
  const previous = new Map(approved?.models.map((m) => [m.id, m]));
  const proposed = new Map(next.models.map((m) => [m.id, m]));
  const result: Difference[] = [];
  for (const id of new Set([...previous.keys(), ...proposed.keys()])) {
    const before = previous.get(id) ?? null,
      after = proposed.get(id) ?? null;
    if (JSON.stringify(before) !== JSON.stringify(after))
      result.push({ id, before, after, kind: classify(before, after) });
  }
  return result;
}
// A later proposal cannot lift a restriction on the active release.
export function constrain(before: Technical, limit: z.infer<typeof cap>) {
  const context = Math.min(before.context, limit.context ?? before.context);
  const model = {
    ...before,
    context,
    output: Math.min(context, before.output, limit.output ?? before.output),
  };
  for (const key of limit.disabled) model[key] = false;
  return model;
}
function retainedRestrictions(current: State | undefined, source: Candidate) {
  const withdrawn = new Set(current?.withdrawn);
  const limits = new Map(current?.limits.map((m) => [m.id, m]));
  for (const old of current?.source.models ?? [])
    if (!source.models.some((m) => m.id === old.id)) withdrawn.add(old.id);
  for (const model of source.models) {
    const previous = current?.source.models.find((m) => m.id === model.id);
    const old = limits.get(model.id);
    if (model.withdrawn) withdrawn.add(model.id);
    // The active binding already limits an unapproved increase. Retain actual
    // reductions separately so promotion cannot silently undo them.
    if (!previous) continue;
    const retained = { id: model.id, disabled: [] as z.infer<typeof cap>["disabled"], ...old };
    for (const key of ["context", "output"] as const)
      if (model[key] < previous[key])
        retained[key] = Math.min(model[key], old?.[key] ?? model[key]);
    retained.disabled = fields.filter(
      (key) => old?.disabled.includes(key) || (previous[key] && !model[key]),
    );
    if (retained.context || retained.output || retained.disabled.length)
      limits.set(model.id, retained);
  }
  return { withdrawn, limits };
}
export function receive(current: State | undefined, source: Candidate, policy: number): State {
  const approved = current?.approved ?? null;
  const changes = differences(approved, source);
  const { withdrawn, limits } = retainedRestrictions(current, source);
  const automatic =
    current?.decision?.policy === policy &&
    current.decision.rules === current.rules?.revision &&
    (current.status === "approved" || current.status === "automatic") &&
    source.models.every((model) => {
      const cap = limits.get(model.id);
      return !cap || JSON.stringify(constrain(model, cap)) === JSON.stringify(model);
    }) &&
    changes.length > 0 &&
    changes.every((d) => d.kind === "display");
  return {
    ...current,
    version: (current?.version ?? 0) + 1,
    denied: current?.denied ?? [],
    deferred: undefined,
    source,
    stage: undefined,
    approved: automatic ? source : approved,
    decision: current?.decision ?? null,
    status: automatic ? "automatic" : "pending",
    changes,
    suspended: current?.suspended ?? [],
    withdrawn: [...withdrawn],
    limits: [...limits.values()],
  };
}
export function pending(current: State, policy: number) {
  return (
    current.status === "pending" ||
    (current.status !== "rejected" &&
      (current.decision?.policy !== policy || current.decision?.rules !== current.rules?.revision))
  );
}
export function review(
  current: State,
  action: Decision,
  actor: string,
  policy: number,
  at: number,
): State | undefined {
  const next = { ...current, stage: undefined, version: current.version + 1 };
  if (action.kind === "approve" || action.kind === "reject") {
    if (!pending(current, policy)) return;
    next.deferred = undefined;
    if (action.kind === "reject") return { ...next, status: "rejected" };
    return {
      ...next,
      status: "approved",
      approved: current.source,
      decision: { actor, policy, at, rules: current.rules?.revision },
    };
  }
  if (
    !("id" in action) ||
    !current.source.models.some((m) => m.id === action.id) ||
    current.withdrawn.includes(action.id)
  )
    return;
  const suspended = new Set(current.suspended);
  if ((action.kind === "suspend") !== suspended.has(action.id)) {
    if (action.kind === "suspend") suspended.add(action.id);
    else suspended.delete(action.id);
    return { ...next, suspended: [...suspended] };
  }
}
