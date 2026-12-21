import type postgres from "postgres";
import type { LocalServices, Mail } from "../../apps/api/src/access/common.ts";
import { privateAccounts } from "../../apps/api/src/main.ts";
import { rehearsal } from "./lab.ts";
export const portal = "https://portal.invalid";
export const admin = "https://admin.invalid";
export function lab(database: postgres.Sql, factory = privateAccounts) {
  const messages: Mail[] = [];
  let next: Record<string, unknown> | undefined;
  const services: LocalServices = {
    database,
    identify(issuer, nonce) {
      const claim = next;
      next = undefined;
      if (!claim) return null;
      return {
        issuer,
        nonce,
        audience: portal,
        event: crypto.randomUUID(),
        expires: Date.now() + 30000,
        verified: true,
        ...claim,
      };
    },
    capture(mail) {
      if (!mail.id || !messages.some((item) => item.id === mail.id)) messages.push(mail);
    },
  };
  const api = factory(rehearsal, services);
  function request(body: unknown, cookie = "", origin = portal, path = "account") {
    return api.request(`${portal}/private/v1/${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", origin, cookie },
      body: JSON.stringify(body),
    });
  }
  return {
    api,
    services,
    request,
    messages,
    offer(email: string, subject: string, extra: Record<string, unknown> = {}) {
      next = { email, subject, ...extra };
    },
  };
}
