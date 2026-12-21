import { matchesPayment, read } from "@portal/contracts";
import type { Sql } from "postgres";
import { z } from "zod";

const id = z.uuid();
// A provider verification adapter must establish authority before this transaction.
// The isolated test uses its own owner-bound service login.
export async function receiveConfirmed(
  db: Sql,
  owner: string,
  value: Uint8Array,
  authorizedOrder: unknown,
  clock: number,
) {
  if (!(value instanceof Uint8Array)) throw new Error("Unconfirmed payment");
  const payment = read(value, clock, owner, ["pilot-2"], null);
  if (
    typeof payment === "string" ||
    payment.kind !== "payment" ||
    payment.state !== "confirmed" ||
    !matchesPayment(payment, authorizedOrder, "prepaid")
  )
    throw new Error("Unconfirmed payment");
  const amount = BigInt(payment.amountUSD.replace(".", ""));
  const rows =
    await db`select pilot.receive(${owner},${payment.order},${payment.event},${payment.payment},${payment.operation},${String(amount)},${payment.occurred}) as id`;
  return id.parse(rows[0]?.id);
}
export async function deliver(db: Sql, event: string) {
  const rows = await db`select pilot.deliver(${id.parse(event)}) as applied`;
  return z.boolean().parse(rows[0]?.applied);
}
