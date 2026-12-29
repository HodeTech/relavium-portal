import type postgres from "postgres";
import { privateStaff } from "../../apps/api/src/main.ts";
import { admin } from "./identity.ts";
import { rehearsal } from "./lab.ts";
export function directory(
  database: postgres.Sql,
  factory = privateStaff,
  catalogDesk = true,
  finance?: import("../../apps/api/src/access/common.ts").LocalServices["finance"],
  active?: () => string | undefined,
  financeStatus?: import("../../apps/api/src/access/common.ts").LocalServices["financeStatus"],
) {
  let next: unknown;
  const api = factory(rehearsal, {
    database,
    catalogDesk,
    ...(finance
      ? { finance, financialResource: (resource: string) => !active || active() === resource }
      : {}),
    ...(financeStatus ? { financeStatus } : {}),
    ledger: true,
    capture() {
      throw new Error("unexpected delivery");
    },
    identify(issuer, nonce) {
      const data = next;
      next = undefined;
      if (!data || typeof data !== "object") return null;
      return {
        issuer,
        nonce,
        audience: admin,
        event: crypto.randomUUID(),
        method: "passkey",
        userVerified: true,
        verified: true,
        expires: Date.now() + 30000,
        ...data,
      };
    },
  });
  return {
    api,
    verify(subject: string, overrides: object = {}) {
      next = { subject, ...overrides };
    },
    request: (body: unknown, cookie = "", origin = admin) =>
      api.request(`${admin}/private/v1/staff`, {
        method: "POST",
        headers: { "content-type": "application/json", cookie, origin },
        body: JSON.stringify(body),
      }),
  };
}
