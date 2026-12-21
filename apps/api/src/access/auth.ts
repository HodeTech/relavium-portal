import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { createAuthEndpoint } from "better-auth/api";
import { setSessionCookie } from "better-auth/cookies";
import { betterAuth } from "better-auth/minimal";
import { emailOTP } from "better-auth/plugins/email-otp";
import { boolean, pgSchema, text, timestamp } from "drizzle-orm/pg-core";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { z } from "zod";

const identity = pgSchema("identity");
const date = () => timestamp({ withTimezone: true });
const record = () => ({
  id: text().primaryKey(),
  createdAt: date().notNull(),
  updatedAt: date().notNull(),
});
const schema = {
  user: identity.table("principal", {
    ...record(),
    name: text(),
    email: text().unique(),
    emailVerified: boolean(),
    image: text(),
  }),
  account: identity.table("account", {
    ...record(),
    userId: text(),
    providerId: text(),
    accountId: text(),
    accessToken: text(),
    refreshToken: text(),
    idToken: text(),
    accessTokenExpiresAt: date(),
    refreshTokenExpiresAt: date(),
    scope: text(),
    password: text(),
  }),
  session: identity.table("session", {
    ...record(),
    userId: text(),
    token: text().unique(),
    expiresAt: date(),
    ipAddress: text(),
    userAgent: text(),
  }),
  verification: identity.table("verification", {
    ...record(),
    identifier: text().unique(),
    value: text(),
    expiresAt: date(),
  }),
};

export const portal = "https://portal.invalid";
export const admin = "https://admin.invalid";
export function authority(
  db: PostgresJsDatabase,
  origin: string,
  secret: string,
  capture: (email: string, otp: string) => void,
) {
  const staff = origin === admin;
  return betterAuth({
    baseURL: origin,
    secret,
    trustedOrigins: [origin],
    database: drizzleAdapter(db, { provider: "pg", schema }),
    logger: { disabled: true },
    telemetry: { enabled: false },
    session: { expiresIn: staff ? 900 : 3600, disableSessionRefresh: true },
    advanced: {
      cookiePrefix: staff ? "staff" : "customer",
      useSecureCookies: true,
      defaultCookieAttributes: { sameSite: "strict", httpOnly: true },
      ipAddress: { disableIpTracking: true },
    },
    plugins: [
      emailOTP({
        storeOTP: "hashed",
        expiresIn: 300,
        allowedAttempts: 3,
        sendVerificationOTP: async ({ email, otp }) => capture(email, otp),
      }),
      {
        id: "verified-identity",
        endpoints: {
          // Server-only. The adapter has already verified a single-use local assertion.
          issueVerified: createAuthEndpoint.serverOnly(
            { method: "POST", body: z.object({ principal: z.string() }) },
            async (ctx) => {
              const user = await ctx.context.internalAdapter.findUserById(ctx.body.principal);
              if (!user?.emailVerified) throw new Error("denied");
              const session = await ctx.context.internalAdapter.createSession(user.id);
              await setSessionCookie(ctx, { session, user });
              return ctx.json({ ok: true });
            },
          ),
        },
      },
    ],
  });
}
