import type { Quote } from "@portal/contracts/checkout";
import { z } from "zod";
import { Denied, requireThat } from "../../ledger/model.ts";
import { type Purchase, reference } from "../merchant.ts";

const sku = z.strictObject({ month: reference, year: reference });
export const configuration = z
  .strictObject({
    scope: z.uuid(),
    business: reference.max(80),
    brand: reference,
    customer: reference,
    // Catalog keys are immutable. Each entry is a separate USD product.
    plans: z.strictObject({ One: sku, Plus: sku, Pro: sku, Ultra: sku, Max: sku }),
    topup: reference,
    // Enrollment grants are supplied by the isolated vault. Null selects hosted checkout.
    grants: z.array(reference.nullable()).max(64),
  })
  .refine(
    (c) =>
      new Set([...Object.values(c.plans).flatMap((s) => [s.month, s.year]), c.topup]).size === 11,
  );
export type Config = z.infer<typeof configuration>;
export type Exchange = (command: {
  method: "GET" | "POST";
  path: string;
  headers: Record<string, string>;
  body?: object;
  signal: AbortSignal;
}) => Promise<{ status: number; media: string; body: unknown }>;

// In-process exchanges only. No host, credentials or transport defaults.
export function channel(exchange: Exchange) {
  return async (path: string, body?: object, key?: string, pdf = false) => {
    const abort = new AbortController();
    let timeout: ReturnType<typeof setTimeout> | undefined;
    try {
      const reply = await Promise.race([
        exchange({
          method: body ? "POST" : "GET",
          path,
          headers: {
            Accept: pdf ? "application/pdf" : "application/json",
            ...(body ? { "Content-Type": "application/json" } : {}),
            ...(key ? { "Idempotency-Key": key } : {}),
          },
          ...(body ? { body } : {}),
          signal: abort.signal,
        }),
        new Promise<never>((_, reject) => {
          timeout = setTimeout(() => {
            abort.abort();
            reject(new Denied("merchant"));
          }, 4000);
        }),
      ]);
      requireThat(
        reply.status >= 200 &&
          reply.status < 300 &&
          reply.media.split(";")[0] === (pdf ? "application/pdf" : "application/json"),
        "merchant",
      );
      return reply.body;
    } catch {
      throw new Denied("merchant");
    } finally {
      clearTimeout(timeout);
    }
  };
}
export type Channel = ReturnType<typeof channel>;
export function product(c: Config, q: Quote) {
  const item = q.item;
  return item.kind === "subscription"
    ? c.plans[item.plan][item.months === 1 ? "month" : "year"]
    : c.topup;
}

export function request(p: Purchase) {
  const { quote: q } = p;
  requireThat(p.method || q.item.kind !== "automatic", "method");
  const cart = {
    product_id: p.product,
    quantity: 1,
    ...(q.item.kind === "subscription" ? {} : { amount: q.principal }),
  };
  return {
    customer: { customer_id: p.customer },
    billing_address: { country: q.profile.country },
    ...(q.profile.kind === "business" ? { customer_business_name: q.profile.recipient } : {}),
    billing_currency: "USD",
    product_cart: [cart],
    metadata: { portal_payment: p.payment },
    feature_flags: {
      allow_currency_selection: false,
      allow_discount_code: false,
      allow_customer_editing_country: false,
      allow_customer_editing_name: false,
      allow_customer_editing_email: false,
      allow_customer_editing_business_name: false,
      allow_tax_id: false,
    },
    ...(p.method
      ? { confirm: true, payment_method_id: p.method }
      : {
          session_expires_in_minutes: 15,
          return_url: "https://portal.invalid/account#billing",
          cancel_url: "https://portal.invalid/account#billing",
          show_saved_payment_methods: false,
        }),
  };
}

const amount = z.int().nonnegative();
const split = z.object({
  discount: z.literal(0),
  subtotal: amount,
  tax: amount.nullish(),
  total_amount: amount,
});
const preview = z.object({
  billing_country: z.string(),
  currency: z.literal("USD"),
  is_byop: z.literal(false),
  payment_method_required: z.literal(true),
  trial_period_days: z.literal(0).nullish(),
  trial_amount: z.literal(0).nullish(),
  total_tax: amount.nullish(),
  current_breakup: split,
  recurring_breakup: split.nullish(),
  product_cart: z
    .array(
      z.object({
        product_id: reference,
        quantity: z.literal(1),
        currency: z.literal("USD"),
        is_subscription: z.boolean(),
        is_usage_based: z.literal(false),
        tax_inclusive: z.literal(false),
        credit_entitlements: z.array(z.never()).length(0),
        meters: z.array(z.never()).length(0),
        addons: z.array(z.never()).length(0).nullish(),
      }),
    )
    .length(1),
});
const methods = z.object({
  items: z
    .array(
      z.object({
        payment_method_id: reference,
        vault_stored: z.boolean(),
        recurring_enabled: z.boolean().nullish(),
      }),
    )
    .max(100),
});
export async function preflight(call: Channel, p: Purchase) {
  const { quote: q } = p;
  const recurring = q.item.kind === "subscription";
  if (p.method) {
    const list = methods.parse(await call(`/customers/${p.customer}/payment-methods`));
    const found = list.items.filter((row) => row.payment_method_id === p.method);
    requireThat(
      found.length === 1 &&
        found[0]?.vault_stored &&
        (!(recurring || q.item.kind === "automatic") || found[0].recurring_enabled),
      "method",
    );
  }
  const x = preview.parse(await call("/checkouts/preview", request(p)));
  const item = x.product_cart[0];
  requireThat(
    x.billing_country === q.profile.country &&
      item?.product_id === p.product &&
      item.is_subscription === recurring,
    "merchant",
  );
  const matches = (v: z.infer<typeof split>) =>
    v.subtotal === q.principal &&
    (v.tax ?? 0) === q.total - q.principal &&
    v.total_amount === q.total;
  requireThat(
    matches(x.current_breakup) &&
      (x.total_tax ?? 0) === q.total - q.principal &&
      (recurring ? x.recurring_breakup && matches(x.recurring_breakup) : !x.recurring_breakup),
    "price",
  );
}
