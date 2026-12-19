import { z } from "zod";
import { instant, positive, ref, usd } from "./service.ts";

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
  const available =
    cap === null
      ? null
      : BigInt(positive.parse(cap).replace(".", "")) - period.committed - period.pending;
  return {
    currency: "USD",
    unit: "microUSD",
    reset: instant.parse(period.reset),
    committed: String(period.committed),
    pending: String(period.pending),
    remaining: available === null ? null : String(available > 0n ? available : 0n),
  };
}
export const notice = obj({
  version: z.literal("pilot-1"),
  owner: ref,
  control: changes.options[0].shape.control.or(
    z.enum(["fallback", "monthly", "daily", "recharge", "backup"]),
  ),
  revision: z.int().positive(),
});

const units = z.string().regex(/^(0|[1-9][0-9]{0,17})$/);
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
export const permissions = obj({
  version: z.literal("pilot-1"),
  owner: ref,
  revision: z.int().positive(),
  effectiveAt: instant,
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
}).refine(({ saved, effective: e, limits: l, effectiveAt }) => {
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
  if (e.extra.enabled && (!saved.extra || l.daily.remaining === "0")) return false;
  if (e.fallback.enabled && (!saved.fallback || !e.extra.enabled || l.monthly.remaining === "0"))
    return false;
  return (
    (!e.recharge.enabled || (!!saved.recharge && l.automatic.remaining !== "0")) &&
    (!e.backup.enabled || !!saved.backup) &&
    e.monthly.enabled === !!saved.monthly &&
    e.daily.enabled === !!saved.daily
  );
});
