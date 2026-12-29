import { z } from "zod";

const positive = z.int().positive();
const balance = z.int().nonnegative();
// Fractions contain no provider tariff or usage amount.
export const basis = z
  .strictObject({
    value: positive,
    months: z.union([z.literal(1), z.literal(12)]),
    future: balance.max(11),
    seconds: balance,
    duration: positive,
    usage: balance.max(100000000),
    // Exact reduced share for terms which do not divide the legacy scale.
    fraction: z.strictObject({ numerator: balance, denominator: positive }).optional(),
  })
  .refine(
    (v) =>
      v.seconds <= v.duration &&
      v.future < v.months &&
      (!v.fraction ||
        (v.fraction.numerator <= v.fraction.denominator &&
          (BigInt(v.fraction.numerator) * 100000000n) / BigInt(v.fraction.denominator) ===
            BigInt(v.usage))),
  );
export type Basis = z.infer<typeof basis>;

function nearest(n: bigint, d: bigint) {
  const q = n / d,
    rest = (n % d) * 2n;
  const value = Number(q + BigInt(rest > d || (rest === d && q % 2n === 1n)));
  if (!Number.isSafeInteger(value)) throw new Error("precision");
  return value;
}

// Work in rational cents. Display fields never feed a later cash calculation.
export function transfer(input: Basis, price: number, tax: number) {
  const b = basis.parse(input);
  return calculate(
    b,
    price,
    tax,
    BigInt(b.fraction?.numerator ?? b.usage),
    BigInt(b.fraction?.denominator ?? 100000000),
  );
}

// Synthetic revisions can have monthly ceilings that do not divide the
// checkout-1 scale. Keep the actual fraction until the final cent rounding.
export function planTransfer(
  input: Omit<Basis, "usage"> & { remaining: number; limit: number },
  price: number,
) {
  const { remaining, limit, ...service } = input;
  const b = basis.parse({ ...service, usage: 0 });
  positive.parse(limit);
  balance.max(limit).parse(remaining);
  return calculate(b, price, 0, BigInt(remaining), BigInt(limit));
}

function calculate(
  b: Omit<Basis, "usage">,
  price: number,
  tax: number,
  remaining: bigint,
  limit: bigint,
) {
  const [n, d] =
    BigInt(b.seconds) * limit < remaining * BigInt(b.duration)
      ? [BigInt(b.seconds), BigInt(b.duration)]
      : [remaining, limit];
  const credit = BigInt(b.value) * (BigInt(b.future) * d + n);
  const parts = BigInt(b.months) * d;
  const net = BigInt(price) * parts - credit;
  const gross = net * BigInt(10000 + tax);
  const total = net > 0n ? nearest(gross, parts * 10000n) : 0;
  return {
    credit: nearest(credit, parts),
    refund: nearest(credit * BigInt(10000 + tax), parts * 10000n),
    principal: net > 0n ? nearest(net, parts) : 0,
    total,
    adjustment: String(BigInt(total) * parts * 10000n - gross),
    divisor: String(parts * 10000n),
  };
}
