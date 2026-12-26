// Account envelopes from Master ca505b8. Catalog and limits are unchanged by P06.
import { z } from "zod";
import { accountInventory } from "../../packages/contracts/src/catalog.ts";
import { limits, planName } from "../../packages/contracts/src/limits.ts";

const language = z.enum(["en", "tr"]);

const currency = z.enum(["USD", "EUR", "TRY", "GBP"]);
const mailbox = z
  .email()
  .max(128)
  .toLowerCase()
  .refine((v) => v.endsWith("@example.invalid"));
const issuer = z.enum(["github", "google"]);
const label = z
  .string()
  .trim()
  .regex(/^[a-zA-Z0-9][a-zA-Z0-9 ._-]{0,47}$/);
const devicePage = z.strictObject({
  devices: z.array(z.strictObject({ device: z.uuid(), label, activity: z.int() })).max(20),
  next: z.uuid().nullable(),
});
export const priorView = z
  .strictObject({
    email: mailbox,
    scope: z.uuid(),
    plan: planName,
    usage: limits.optional(),
    catalogEnabled: z.literal(true).optional(),
    inventory: accountInventory
      .extend({ observedAt: z.int().positive() })
      .refine((value) => value.plan === "free")
      .optional(),
    language,
    currency,
    revision: z.int().positive(),
    linked: z.array(issuer).refine((ids) => new Set(ids).size === ids.length),
    acknowledged: z.boolean(),
    sharing: z.enum(["clear", "warn", "verify"]),
    ...devicePage.shape,
    success: z.boolean(),
    expires: z.int().positive(),
  })
  .refine((x) =>
    x.usage ? x.usage.scope === x.scope && x.usage.plan === x.plan : x.plan === "Free",
  );
export const priorPreferences = z.strictObject({
  action: z.literal("preferences"),
  currency,
  language,
  scope: z.uuid().toLowerCase(),
  revision: z.int().positive(),
});
