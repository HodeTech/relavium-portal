import { z } from "zod";

export const mailRows = z
  .array(
    z.strictObject({
      family: z.enum(["identity", "device", "billing"]),
      state: z.enum([
        "accepted",
        "provider",
        "delivered",
        "failed",
        "unknown",
        "pending",
        "cancelled",
        "stopped",
      ]),
      count: z.int().min(1).max(100),
      cancelling: z.boolean(),
    }),
  )
  .max(48);

export const personalMail = z.strictObject({
  scope: z.uuid(),
  rows: mailRows.refine((rows) => rows.every((r) => r.family !== "identity")),
});
export const operationsMail = z.strictObject({ actor: z.string(), rows: mailRows });
