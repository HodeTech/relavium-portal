import {
  accountInventory,
  admission,
  card,
  type Decision,
  freshnessMs,
  inventory,
  type Plan,
  picks as ranks,
  type Selection,
  selection,
  type Technical,
} from "@portal/contracts/catalog";
import { bind, bundle, type DataClass, entries } from "./qualification.ts";

import { constrain, pending, type State } from "./review.ts";
export const fresh = (checked: number, now: number) =>
  Number.isSafeInteger(now) &&
  Number.isSafeInteger(checked) &&
  checked > 0 &&
  checked <= now &&
  now - checked < freshnessMs;
function available(s: State, m: Technical) {
  return !s.withdrawn.includes(m.id) && !s.suspended.includes(m.id) && !m.withdrawn;
}
function eligible(s: State, at: number) {
  return s.rules
    ? bind(
        s.rules,
        s.source.models.filter((m) => restricted(s, m)?.stream),
        at,
      )
    : [];
}
function prepare(s: State, staff: number, at: number, picks: Selection, restore: boolean) {
  if (
    !selection.safeParse(picks).success ||
    !s.rules ||
    !s.decision ||
    s.approved?.revision !== s.source.revision ||
    s.status === "rejected" ||
    pending(s, staff)
  )
    return;
  const bindings = eligible(s, at);
  const byId = new Map(bindings.map((b) => [b.model.id, b]));
  if (picks.included.some((id) => !byId.get(id)?.route.economical)) return;
  if (new Set(picks.included.map((id) => byId.get(id)?.model.developer)).size < 2) return;
  for (const audience of ["free", "paid"] as const) {
    const ids = picks[audience];
    if (ids.some((id) => !byId.has(id) || (audience === "free" && !picks.included.includes(id))))
      return;
    if (new Set(ids.map((id) => byId.get(id)?.model.variant)).size !== 3) return;
  }
  return bundle.parse({
    source: s.source.revision,
    policy: s.rules.revision,
    staff,
    bindings,
    selection: picks,
    restore,
  });
}
function activate(s: State, next: NonNullable<State["stage"]>, at: number): State {
  return {
    ...s,
    version: s.version + 1,
    stage: undefined,
    previous: s.active,
    denied: [],
    deferred: undefined,
    active: { ...next, release: (s.active?.release ?? 0) + 1, at },
    // Retained caps apply to every live read. Keep exact approved definitions for route matching.
    limits: s.limits,
  };
}
export function publish(
  s: State,
  command: Decision,
  staff: number,
  checked: number,
  at: number,
): State | undefined {
  if (command.kind === "discard")
    return s.stage ? { ...s, stage: undefined, version: s.version + 1 } : undefined;
  if (!fresh(checked, at) || s.deferred) return;
  if (command.kind === "promote") {
    if (!s.stage) return;
    const current = prepare(s, staff, at, s.stage.selection, s.stage.restore);
    if (!current || JSON.stringify(s.stage) !== JSON.stringify(current)) return;
    return activate(s, current, at);
  }
  if (command.kind !== "restore" && command.kind !== "stage") return;
  const picks = command.kind === "stage" ? command.selection : s.previous?.selection;
  if (!picks) return;
  const stage = prepare(s, staff, at, picks, command.kind === "restore");
  if (stage) return { ...s, stage, version: s.version + 1 };
}
// A correction cannot smuggle a different route, rate or audience into a release.
export function correct(
  old: State | undefined,
  next: State,
  staff: number,
  at: number,
  verified = true,
): State {
  const active = old?.active;
  if (next.status !== "automatic" || !active) return next;
  // Never rebuild the eligible set or clear holds for a name-only change.
  const fallback: State = {
    ...next,
    approved: old.approved,
    status: "pending",
    deferred: undefined,
  };
  if (
    (old.deferred ?? old.approved?.revision) !== active.source ||
    active.staff !== staff ||
    active.policy !== next.rules?.revision ||
    pending(next, staff) ||
    next.stage
  )
    return fallback;
  if (!verified) return { ...next, deferred: active.source };
  const names = new Map(next.source.models.map((m) => [m.id, m.name]));
  const bindings = active.bindings.map((b) => ({
    ...b,
    model: { ...b.model, name: names.get(b.model.id) ?? b.model.name },
  }));
  return {
    ...next,
    // A name correction preserves the last operator-selected rollback target.
    deferred: undefined,
    active: {
      ...active,
      bindings,
      at,
      source: next.source.revision,
      restore: false,
      release: active.release + 1,
    },
  };
}
function restricted(s: State, m: Technical) {
  const limit = s.limits.find((item) => item.id === m.id);
  if (!available(s, m)) return;
  return limit ? constrain(m, limit) : m;
}
export function live(s: State, now: number, data: DataClass = "eu") {
  const p = s.rules,
    active = s.active;
  if (!active || !p || p.at > now || now >= p.retest || now < active.at) return [];
  return active.bindings.flatMap((b) => {
    if (s.denied.includes(b.model.id)) return [];
    const model = restricted(s, b.model);
    const [binding] = bind(p, [b.model], now, data);
    if (
      !model?.stream ||
      !binding ||
      JSON.stringify(binding.route) !== JSON.stringify(b.route) ||
      JSON.stringify(binding.rate) !== JSON.stringify(b.rate)
    )
      return [];
    return [{ ...b, model }];
  });
}
// Do not restore an active binding merely because a later policy reintroduces it.
export function replaceRules(s: State, rules: NonNullable<State["rules"]>, now: number): State {
  const next = { ...s, rules, version: s.version + 1, stage: undefined, deferred: undefined };
  const valid = new Set(live({ ...next, suspended: [] }, now).map((b) => b.model.id));
  next.denied =
    s.active?.bindings.filter((b) => !valid.has(b.model.id)).map((b) => b.model.id) ?? [];
  return next;
}
export function validUntil(s: State, now: number) {
  const rules = s.rules;
  if (!rules || now >= rules.retest) return now;
  const bounds = [
    rules.at,
    rules.retest,
    ...rules.routes.flatMap((r) => [
      r.at,
      r.until,
      ...r.rates.flatMap((rate) => [rate.starts, rate.ends]),
    ]),
  ];
  return Math.min(...bounds.filter((bound) => bound > now), rules.retest);
}
export function publicView(s: State, now: number, data: DataClass = "eu") {
  if (!s.active) return;
  const offers = live(s, now, data).map(({ model }) => {
    const { withdrawn: _, evidence: __, ...fields } = model;
    return card.parse(fields);
  });
  return inventory.parse({
    validUntil: validUntil(s, now),
    release: s.active.release,
    version: s.version,
    offers,
  });
}
export function accountView(
  s: State,
  plan: Plan,
  checked: number,
  now: number,
  data: DataClass = "eu",
) {
  const projection = publicView(s, now, data);
  if (!projection || !s.active || !Number.isSafeInteger(checked) || checked <= 0) return;
  const choices = s.active.selection;
  const picks = plan === "free" ? choices.free : choices.paid;
  return accountInventory.parse({
    ...projection,
    plan,
    checked,
    fresh: fresh(checked, now) && now < projection.validUntil,
    offers: projection.offers.map((m) => ({
      ...m,
      access: plan === "free" && !choices.included.includes(m.id) ? "extra" : "included",
      pick: ranks[picks.indexOf(m.id)] ?? null,
    })),
  });
}
export function summary(s: State, staff: number, checked: number, now: number) {
  if (!s.rules) return;
  const bindings = eligible(s, now);
  return {
    release: s.active?.release ?? 0,
    checked,
    fresh: fresh(checked, now),
    policy: s.rules.revision,
    entries: entries(s.rules, s.source, now),
    economical: bindings.filter((b) => b.route.economical).map((b) => b.model.id),
    eligible: bindings.map((b) => b.model.id),
    waiting: Boolean(s.deferred),
    staged: s.stage?.staff === staff ? s.stage.selection : null,
    stagedPaid: s.stage?.staff === staff ? s.stage.bindings.map((b) => b.model.id) : [],
    activePaid: live(s, now).map((b) => b.model.id),
    selected: s.active?.selection ?? null,
    restore: Boolean(s.previous),
    rolledBack: s.active?.restore ?? false,
    mismatch: [],
    compared: 0,
  };
}

export function resolve(s: State, checked: number, at: number, input: unknown, data: DataClass) {
  const intent = admission.safeParse(input).data;
  if (!intent) return;
  if (!fresh(checked, at) || s.version !== intent.version || s.active?.release !== intent.release)
    return;
  const binding = live(s, at, data).find((b) => b.model.id === intent.offer);
  if (
    !binding?.model.stream ||
    intent.output > binding.model.output ||
    intent.input + intent.output > binding.model.context
  )
    return;
  const included = intent.plan !== "free" || s.active.selection.included.includes(intent.offer);
  if (included !== (intent.funding === "included")) return;
  return { route: binding.route.id, rate: binding.rate, data };
}
