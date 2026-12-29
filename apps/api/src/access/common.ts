import { customerAction, decodeObject, type Language } from "@portal/contracts";
import { APIError } from "better-auth/api";
import { sql } from "drizzle-orm";
import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import type postgres from "postgres";
import { mailRoute, type Route } from "../mail/config.ts";
import { queueCode, type Vault } from "../mail/content.ts";
import { authority, codeMinutes, portal } from "./auth.ts";

type Checkout = ReturnType<typeof import("../checkout/service.ts").checkout>;
type BrowserCheckout = Pick<Checkout, "customer" | "recordDocument"> & {
  routed?: Pick<NonNullable<Checkout["routed"]>, "scope" | "invoice"> | undefined;
};
export interface LocalServices {
  database: postgres.Sql;
  catalog?: (signal: AbortSignal) => Promise<unknown>;
  catalogDesk?: boolean;
  ledger?: boolean;
  financialResource?: (resource: string) => boolean;
  financeStatus?: NonNullable<Checkout["financeStatus"]>;
  finance?: (
    scope: string,
    input: import("../checkout/finance.ts").StaffInstruction,
  ) => Promise<unknown>;
  checkout?: (scope: string) => BrowserCheckout | undefined;
  // Private, in-process issuer. The browser cannot supply the assertion.
  identify: (issuer: "github" | "google" | "staff", nonce: string) => unknown;
  codeProtection?: { route: Route; vault: Pick<Vault, "seal">; authoritySecret: string };
  // Synchronous test capture only. Never substitute network I/O here.
  capture: (mail: LocalMail) => void;
}
// Capture and HodeConnect REST v2 are mutually exclusive per intent.
export type LocalMail = { to: string; language: Language } & (
  | { purpose: "sign-in" | "recovery"; code: string; validMinutes: typeof codeMinutes; id?: never }
  | {
      purpose: "device-connected" | "device-disconnected";
      id: string;
      label: string;
      deviceRef: string;
      code?: never;
    }
);
export type DB = PostgresJsDatabase;
export type Auth = ReturnType<typeof authority>;
export function reply(data: unknown, status = 200, cookies?: Response) {
  const response = Response.json(data, { status, headers: { "cache-control": "no-store" } });
  for (const value of cookies?.headers.getSetCookie() ?? [])
    response.headers.append("set-cookie", value);
  return response;
}
export function refuse(reason = "denied", status = 403) {
  return reply({ error: reason }, status);
}
export async function claim(db: DB, event: string) {
  return (
    (
      await db.execute(
        sql`insert into identity.claims(event) values(${event}) on conflict do nothing`,
      )
    ).count === 1
  );
}
// Throw to roll back a partially provisioned identity on a concurrent conflict.
export class IdentityConflict extends Error {}
export class InactiveMember extends Error {}
// A campaign journal insert may outlast the session. Roll back the effect with the decision.
export class StaffSessionExpired extends Error {}
// Fetch the shared snapshot outside identity locks. Select a plan only in the authorized view.
// Bound actual work even when a reader ignores abort. A replacement reader
// starts with its own capacity, independent of the retired reader's promises.
type CatalogReader = NonNullable<LocalServices["catalog"]>;
const pendingCatalog = new WeakMap<CatalogReader, number>();
async function optionalInventory(readCatalog: CatalogReader) {
  const count = pendingCatalog.get(readCatalog) ?? 0;
  if (count >= 3) return;
  const control = new AbortController();
  const expired = Promise.withResolvers<undefined>();
  const timer = setTimeout(() => {
    expired.resolve(undefined);
    control.abort();
  }, 500);
  pendingCatalog.set(readCatalog, count + 1);
  try {
    const read = Promise.resolve()
      .then(() => readCatalog(control.signal))
      .finally(() => pendingCatalog.set(readCatalog, (pendingCatalog.get(readCatalog) ?? 1) - 1));
    return await Promise.race([read, expired.promise]);
  } catch {
    return;
  } finally {
    clearTimeout(timer);
  }
}
export function endpoint(
  services: LocalServices,
  origin: string,
  handle: (
    db: DB,
    auth: Auth,
    headers: Headers,
    body: unknown,
    services: LocalServices,
    inventory?: unknown,
  ) => Promise<Response>,
) {
  const app = new Hono();
  const store = drizzle(services.database);
  const protection = origin === portal ? services.codeProtection : undefined;
  const route = protection && mailRoute.safeParse(protection.route).data;
  const secret = protection?.authoritySecret ?? crypto.randomUUID() + crypto.randomUUID();
  if (
    protection &&
    (route?.family !== "identity" ||
      route.environment !== "development" ||
      !/^[\w-]{43}$/.test(secret) ||
      Buffer.from(secret, "base64url").toString("base64url") !== secret)
  )
    throw new Error("Invalid identity configuration");
  app.onError((error) => {
    if (error instanceof InactiveMember) return refuse();
    if (error instanceof StaffSessionExpired) return refuse("session", 401);
    if (error instanceof IdentityConflict) return refuse("conflict", 409);
    if (error instanceof APIError && error.statusCode === 401) return refuse("session", 401);
    if (error instanceof APIError && [400, 403].includes(error.statusCode)) return refuse();
    return refuse("unavailable", 503);
  });
  app.use("*", bodyLimit({ maxSize: 8192, onError: () => refuse("invalid", 413) }));
  app.post("/", async (c) => {
    const req = c.req.raw;
    if (
      new URL(req.url).origin !== origin ||
      req.headers.get("origin") !== origin ||
      req.headers.get("content-type") !== "application/json"
    )
      return refuse();
    const body = decodeObject(new Uint8Array(await req.arrayBuffer()));
    if (!body || typeof body !== "object") return refuse("invalid", 400);
    const headers = new Headers({ cookie: req.headers.get("cookie") ?? "", origin });
    if (
      req.headers
        .get("accept")
        ?.split(",")
        .some((part) => {
          const [type, ...params] = part
            .toLowerCase()
            .split(";")
            .map((s) => s.trim());
          if (type !== "application/pdf") return false;
          const quality = params.find((p) => p.startsWith("q="));
          return !quality || Number(quality.slice(2)) > 0;
        })
    )
      headers.set("accept", "application/pdf");
    const mail: LocalMail[] = [];
    const intent =
      origin === portal && "action" in body && (body.action === "send" || body.action === "verify")
        ? customerAction.safeParse(body).data
        : undefined;
    const challenge = intent?.action === "send" || intent?.action === "verify" ? intent : undefined;
    const inventory =
      origin === portal &&
      headers.get("cookie") &&
      "action" in body &&
      body.action === "view" &&
      services.catalog
        ? await optionalInventory(services.catalog)
        : undefined;
    const response = await store.transaction(async (db) => {
      await db.execute(sql`set local lock_timeout='2s'`);
      await db.execute(sql`set local statement_timeout='3s'`);
      const auth = authority(
        db,
        origin,
        secret,
        (email, code) => {
          if (intent?.action !== "send" || intent.email !== email) throw new Error("denied");
          mail.push({
            purpose: intent.recovery ? "recovery" : "sign-in",
            to: email,
            code,
            validMinutes: codeMinutes,
            language: intent.language,
          });
        },
        challenge,
      );
      const result = await handle(db, auth, headers, body, services, inventory);
      if (result.ok && mail[0] && (await queueCode(db, mail[0], protection?.vault, route)))
        mail.length = 0;
      // Commit a consumed failed attempt even when the caller stops waiting.
      if (req.signal.aborted && result.ok) throw new Error("cancelled");
      return result;
    });
    if (response.ok) for (const message of mail) services.capture(message);
    return response;
  });
  return app;
}
