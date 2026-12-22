import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { accountView, publicView, resolve } from "../../apps/api/src/publication/release.ts";
import type { State } from "../../apps/api/src/publication/review.ts";
import { streams } from "../../apps/gateway/src/catalog.ts";
import { accountInventory, inventory } from "../../packages/contracts/src/catalog.ts";

// Match a sibling-verified inventory to the local writer's independent version and clock.
export function observe(s: State, checked: number, at: number, index?: number) {
  const fixture = (kind: string) =>
    JSON.parse(
      readFileSync(new URL(`./${kind}.ndjson`, import.meta.url), "utf8").split("\n")[index ?? -1] ??
        "null",
    );
  const card = inventory.parse(index === undefined ? publicView(s, at) : fixture("public"));
  const catalog = { ...card, version: s.version };
  const active = s.active;
  assert(active);
  const { free, paid, included } = active.selection;
  function account(plan: "free" | "pro") {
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
  const choices =
    index === undefined ? account("free") : accountInventory.parse(fixture("account"));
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
    paid: account("pro"),
    cli,
    portal,
    detail: card.offers,
    count: card.offers.length,
    search: card.offers.map((m) => m.id),
    families: [...new Set(card.offers.map((m) => m.family))].sort(),
    gateway: cli.offers.map((m) => ({
      id: m.id,
      allowed: gateway.start(
        owner,
        {
          operation: crypto.randomUUID(),
          attempt: crypto.randomUUID(),
          release: cli.release,
          version: cli.version,
          plan: cli.plan,
          input: 1,
          output: 1,
          offer: m.id,
          funding: m.access,
        },
        (cmd) => resolve(s, checked, at, cmd, "eu"),
      ),
    })),
  };
}
