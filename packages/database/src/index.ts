import { message, ref } from "@portal/contracts";
import type { Sql } from "postgres";
import { z } from "zod";

const id = z.uuid();
// A provider verification adapter must establish authority before this transaction.
// The isolated test uses its own owner-bound service login.
export async function receiveConfirmed(db: Sql, owner: string, value: unknown) {
  const payment = message.parse(value);
  if (
    payment.kind !== "payment" ||
    payment.owner !== ref.parse(owner) ||
    payment.state !== "confirmed"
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
