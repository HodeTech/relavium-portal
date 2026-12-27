import { createHmac } from "node:crypto";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { createAuthEndpoint } from "better-auth/api";
import { deleteSessionCookie, setSessionCookie } from "better-auth/cookies";
import { betterAuth } from "better-auth/minimal";
import { deviceAuthorization } from "better-auth/plugins/device-authorization";
import { emailOTP } from "better-auth/plugins/email-otp";
import { boolean, integer, pgSchema, text, timestamp } from "drizzle-orm/pg-core";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { z } from "zod";

const date = () => timestamp({ withTimezone: true });
const record = () => ({
  id: text().primaryKey(),
  createdAt: date().notNull(),
  updatedAt: date().notNull(),
});
function tables(name: string) {
  const identity = pgSchema(name);
  return {
    deviceCode: identity.table("deviceCode", {
      id: text().primaryKey(),
      deviceCode: text().unique(),
      userCode: text().unique(),
      userId: text(),
      expiresAt: date(),
      status: text(),
      lastPolledAt: date(),
      pollingInterval: integer(),
      clientId: text(),
      scope: text(),
    }),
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
}
const accounts = tables("identity"),
  workforce = tables("workforce");

export const codeAttempts = 3;
export const codeMinutes = 5;
export const portal = "https://portal.invalid";
export const admin = "https://admin.invalid";
export function authority(
  db: PostgresJsDatabase,
  origin: string,
  secret: string,
  capture: (email: string, otp: string) => void,
  challenge?: { email: string; recovery: boolean },
) {
  const staff = origin === admin;
  const purpose = challenge?.recovery ? "recovery" : "login";
  const digest = (kind: string, value: string) =>
    createHmac("sha256", secret)
      .update(JSON.stringify([kind, purpose, challenge?.email, value]))
      .digest("hex");
  return betterAuth({
    baseURL: origin,
    secret,
    trustedOrigins: [origin],
    database: drizzleAdapter(db, { provider: "pg", schema: staff ? workforce : accounts }),
    logger: { disabled: true },
    telemetry: { enabled: false },
    verification: {
      storeIdentifier: { hash: (value) => Promise.resolve(digest("identifier", value)) },
    },
    session: { expiresIn: staff ? 900 : 3600, disableSessionRefresh: true },
    advanced: {
      cookiePrefix: staff ? "staff" : "customer",
      useSecureCookies: true,
      defaultCookieAttributes: { sameSite: "strict", httpOnly: true },
      ipAddress: { disableIpTracking: true },
    },
    plugins: [
      deviceAuthorization({
        verificationUri: `${portal}/device`,
        expiresIn: "10m",
        interval: "5s",
        validateClient: (id) => id === "relavium-cli",
      }),
      emailOTP({
        storeOTP: { hash: (otp) => Promise.resolve(digest("otp", otp)) },
        otpLength: 6,
        expiresIn: codeMinutes * 60,
        allowedAttempts: codeAttempts,
        sendVerificationOTP: ({ email, otp }) => Promise.resolve(capture(email, otp)),
      }),
      {
        id: "verified-identity",
        endpoints: {
          // Staff have no OAuth account table or provider logout. Only clear local cookies.
          clearStaff: createAuthEndpoint.serverOnly({ method: "POST" }, (ctx) => {
            if (!staff) return Promise.reject(new Error("denied"));
            deleteSessionCookie(ctx);
            return Promise.resolve(ctx.json({ ok: true }));
          }),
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
