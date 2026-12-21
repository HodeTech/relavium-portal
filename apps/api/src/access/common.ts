import { decodeObject } from "@portal/contracts";
import { sql } from "drizzle-orm";
import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import type postgres from "postgres";
import { authority, portal } from "./auth.ts";

export interface LocalServices {
  database: postgres.Sql;
  // Private, in-process issuer. The browser cannot supply the assertion.
  identify: (issuer: "github" | "google" | "staff", nonce: string) => unknown;
  capture: (mail: Mail) => void;
}
export interface Mail {
  id?: string;
  to: string;
  subject: string;
  body: string;
  language: "en" | "tr";
  code?: string;
}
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
export function endpoint(
  services: LocalServices,
  origin: string,
  handle: (
    db: DB,
    auth: Auth,
    headers: Headers,
    body: unknown,
    services: LocalServices,
  ) => Promise<Response>,
) {
  const app = new Hono();
  const store = drizzle(services.database);
  const secret = crypto.randomUUID() + crypto.randomUUID();
  app.onError(() => refuse("unavailable", 503));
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
    if (!body) return refuse("invalid", 400);
    const headers = new Headers({ cookie: req.headers.get("cookie") ?? "", origin });
    const mail: Mail[] = [];
    const response = await store.transaction(async (db) => {
      await db.execute(sql`set local lock_timeout='2s'`);
      await db.execute(sql`set local statement_timeout='3s'`);
      const auth = authority(db, origin, secret, (email, code) => {
        if (origin !== portal) throw new Error("denied");
        const tr = typeof body === "object" && "language" in body && body.language === "tr";
        mail.push({
          to: email,
          code,
          language: tr ? "tr" : "en",
          subject: tr ? "Relavium Access giriş kodu" : "Relavium Access sign-in code",
          body: tr
            ? `Giriş kodunuz: ${code}. 5 dakika geçerlidir. Bu kod CLI cihazınızı bağlamaz. Kimseyle paylaşmayın.`
            : `Your sign-in code is ${code}. It expires in 5 minutes. It cannot connect a CLI device. Never share it.`,
        });
      });
      const result = await handle(db, auth, headers, body, services);
      if (req.signal.aborted) throw new Error("cancelled");
      return result;
    });
    if (response.ok) for (const message of mail) services.capture(message);
    return response;
  });
  return app;
}
