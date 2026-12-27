import { request } from "node:https";
import { Readable } from "node:stream";
import { z } from "zod";
import { mailRoute, type Route } from "./config.ts";
import { MailFault, type Peer, timeout } from "./rest.ts";

// Offline handoff only. The assignment must come from the approved product
// network record. No DNS lookup, secret loading or socket is available here.
const assignment = z.strictObject({
  scope: z.string(),
  generation: z.int().positive(),
  expires: z.int().positive(),
  origin: z
    .string()
    .max(261)
    .refine((value) => {
      if (!z.url({ protocol: /^https$/, hostname: z.regexes.domain }).safeParse(value).success)
        return false;
      const target = new URL(value);
      return value === target.origin && !target.port && !target.hostname.endsWith(".invalid");
    }),
  address: z.ipv4().refine((ip) => /^(?:10\.|172\.(?:1[6-9]|2\d|3[01])\.|192\.168\.)/.test(ip)),
});
export function privateTarget(route: Route, raw: unknown, now: number) {
  const plan = assignment.safeParse(raw).data;
  if (
    !plan ||
    plan.scope !== mailRoute.safeParse(route).data?.scope ||
    !Number.isSafeInteger(now) ||
    plan.expires <= now + timeout
  )
    throw new MailFault("configuration");
  return Object.freeze({ ...plan, hostname: new URL(plan.origin).hostname, port: 443 as const });
}

type Lab = Readonly<{ scope: string; port: number; ca: Buffer; cert: Buffer; key: Buffer }>;
const loopback = "127.0.0.1";
function response(res: import("node:http").IncomingMessage) {
  const headers = new Headers();
  for (const name of ["content-type", "x-request-id", "retry-after"]) {
    const value = res.headers[name];
    if (typeof value === "string") headers.set(name, value);
  }
  if (!res.statusCode || [204, 205, 304].includes(res.statusCode)) {
    res.destroy();
    throw new MailFault("invalid");
  }
  // Node and DOM expose different BYOB overloads for this byte stream.
  return new Response(Readable.toWeb(res) as unknown as ReadableStream<Uint8Array>, {
    status: res.statusCode,
    headers,
  });
}

// This is the only socket adapter in the rehearsal. Even a valid private
// assignment cannot change its destination. Do not reuse it in the field.
export function laboratory({ scope, port, ca, cert, key }: Lab): Peer["exchange"] {
  if (
    !Number.isInteger(port) ||
    port < 1 ||
    port > 65535 ||
    !/^hodetech\/relavium\/portal-(?:identity|device|billing)\/development$/.test(scope) ||
    ![ca, cert, key].every((v) => Buffer.isBuffer(v) && v.length > 0)
  )
    throw new MailFault("configuration");
  return async (req) => {
    const url = new URL(req.url);
    if (
      url.origin !== "https://hodeconnect.invalid" ||
      !url.pathname.startsWith("/v2/") ||
      req.headers.get("x-hodeconnect-expected-scope") !== scope ||
      req.redirect !== "error" ||
      !["GET", "POST"].includes(req.method)
    )
      throw new MailFault("configuration");
    const body = req.body ? await req.text() : undefined;
    return new Promise<Response>((resolve, reject) => {
      const socket = request(
        {
          hostname: loopback,
          port,
          ca,
          cert,
          key,
          agent: false,
          minVersion: "TLSv1.3",
          rejectUnauthorized: true,
          signal: req.signal,
          method: req.method,
          path: url.pathname + url.search,
          headers: Object.fromEntries(req.headers),
        },
        (res) => {
          try {
            resolve(response(res));
          } catch {
            res.destroy();
            reject(new MailFault("invalid"));
          }
        },
      );
      socket.on("error", () => reject(new MailFault("unconfirmed")));
      socket.end(body);
    });
  };
}
