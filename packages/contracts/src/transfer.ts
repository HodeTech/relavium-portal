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
  })
  .refine((v) => v.seconds <= v.duration && v.future < v.months);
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
  const [n, d] =
    BigInt(b.seconds) * 100000000n < BigInt(b.usage) * BigInt(b.duration)
      ? [BigInt(b.seconds), BigInt(b.duration)]
      : [BigInt(b.usage), 100000000n];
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
