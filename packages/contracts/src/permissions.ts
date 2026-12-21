import { z } from "zod";
import { instant, positive, ref, usd } from "./service.ts";
import { decodeObject } from "./wire.ts";

const obj = z.strictObject;
const recharge = obj({ thresholdUSD: usd, amountUSD: positive, monthlyUSD: positive, method: ref });
const changes = z.discriminatedUnion("control", [
  obj({ control: z.literal("extra"), enabled: z.boolean() }),
  obj({ control: z.literal("fallback"), enabled: z.boolean() }),
  obj({ control: z.literal("monthly"), capUSD: positive.nullable(), stopFallback: z.boolean() }),
  obj({ control: z.literal("daily"), capUSD: positive.nullable() }),
  obj({ control: z.literal("recharge"), settings: recharge.nullable() }),
  obj({ control: z.literal("backup"), method: ref.nullable() }),
]);
export const mutation = obj({
  version: z.literal("pilot-1"),
  owner: ref,
  operation: ref,
  expected: z.int().positive(),
  consent: z.literal("change-control"),
  change: changes,
});
export type Choices = {
  extra: boolean;
  fallback: boolean;
  monthly: string | null;
  daily: string | null;
  recharge: z.infer<typeof recharge> | null;
  backup: string | null;
};
export type Period = { committed: bigint; pending: bigint; reset: string };
export function capacity(cap: string | null, period: Period) {
  if (period.committed < 0n || period.pending < 0n) throw new Error("Negative exposure");
  const available =
    cap === null
      ? null
      : BigInt(positive.parse(cap).replace(".", "")) - period.committed - period.pending;
  const remaining = available !== null && available < 0n ? 0n : available;
  return {
    currency: "USD",
    unit: "microUSD",
    reset: instant.parse(period.reset),
    committed: String(period.committed),
    pending: String(period.pending),
    remaining: remaining?.toString() ?? null,
  };
}
export const notice = obj({
  version: z.literal("pilot-1"),
  owner: ref,
  control: z.enum(["extra", "fallback", "monthly", "daily", "recharge", "backup"]),
  revision: z.int().positive(),
});

const units = z.string().regex(/^(0|[1-9]\d{0,17})$/);
const totals = obj({
  currency: z.literal("USD"),
  unit: z.literal("microUSD"),
  reset: instant,
  committed: units,
  pending: units,
  remaining: units.nullable(),
});
const effective = z.discriminatedUnion("enabled", [
  obj({ enabled: z.literal(true), reason: z.literal("allowed") }),
  obj({ enabled: z.literal(false), reason: z.enum(["disabled", "blocked"]) }),
]);
function state(saved: boolean, blocked = false): z.infer<typeof effective> {
  if (!saved) return { enabled: false, reason: "disabled" };
  if (blocked) return { enabled: false, reason: "blocked" };
  return { enabled: true, reason: "allowed" };
}
type Limits = Record<"daily" | "monthly" | "automatic", { remaining: string | null }>;
export function effectiveControls(saved: Choices, limits: Limits) {
  const dailyBlocked = limits.daily.remaining === "0";
  return {
    extra: state(saved.extra, dailyBlocked),
    fallback: state(
      saved.fallback,
      !saved.extra || dailyBlocked || limits.monthly.remaining === "0",
    ),
    monthly: state(saved.monthly !== null),
    daily: state(saved.daily !== null),
    recharge: state(saved.recharge !== null, limits.automatic.remaining === "0"),
    backup: state(saved.backup !== null),
  };
}
const snapshot = obj({
  version: z.literal("pilot-2"),
  owner: ref,
  revision: z.int().positive(),
  effectiveAt: instant,
  sequence: z.int().positive(),
  saved: obj({
    extra: z.boolean(),
    fallback: z.boolean(),
    monthly: positive.nullable(),
    daily: positive.nullable(),
    recharge: recharge.nullable(),
    backup: ref.nullable(),
  }),
  effective: obj({
    extra: effective,
    fallback: effective,
    monthly: effective,
    daily: effective,
    recharge: effective,
    backup: effective,
  }),
  limits: obj({ daily: totals, monthly: totals, automatic: totals }),
});
// Run arithmetic only after the complete wire shape passes, including all digit constraints.
export const permissions = snapshot.pipe(
  z.custom<z.infer<typeof snapshot>>().refine(({ saved, effective: e, limits: l, effectiveAt }) => {
    for (const key of ["daily", "monthly", "automatic"] as const) {
      const record = l[key];
      const cap = key === "automatic" ? (saved.recharge?.monthlyUSD ?? null) : saved[key];
      if (
        record.reset <= effectiveAt ||
        record.remaining !==
          capacity(cap, {
            committed: BigInt(record.committed),
            pending: BigInt(record.pending),
            reset: record.reset,
          }).remaining
      )
        return false;
    }
    if (saved.fallback && !saved.monthly) return false;
    const expected = effectiveControls(saved, l);
    return notice.shape.control.options.every(
      (key) => e[key].enabled === expected[key].enabled && e[key].reason === expected[key].reason,
    );
  }),
);

type Snapshot = z.infer<typeof permissions>;

function advances(previous: Snapshot, next: Snapshot) {
  if (next.revision < previous.revision || next.sequence < previous.sequence) return false;
  // Both inputs have passed the same strict schema, including nested key ordering.
  if (next.sequence === previous.sequence) return JSON.stringify(next) === JSON.stringify(previous);
  return (
    next.revision > previous.revision ||
    JSON.stringify(next.saved) === JSON.stringify(previous.saved)
  );
}

// The isolated limits cover the current UTC calendar day and month.
function currentPeriods(limits: Snapshot["limits"], at: number) {
  const daily = new Date(at);
  daily.setUTCHours(24, 0, 0, 0);
  const monthly = new Date(at);
  monthly.setUTCMonth(monthly.getUTCMonth() + 1, 1);
  monthly.setUTCHours(0, 0, 0, 0);
  return (
    Date.parse(limits.daily.reset) === daily.getTime() &&
    Date.parse(limits.monthly.reset) === monthly.getTime() &&
    limits.automatic.reset === limits.monthly.reset
  );
}

export function readPermissions(
  input: unknown,
  owner: string,
  minimumRevision: number,
  at: number,
  minimumSequence: number,
  previous: unknown,
) {
  const result = permissions.safeParse(input instanceof Uint8Array ? decodeObject(input) : input);
  if (!result.success) return "unsupported";
  const s = result.data;
  if (s.owner !== owner) return "denied";
  if (
    !Number.isSafeInteger(minimumSequence) ||
    s.sequence < minimumSequence ||
    !Number.isSafeInteger(at) ||
    !Number.isSafeInteger(minimumRevision) ||
    s.revision < minimumRevision ||
    Date.parse(s.effectiveAt) > at ||
    !currentPeriods(s.limits, at)
  )
    return "stale";
  if (previous === null) return s;
  const prior = permissions.safeParse(previous);
  if (!prior.success) return "stale";
  if (prior.data.owner !== owner) return "denied";
  if (!advances(prior.data, s)) return "stale";
  return s;
}
