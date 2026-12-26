import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { Denied, requireThat } from "../../ledger/model.ts";
import { type Envelope, type Notification, reference } from "../merchant.ts";

const charge = z.object({
  payload_type: z.literal("Payment"),
  payment_id: reference,
  status: z.string(),
  metadata: z.object({ portal_payment: z.uuid().optional() }).optional(),
  charge_type: z.literal("new").nullish(),
  is_update_payment_method: z.literal(false),
  total_amount: z.int().positive().optional(),
  tax: z.int().nonnegative().nullish(),
  currency: z.string().length(3).optional(),
  checkout_session_id: reference.nullish(),
  payment_method_id: reference.nullish(),
  subscription_id: reference.nullish(),
  billing: z.object({ country: z.string().length(2) }).optional(),
  subscription_ids: z.array(reference).optional(),
  service_periods: z
    .array(
      z.object({
        subscription_id: reference,
        starts_at: z.iso.datetime({ offset: true }),
        ends_at: z.iso.datetime({ offset: true }),
        proration_factor: z.string(),
      }),
    )
    .optional(),
  product_cart: z
    .array(
      z.object({
        product_id: reference,
        quantity: z.literal(1),
        amount: z.int().nonnegative().nullish(),
      }),
    )
    .max(1)
    .nullish(),
});
// Retain evidence of a non-initial payment without retaining raw financial records.
const empty = z.array(z.never()).nullish();
const initial = z.object({
  retry_attempt: z.literal(0).optional(),
  includes_usage: z.literal(false).optional(),
  is_multi_subscription: z.literal(false).optional(),
  refunds: empty,
  disputes: empty,
  discounts: empty,
  refund_status: z.null().optional(),
  discount_id: z.null().optional(),
  product_cart: z.array(z.object({ addons: empty })).nullish(),
});
const message = z.object({
  business_id: reference,
  type: z.string().max(80),
  timestamp: z.iso.datetime({ offset: true }),
  data: z.unknown(),
});
const reversal = z.discriminatedUnion("payload_type", [
  z.object({ payload_type: z.literal("Refund"), payment_id: reference, refund_id: reference }),
  z.object({ payload_type: z.literal("Dispute"), payment_id: reference, dispute_id: reference }),
]);
const statuses = new Map([
  ["succeeded", "paid"],
  ["failed", "declined"],
  ["cancelled", "cancelled"],
] as const);

function paymentNotification(
  msg: z.infer<typeof message>,
  base: Pick<Notification, "delivery" | "fingerprint" | "customer">,
  at: number,
): Notification {
  const data = charge.parse(msg.data);
  const status = z.enum(["succeeded", "failed", "cancelled"]).parse(data.status);
  requireThat(msg.type === `payment.${status}`, "event");
  const kind = statuses.get(status);
  requireThat(kind);
  const correlation = data.metadata?.portal_payment;
  const item = data.product_cart?.[0];
  const ids = data.subscription_ids,
    periods = data.service_periods;
  const period = periods?.[0];
  const consistent =
    initial.safeParse(msg.data).success &&
    (!ids ||
      (ids.length === (data.subscription_id ? 1 : 0) &&
        ids[0] === (data.subscription_id ?? undefined))) &&
    (!periods ||
      (periods.length <= 1 &&
        (!period ||
          (period.subscription_id === data.subscription_id && period.proration_factor === "1"))));
  const details = {
    country: data.billing?.country,
    recurring: data.charge_type === undefined ? undefined : data.charge_type === "new",
    period: period
      ? ([Date.parse(period.starts_at), Date.parse(period.ends_at)] as [number, number])
      : undefined,
    currency: data.currency,
    total: data.total_amount,
    tax: data.tax === null ? 0 : data.tax,
    session: data.checkout_session_id ?? undefined,
    product: item?.product_id,
    amount: item?.amount ?? undefined,
    method: data.payment_method_id ?? undefined,
    subscription: data.subscription_id ?? undefined,
  };
  return {
    ...base,
    ...(correlation ? { correlation } : {}),
    signal: { payment: data.payment_id, kind: consistent ? kind : "review", at, details },
  };
}
export function verifier(business: string, brand: string, keys: readonly Uint8Array[]) {
  // Keys are decoded bytes supplied by the private harness. No secret lookup.
  requireThat(
    keys.length > 0 && keys.length <= 2 && keys.every((k) => k.length >= 24 && k.length <= 128),
    "key",
  );
  const secrets = keys.map((k) => Buffer.from(k));
  function verify({ body, headers }: Envelope, now: number): Notification {
    const delivery = reference.safeParse(headers.get("webhook-id")).data;
    const ts = headers.get("webhook-timestamp");
    const signatures = headers.get("webhook-signature");
    requireThat(
      delivery &&
        Number.isSafeInteger(now) &&
        ts &&
        /^\d{10}$/.test(ts) &&
        Math.abs(Math.floor(now / 1000) - Number(ts)) <= 300 &&
        signatures &&
        signatures.length <= 1024 &&
        body.length > 0 &&
        body.length <= 262144,
      "signature",
    );
    const candidates = signatures
      .split(" ")
      .filter((v) => /^v1,[a-zA-Z0-9+/]{43}=$/.test(v))
      .map((v) => Buffer.from(v.slice(3), "base64"));
    let valid = false;
    for (const key of secrets) {
      const mac = createHmac("sha256", key).update(`${delivery}.${ts}.`).update(body).digest();
      for (const candidate of candidates) valid = timingSafeEqual(mac, candidate) || valid;
    }
    requireThat(valid, "signature");
    const decoded = new TextDecoder("utf-8", { fatal: true }).decode(body);
    const msg = message.parse(JSON.parse(decoded));
    requireThat(msg.business_id === business, "merchant");
    const at = Date.parse(msg.timestamp);
    const fingerprint = createHash("sha256").update(body).digest("hex");
    const { customer, business_id, brand_id } = z
      .object({
        customer: z.object({ customer_id: reference }).optional(),
        business_id: reference.optional(),
        brand_id: reference.optional(),
      })
      .parse(msg.data);
    requireThat(
      (!brand_id || brand_id === brand) && (!business_id || business_id === business),
      "merchant",
    );
    const base = { delivery, fingerprint, ...(customer ? { customer: customer.customer_id } : {}) };
    if (msg.type.startsWith("payment.")) {
      return paymentNotification(msg, base, at);
    }
    const data = reversal.parse(msg.data);
    const supported =
      data.payload_type === "Refund"
        ? /^refund\.(succeeded|failed)$/
        : /^dispute\.(opened|challenged|accepted|cancelled|expired|won|lost)$/;
    requireThat(supported.test(msg.type), "event");
    return {
      ...base,
      signal: {
        payment: data.payment_id,
        kind: "review",
        at,
        claim:
          data.payload_type === "Refund"
            ? { kind: "refund", id: data.refund_id, status: msg.type }
            : { kind: "dispute", id: data.dispute_id, status: msg.type },
      },
    };
  }
  return (envelope: Envelope, now: number) => {
    try {
      return verify(envelope, now);
    } catch (err) {
      if (err instanceof Denied) throw err;
      throw new Denied("event");
    }
  };
}
