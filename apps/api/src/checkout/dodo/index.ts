import { createHash } from "node:crypto";
import { z } from "zod";
import { Denied, requireThat } from "../../ledger/model.ts";
import { type Merchant, reference } from "../merchant.ts";
import { verifier } from "./events.ts";
import {
  accepts,
  channel,
  configuration,
  type Exchange,
  preflight,
  product,
  RetryRead,
  request,
} from "./protocol.ts";
import { invoice, locate, read } from "./read.ts";
import { compare, inspect } from "./reports.ts";

const created = z.object({
  session_id: reference,
  checkout_url: z.string().max(1024).nullish(),
  payment_id: reference.nullish(),
});

// The host is deliberately outside the protocol. This profile only admits
// offline continuations, never a server-provided arbitrary redirect.
export function dodo(
  input: unknown,
  exchange: Exchange,
  keys: readonly Uint8Array[],
  // A retained independent payment index, scoped to this private enrollment.
  findPayment?: (correlation: string) => string | undefined,
): Merchant {
  const c = configuration.parse(input);
  const call = channel(exchange);
  const version = createHash("sha256")
    .update(JSON.stringify(["private-v2", c]))
    .digest("hex");
  return {
    scope: c.scope,
    issuer: `dodo_private_${c.business}`,
    customer: c.customer,
    version,
    methodCapacity: c.grants.length,
    accepts: (profile) => accepts(c, profile),
    locate: (payment) => locate(call, c, payment),
    method(index) {
      const grant = c.grants[index];
      requireThat(grant !== undefined, "method");
      return grant;
    },
    product: (q) => product(c, q),
    prepare: (p) => preflight(call, c, p),
    async start(p) {
      const response = created.parse(await call("/checkouts", request(c, p), p.payment));
      const session = response.session_id;
      if (p.method) {
        requireThat(!response.checkout_url && response.payment_id, "merchant");
        return { session, payment: response.payment_id };
      }
      requireThat(
        !response.payment_id && response.checkout_url === `https://checkout.invalid/${session}`,
        "merchant",
      );
      return { session };
    },
    continuation(id, authorized, now) {
      return now < authorized + 15 * 60000 ? `https://checkout.invalid/${id}` : undefined;
    },
    verify: verifier(c.business, c.brand, keys),
    async read(p, proof, now) {
      try {
        const candidate =
          !proof && !p.links.payment && !p.links.session ? findPayment?.(p.payment) : undefined;
        return await read(call, c, p, proof, now, candidate && reference.parse(candidate));
      } catch (err) {
        return { state: err instanceof RetryRead ? "pending" : "review", links: {} };
      }
    },
    async compare(p, batch) {
      try {
        return await compare(call, c, p, batch);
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
