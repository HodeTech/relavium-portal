import { createHash } from "node:crypto";
import { z } from "zod";
import { Denied, requireThat } from "../../ledger/model.ts";
import { type Merchant, reference } from "../merchant.ts";
import { verifier } from "./events.ts";
import { channel, configuration, type Exchange, preflight, product, request } from "./protocol.ts";
import { invoice, read } from "./read.ts";
import { compare, inspect } from "./reports.ts";

const created = z.object({
  session_id: reference,
  checkout_url: z.string().max(1024).nullish(),
  payment_id: reference.nullish(),
});

// The host is deliberately outside the protocol. This profile only admits
// offline continuations, never a server-provided arbitrary redirect.
export function dodo(input: unknown, exchange: Exchange, keys: readonly Uint8Array[]): Merchant {
  const c = configuration.parse(input);
  const call = channel(exchange);
  const sessions = new Map<string, { until: number; url: string }>();
  const version = createHash("sha256")
    .update(JSON.stringify([c.brand, c.plans, c.topup]))
    .digest("hex");
  return {
    scope: c.scope,
    issuer: `dodo_private_${c.business}`,
    customer: c.customer,
    version,
    method(index) {
      const grant = c.grants[index];
      requireThat(grant !== undefined, "method");
      return grant;
    },
    product: (q) => product(c, q),
    prepare: (p) => preflight(call, p),
    async start(p) {
      const response = created.parse(await call("/checkouts", request(p), p.payment));
      const session = response.session_id;
      if (p.method) {
        requireThat(!response.checkout_url && response.payment_id, "merchant");
        return { session, payment: response.payment_id };
      }
      const url = response.checkout_url;
      requireThat(
        !response.payment_id && url && /^https:\/\/checkout\.invalid\/[A-Za-z0-9_-]+$/.test(url),
        "merchant",
      );
      sessions.clear();
      sessions.set(session, { url, until: p.authorized + 15 * 60000 });
      return { session };
    },
    continuation(id, now) {
      const row = sessions.get(id);
      if (!row || row.until <= now) return;
      return row.url;
    },
    verify: verifier(c.business, c.brand, keys),
    async read(p, proof) {
      try {
        return await read(call, c, p, proof);
      } catch {
        return { state: "pending", links: {} };
      }
    },
    async compare(p, batch) {
      try {
        return await compare(call, p, batch);
      } catch {
        return false;
      }
    },
    async inspect(p, claim) {
      try {
        return await inspect(call, c, p, claim);
      } catch {
        throw new Denied("case");
      }
    },
    async invoice(p) {
      try {
        return await invoice(call, c, p);
      } catch {
        throw new Denied("document");
      }
    },
  };
}
