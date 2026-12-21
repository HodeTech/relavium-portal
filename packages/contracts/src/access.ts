import { z } from "zod";
export const language = z.enum(["en", "tr"]);
export type Language = z.infer<typeof language>;
export const currency = z.enum(["USD", "EUR", "TRY", "GBP"]);
export const mailbox = z
  .email()
  .max(128)
  .toLowerCase()
  .refine((v) => v.endsWith("@example.invalid"));
export const issuer = z.enum(["github", "google"]);
export const accountView = z.strictObject({
  email: mailbox,
  scope: z.uuid(),
  plan: z.literal("Free"),
  language,
  currency,
  revision: z.int().positive(),
  linked: z.array(issuer),
  success: z.boolean(),
  expires: z.int().positive(),
});
export type AccountView = z.infer<typeof accountView>;
const owned = { scope: z.uuid(), revision: z.int().positive() };
export const customerAction = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("view") }),
  z.strictObject({ action: z.literal("send"), email: mailbox, language, recovery: z.boolean() }),
  z.strictObject({
    action: z.literal("verify"),
    email: mailbox,
    language,
    otp: z.string().regex(/^\d{6}$/),
    recovery: z.boolean(),
  }),
  z.strictObject({ action: z.literal("login"), issuer, language }),
  z.strictObject({ action: z.literal("link"), issuer, ...owned }),
  z.strictObject({ action: z.literal("preferences"), currency, language, ...owned }),
  z.strictObject({ action: z.literal("signout") }),
]);
export type CustomerAction = z.infer<typeof customerAction>;
