import { isDeepStrictEqual } from "node:util";
import type { Plan } from "@portal/contracts/catalog";
import { accountView, fresh, publicView, resolve } from "./release.ts";
import type { State } from "./review.ts";

export function expected(s: State, plan: Plan, checked: number, at: number) {
  const catalog = publicView(s, at),
    portal = accountView(s, plan, checked, at);
  if (!catalog || !portal) return;
  const { release, version, offers } = catalog;
  const gateway = portal.offers.map((m) => ({
    id: m.id,
    allowed: !!resolve(
      s,
      checked,
      at,
      { offer: m.id, release, version, input: 1, output: 1, plan, funding: m.access },
      "eu",
    ),
  }));
  return {
    catalog,
    paid: accountView(s, "pro", checked, at),
    count: offers.length,
    detail: offers,
    search: offers.map((m) => m.id),
    families: [...new Set(offers.map((m) => m.family))].sort(),
    portal,
    cli: portal,
    gateway,
  };
}
export type Observations = Partial<Record<keyof NonNullable<ReturnType<typeof expected>>, unknown>>;
export function compare(s: State, plan: Plan, checked: number, at: number, seen: Observations) {
  const actual = expected(s, plan, checked, at);
  if (!actual) return ["unpublished"];
  const mismatch = Object.entries(actual)
    .filter(([key, value]) => !isDeepStrictEqual(seen[key as keyof Observations], value))
    .map(([key]) => key);
  if (!fresh(checked, at)) mismatch.push("stale");
  return mismatch;
}
// Aggregate UptimeFinch fixture. Never expose the route or a specific account.
export function publicHealth(s: State, checked: number, at: number, seen: Observations) {
  const { catalog, count, detail, search, families } = seen;
  const issues = compare(s, "free", checked, at, { catalog, count, detail, search, families });
  return {
    reachable: catalog !== undefined && catalog !== null,
    current: issues.every((k) => ["portal", "cli", "gateway", "paid"].includes(k)),
  };
}
