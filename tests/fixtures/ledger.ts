import type { Input, Plan } from "../../apps/api/src/ledger/model.ts";
import { syntheticRate } from "./rates.ts";
export const epoch = Date.UTC(2024, 0, 31, 9);
export function term(plan: Plan = "Free", anchor = epoch) {
  return {
    type: "term",
    term: "start",
    anchor,
    plan,
    months: 12,
    calendar: "utc-clamp-fixture",
  } as const;
}
export function purchase(lot = "cash", amountUSD = "12.000000", issued = epoch) {
  return {
    type: "purchase",
    source: "manual",
    lot,
    origin: lot,
    currency: "USD",
    purpose: "prepaid",
    amountUSD,
    issued,
  } as const;
}
export function grant(
  lot: string,
  source: "promotion" | "goodwill",
  validDays: number,
  amountUSD = "12.000000",
) {
  return {
    type: "grant",
    source,
    lot,
    origin: lot,
    currency: "USD",
    amountUSD,
    validDays,
  } as const;
}
export function counts(input: number) {
  return { input, cacheRead: 0, cacheWrite: 0, reasoning: 0, output: 0, tool: 0, media: 0 };
}
export function request(
  device: string,
  id: string,
  amount: number,
  now = epoch,
  mode: Input<"reserve">["route"]["mode"] = "eligible",
  policy = 1,
): Input<"reserve"> {
  const rate = syntheticRate();
  rate.threshold = 10000000;
  return {
    type: "reserve",
    operation: id,
    attempt: `${id}-first`,
    device,
    expires: now + 60000,
    policy,
    cache: "off",
    maximum: counts(amount),
    maxUSD: "50.000000",
    replaces: null,
    route: {
      rates: [rate],
      release: 1,
      region: "eu",
      model: "sample",
      deployment: "fast",
      mode,
      freeUnavailable: mode === "fallback",
      cacheAllowed: false,
    },
  };
}
export function target({ operation, attempt }: Input<"reserve">) {
  return { operation, attempt };
}
export function dispatch(r: Input<"reserve">) {
  return { type: "dispatch", ...target(r), device: r.device, route: r.route } as const;
}
export function settle(r: Input<"reserve">, input = r.maximum.input) {
  return {
    type: "settle",
    ...target(r),
    actual: counts(input),
    outcome: "success",
    receipt: `${r.attempt}-bill`,
  } as const;
}
export const enable = {
  type: "policy",
  expected: 1,
  change: { control: "extra", enabled: true },
} as const;
