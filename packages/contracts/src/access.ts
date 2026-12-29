import { z } from "zod";
import { activityAction, activityView } from "./activity.ts";
import { personalMail } from "./mail.ts";

export { mailRows, personalMail } from "./mail.ts";

import { supportAction, supportReply } from "./support.ts";

export { type Activity, type ActivityRequest, activityPage, activityView } from "./activity.ts";

import { limits, planName, preference } from "./limits.ts";

export { type Limits, limits, planName, preference, readLimits } from "./limits.ts";

import { accountInventory } from "./catalog.ts";
export const language = z.enum(["en", "tr"]);
export type Language = z.infer<typeof language>;

import { billing, checkoutAction, currency } from "./checkout.ts";

export { currency };
export const mailbox = z
  .email()
  .max(128)
  .toLowerCase()
  .refine((v) => v.endsWith("@example.invalid"));
export const issuer = z.enum(["github", "google"]);
const label = z
  .string()
  .trim()
  .regex(/^[a-zA-Z0-9][a-zA-Z0-9 ._-]{0,47}$/);
export const review = z.strictObject({ challenge: z.uuid(), label, expires: z.int().positive() });
export const devicePageSize = 20;
export function reference(device: string) {
  return device.slice(0, 13).toUpperCase();
}
export const devicePage = z.strictObject({
  devices: z
    .array(z.strictObject({ device: z.uuid(), label, activity: z.int() }))
    .max(devicePageSize),
  next: z.uuid().nullable(),
});
export const accountView = z
  .strictObject({
    email: mailbox,
    scope: z.uuid(),
    plan: planName,
    usage: limits.optional(),
    period: z
      .strictObject({ anchor: z.int().positive(), end: z.int().positive().nullable() })
      .optional(),
    checkoutEnabled: z.literal(true).optional(),
    followCountry: z.boolean().optional(),
    catalogEnabled: z.literal(true).optional(),
    inventory: accountInventory.extend({ observedAt: z.int().positive() }).optional(),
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
  .refine(
    (x) =>
      (!x.inventory || x.inventory.plan === x.plan.toLowerCase()) &&
      (x.usage ? x.usage.scope === x.scope && x.usage.plan === x.plan : x.plan === "Free"),
  );
export type AccountView = z.infer<typeof accountView>;
const owned = { scope: z.uuid().toLowerCase(), revision: z.int().positive() };
const proposal = {
  version: z.literal("usage-1"),
  term: z.string().regex(/^[a-z][a-z0-9-]{0,63}$/),
  operation: z.uuid().toLowerCase(),
  expected: z.int().positive(),
  change: preference,
  ...owned,
};
export const customerAction = z.discriminatedUnion("action", [
  checkoutAction,
  supportAction,
  z.strictObject({ action: z.literal("notices"), ...owned }),
  activityAction,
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
  z.strictObject({
    action: z.literal("spending"),
    consent: z.literal("change-control"),
    ...proposal,
  }),
  z.strictObject({
    action: z.literal("preview-spending"),
    sequence: z.int().positive(),
    ...proposal,
  }),
  z.strictObject({
    action: z.literal("preferences"),
    currency,
    language,
    display: z.enum(["country", "manual", "keep"]).optional(),
    ...owned,
  }),
  z.strictObject({
    action: z.literal("review"),
    code: z
      .string()
      .toUpperCase()
      .regex(/^[A-HJ-NP-Z2-9]{8}$/),
    ...owned,
  }),
  z.strictObject({
    action: z.literal("decide"),
    challenge: z.uuid(),
    approve: z.boolean(),
    ...owned,
  }),
  z.strictObject({
    action: z.literal("revoke"),
    device: z.union([z.uuid(), z.literal("all")]),
    ...owned,
  }),
  z.strictObject({ action: z.literal("devices"), after: z.uuid(), ...owned }),
  z.strictObject({ action: z.literal("acknowledge"), ...owned }),
  z.strictObject({ action: z.literal("signout") }),
]);
export type CustomerAction = z.infer<typeof customerAction>;

export const workspaceError = z.strictObject({
  error: z.enum([
    "session",
    "code",
    "invalid",
    "unavailable",
    "device",
    "denied",
    "link",
    "conflict",
    "wait",
    "recent",
    "throttled",
    "pending-work",
    "stale",
    "price",
    "pending",
    "recipient",
    "ineligible",
    "cap",
    "method",
    "operation",
  ]),
});
const signedIn = z.strictObject({ signedIn: z.literal(true) });
export const customerReplies = {
  support: supportReply,
  notices: personalMail,
  view: accountView,
  checkout: billing,
  activity: activityView,
  login: signedIn,
  verify: signedIn,
  send: z.strictObject({ sent: z.literal(true) }),
  link: z.strictObject({ linked: z.literal(true) }),
  "preview-spending": limits,
  spending: z.strictObject({ saved: z.literal(true), policyRevision: z.int().positive() }),
  preferences: z.strictObject({ saved: z.literal(true) }),
  review,
  devices: devicePage,
  decide: z.strictObject({ approved: z.boolean() }),
  revoke: z.strictObject({ revoked: z.literal(true) }),
  acknowledge: z.strictObject({ ok: z.literal(true) }),
  signout: z.strictObject({ signedOut: z.literal(true) }),
} satisfies Record<CustomerAction["action"], z.ZodType>;

const proof = { device_code: z.string().regex(/^[a-zA-Z0-9]{40}$/) };
const token = { token: z.string().min(20).max(128) };
export const hostAction = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("start"),
    label,
    version: z.literal("pilot-2"),
    client_id: z.literal("relavium-cli"),
    target: z.uuid().toLowerCase().optional(),
  }),
  z.strictObject({
    action: z.literal("poll"),
    ...proof,
    grant_type: z.literal("urn:ietf:params:oauth:grant-type:device_code"),
    client_id: z.literal("relavium-cli"),
  }),
  z.strictObject({ action: z.literal("cancel"), ...proof }),
  z.strictObject({ action: z.literal("rotate"), ...token }),
  z.strictObject({
    action: z.literal("limits"),
    ...token,
    scope: z.uuid().toLowerCase(),
    version: z.literal("usage-1"),
  }),
  z.strictObject({ action: z.literal("check"), ...token }),
  z.strictObject({
    action: z.literal("admit"),
    ...token,
    operation: z.uuid(),
    selected: z.literal(true),
  }),
]);
