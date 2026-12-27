import { z } from "zod";

const families = z.enum(["identity", "device", "billing"]);
export type Family = z.infer<typeof families>;
const assignments = {
  identity: { profile: "accounts", class: "identity" },
  device: { profile: "devices", class: "notification" },
  billing: { profile: "billing", class: "transactional" },
} as const;
export const purposes = {
  "sign-in": "identity",
  recovery: "identity",
  "device-connected": "device",
  "device-disconnected": "device",
  receipt: "billing",
  "recharge-paid": "billing",
  "recharge-failed": "billing",
  "renewal-failed": "billing",
  "renewal-reminder": "billing",
} as const;
const purpose = z.enum(Object.keys(purposes) as (keyof typeof purposes)[]);
export type Purpose = z.infer<typeof purpose>;
export const slug = z.string().regex(/^[a-z][a-z0-9_-]{0,63}$/);
export const senderAddress = z
  .email()
  .max(254)
  .refine((value) => {
    const [local, domain] = value.split("@");
    return (
      local &&
      local.length <= 64 &&
      domain
        ?.split(".")
        .every((label) => label.length <= 63 && !label.startsWith("-") && !label.endsWith("-"))
    );
  });
export const classification = z
  .strictObject({
    key: slug,
    version: z.string().regex(/^[1-9]\d{0,8}$/),
  })
  .readonly();
export type Classification = z.infer<typeof classification>;

// Each family has its own RLS reader, cancellation authority and checkpoint. A shared
// application would let one reader observe another family's recipients and events.
export const mailRoute = z
  .strictObject({
    family: families,
    environment: z.enum(["development", "staging", "production"]),
    scope: z.string(),
    policyRevision: z.int().positive(),
    sender: z
      .strictObject({
        profile: slug,
        address: senderAddress,
        class: z.enum(["identity", "notification", "transactional"]),
      })
      .readonly(),
    classifications: z.partialRecord(purpose, classification).readonly(),
  })
  .refine(({ family, environment, scope, sender, classifications }) => {
    const required = assignments[family];
    return (
      scope === `hodetech/relavium/portal-${family}/${environment}` &&
      sender.profile === required.profile &&
      sender.class === required.class &&
      (environment === "development" || !sender.address.toLowerCase().endsWith(".invalid")) &&
      purpose.options.every((name) => {
        const pair = classifications[name];
        return !pair || (name === pair.key && purposes[name] === family);
      })
    );
  })
  .readonly();
export type Route = z.infer<typeof mailRoute>;
