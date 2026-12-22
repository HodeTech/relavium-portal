import {
  accountInventory,
  card,
  type Decision,
  inventory,
  type Plan,
  type Selection,
  type Technical,
} from "@portal/contracts/catalog";
import { bind, bundle, type DataClass, entries, type Release } from "./qualification.ts";

import { constrain, pending, type State } from "./review.ts";
export const fresh = (checked: number, now: number) =>
  Number.isSafeInteger(now) &&
  Number.isSafeInteger(checked) &&
  checked > 0 &&
  checked <= now &&
  now - checked < 300_000;
function available(s: State, m: Technical) {
  return !s.withdrawn.includes(m.id) && !s.suspended.includes(m.id) && !m.withdrawn;
}
function eligible(s: State, at: number) {
  return s.rules
    ? bind(
        s.rules,
        s.source.models.filter((m) => available(s, m)),
        at,
      )
    : [];
}
function prepare(s: State, staff: number, at: number, picks: Selection, restore: boolean) {
  if (
    !s.rules ||
    !s.decision ||
    s.approved?.revision !== s.source.revision ||
    s.status === "rejected" ||
    pending(s, staff)
  )
    return;
  const bindings = eligible(s, at);
  const byId = new Map(bindings.map((b) => [b.model.id, b]));
  if (
    new Set(picks.included).size !== picks.included.length ||
    picks.included.some((id) => !byId.get(id)?.route.economical)
  )
    return;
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
    limits: s.source.models,
  };
}
export function publish(
  s: State,
  command: Decision,
  staff: number,
  checked: number,
  at: number,
): State | undefined {
  if (!fresh(checked, at)) return;
  if (command.kind === "promote") {
    if (!s.stage) return;
    const current = prepare(s, staff, at, s.stage.selection, s.stage.restore);
    if (!current || JSON.stringify(s.stage) !== JSON.stringify(current)) return;
    return activate(s, current, at);
  }
  const picks =
    command.kind === "restore"
      ? s.previous?.selection
      : command.kind === "stage"
        ? command.selection
        : undefined;
  if (!picks) return;
  const stage = prepare(s, staff, at, picks, command.kind === "restore");
  if (stage) return { ...s, stage, version: s.version + 1 };
}
// A correction cannot smuggle a different route, rate or audience into a release.
export function correct(old: State | undefined, next: State, staff: number, at: number) {
  const active = old?.active;
  if (
    next.status !== "automatic" ||
    !active ||
    (old?.deferred ?? old?.approved?.revision) !== active.source
  )
    return next;
  const rebuilt = prepare(next, staff, at, active.selection, false);
  if (!rebuilt || active.staff !== staff || rebuilt.policy !== active.policy) return next;
  const withoutName = (b: Release["bindings"]) =>
    b.map(({ model, ...rest }) => ({ ...rest, model: { ...model, name: "" } }));
  if (
    JSON.stringify(withoutName(active.bindings)) !== JSON.stringify(withoutName(rebuilt.bindings))
  )
    return next;
  return { ...activate(next, rebuilt, at), limits: next.limits, version: next.version };
}
function restricted(s: State, m: Technical) {
  const limit = s.limits.find((item) => item.id === m.id);
  return limit && available(s, m) ? constrain(m, limit) : undefined;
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
  if (!rules) return now;
  const bounds = [
    rules.at,
    rules.retest,
    ...rules.routes.flatMap((r) => [
      r.at,
      r.until,
      ...r.rates.flatMap((rate) => [rate.starts, rate.ends]),
    ]),
  ];
  return Math.min(...bounds.filter((bound) => bound > now), Number.MAX_SAFE_INTEGER);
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
const ranks = ["speed", "everyday", "complex"];
export function accountView(
  s: State,
  plan: Plan,
  checked: number,
  now: number,
  data: DataClass = "eu",
) {
  const projection = publicView(s, now, data);
  if (!projection || !s.active) return;
  const choices = s.active.selection;
  const picks = plan === "free" ? choices.free : choices.paid;
  return accountInventory.parse({
    ...projection,
    plan,
    checked,
    fresh: fresh(checked, now),
    offers: projection.offers.map((m) => ({
      ...m,
      access: plan === "free" && !choices.included.includes(m.id) ? "extra" : "included",
      pick: ranks[picks.indexOf(m.id)] ?? null,
    })),
  });
}
export function summary(s: State, staff: number, checked: number, now: number) {
  if (!s.rules) return;
  return {
    release: s.active?.release ?? 0,
    checked,
    fresh: fresh(checked, now),
    policy: s.rules.revision,
    entries: entries(s.rules, s.source, now),
    economical: eligible(s, now)
      .filter((b) => b.route.economical)
      .map((b) => b.model.id),
    eligible: eligible(s, now).map((b) => b.model.id),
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

type Intent = {
  offer: string;
  plan: Plan;
  input: number;
  output: number;
  funding: "included" | "extra";
  version: number;
  release: number;
};
export function resolve(s: State, checked: number, at: number, intent: Intent, data: DataClass) {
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
