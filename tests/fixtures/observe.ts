import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { accountView, resolve } from "../../apps/api/src/publication/release.ts";
import type { State } from "../../apps/api/src/publication/review.ts";
import type { Capture } from "../../apps/api/src/publication/store.ts";
import { streams } from "../../apps/gateway/src/catalog.ts";
import {
  accountInventory,
  inventory,
  type Plan,
  plan as plans,
} from "../../packages/contracts/src/catalog.ts";

// Match a sibling-verified inventory to the local writer's independent version and clock.
export function observe(s: State, checked: number, at: number, index: number) {
  const fixture = (kind: string) =>
    JSON.parse(
      readFileSync(new URL(`./${kind}.ndjson`, import.meta.url), "utf8").split("\n")[index] ??
        "null",
    );
  const card = inventory.parse(fixture("public"));
  const catalog = { ...card, version: s.version };
  const active = s.active;
  assert(active);
  const { free, paid, included } = active.selection;
  function account(plan: Plan) {
    const picks = plan === "free" ? free : paid;
    return accountInventory.parse({
      ...catalog,
      plan,
      checked,
      fresh: true,
      offers: card.offers.map((m) => ({
        ...m,
        access: plan === "free" && !included.includes(m.id) ? "extra" : "included",
        pick: ["speed", "everyday", "complex"][picks.indexOf(m.id)] ?? null,
      })),
    });
  }
  const choices = accountInventory.parse(fixture("account"));
  const cli = { ...choices, version: s.version, checked };
  const portal = accountView(s, "free", checked, at);
  assert(portal);
  const gateway = streams();
  const owner = {
    device: "reader",
    scope: "probe",
    tenant: "tenant",
    payer: "payer",
    plan: "free",
    extra: true,
  } as const;
  return {
    catalog,
    paid: plans.options.slice(1).map(account),
    cli,
    portal,
    detail: card.offers,
    count: card.offers.length,
    search: card.offers.map((m) => m.id),
    families: [...new Set(card.offers.map((m) => m.family))].sort((a, b) =>
      a.localeCompare(b, "en"),
    ),
    gateway: plans.options.map((plan) =>
      (plan === "free" ? cli : account(plan)).offers.map((m) => ({
        id: m.id,
        allowed: gateway.start(
          { ...owner, plan },
          {
            operation: crypto.randomUUID(),
            attempt: crypto.randomUUID(),
            release: cli.release,
            version: cli.version,
            plan,
            input: 1,
            output: 1,
            offer: m.id,
            funding: m.access,
          },
          (cmd) => resolve(s, checked, at, cmd, "eu"),
        ),
      })),
    ),
  };
}

export function reading({ candidate, sample, at }: Capture, index: number) {
  return { ...sample, seen: observe(candidate, sample.checked, at, index) };
}
