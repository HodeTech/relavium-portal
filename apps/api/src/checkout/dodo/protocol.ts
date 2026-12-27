import type { Quote } from "@portal/contracts/checkout";
import { z } from "zod";
import { Denied, requireThat } from "../../ledger/model.ts";
import { anniversary } from "../../ledger/windows.ts";
import { type Purchase, reference } from "../merchant.ts";

const sku = z.strictObject({ month: reference, year: reference });
export const configuration = z
  .strictObject({
    scope: z.uuid().toLowerCase(),
    business: reference.max(80),
    brand: reference,
    customer: reference,
    recipient: z.strictObject({
      name: z.string().min(1).max(80),
      country: z.string().regex(/^[A-Z]{2}$/),
      zipcode: z.string().regex(/^[A-Za-z0-9 -]{2,16}$/),
      taxId: reference.optional(),
    }),
    // Catalog keys are immutable. Each entry is a separate USD product.
    plans: z.strictObject({ One: sku, Plus: sku, Pro: sku, Ultra: sku, Max: sku }),
    topup: reference,
    // Enrollment grants are supplied by the isolated vault. Null selects hosted checkout.
    grants: z
      .array(reference.nullable())
      .max(64)
      .refine((v) => new Set(v).size === v.length),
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
      if (reply.status === 408 || reply.status === 429 || reply.status >= 500) {
        throw new RetryRead("merchant");
      }
      requireThat(
        reply.status >= 200 &&
          reply.status < 300 &&
          reply.media.split(";")[0] === (pdf ? "application/pdf" : "application/json"),
        "merchant",
      );
      return reply.body;
    } catch (error) {
      if (error instanceof Denied && !abort.signal.aborted) throw error;
      throw new RetryRead("merchant");
    } finally {
      clearTimeout(timeout);
    }
  };
}
export type Channel = ReturnType<typeof channel>;
export class RetryRead extends Denied {}
export function product(c: Config, q: Quote) {
  requireThat(!q.benefits, "merchant");
  const item = q.item;
  if (item.kind !== "subscription") return c.topup;
  return c.plans[item.plan][item.months === 1 ? "month" : "year"];
}

export function accepts(c: Config, profile: Quote["profile"]) {
  return (
    c.recipient.name === profile.recipient &&
    c.recipient.country === profile.country &&
    (profile.kind === "business") === !!c.recipient.taxId
  );
}

export function request(c: Config, p: Purchase) {
  const { quote: q } = p;
  requireThat(
    c.scope === q.scope && c.customer === p.customer && product(c, q) === p.product,
    "merchant",
  );
  requireThat(c.grants.includes(p.method) && (p.method || q.item.kind !== "automatic"), "method");
  const recipient = c.recipient;
  requireThat(accepts(c, q.profile), "recipient");
  const cart = {
    product_id: p.product,
    quantity: 1,
    ...(q.item.kind === "subscription" ? {} : { amount: q.principal }),
  };
  return {
    customer: { customer_id: p.customer },
    billing_address: { country: q.profile.country, zipcode: recipient.zipcode },
    minimal_address: true,
    ...(q.profile.kind === "business"
      ? { customer_business_name: q.profile.recipient, tax_id: recipient.taxId }
      : {}),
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
      allow_tax_id: q.profile.kind === "business",
      allow_customer_editing_tax_id: false,
      allow_customer_editing_zipcode: false,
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
const none = z.array(z.never()).length(0);
const date = z.iso.datetime({ offset: true });
const preview = z.object({
  total_price: amount,
  tax_id_err_msg: z.null().optional(),
  tax_id_business_name: z.string().nullish(),
  next_billing_date: date.nullish(),
  future_payments: none.nullish(),
  subscriptions: z
    .array(
      z.object({
        product_id: reference,
        amount_due_now: amount,
        recurring_amount: amount,
        tax_due_now: amount.nullish(),
        recurring_tax: amount.nullish(),
        next_billing_date: date.nullish(),
        future_payments: none.nullish(),
        trial_period_days: z.literal(0).nullish(),
      }),
    )
    .max(1)
    .nullish(),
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
        amount: amount.nullish(),
        currency: z.literal("USD"),
        og_currency: z.literal("USD"),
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
const basePrice = z.object({
  currency: z.literal("USD"),
  price: amount,
  discount: z.literal(0).nullish(),
  discount_bps: z.literal(0).nullish(),
  purchasing_power_parity: z.literal(false).nullish(),
  tax_inclusive: z.literal(false).nullish(),
});
const offer = z.object({
  product_id: reference,
  business_id: reference,
  brand_id: reference,
  license_key_enabled: z.literal(false),
  digital_product_delivery: z.null().optional(),
  credit_entitlements: none,
  entitlements: none,
  addons: none.nullish(),
  is_recurring: z.boolean(),
  price: z.discriminatedUnion("type", [
    basePrice.extend({ type: z.literal("one_time_price"), pay_what_you_want: z.literal(true) }),
    basePrice.extend({
      type: z.literal("recurring_price"),
      payment_frequency_interval: z.enum(["Month", "Year"]),
      payment_frequency_count: z.literal(1),
      trial_period_days: z.literal(0).nullish(),
      trial_amount: z.literal(0).nullish(),
    }),
  ]),
});
async function checkOffer(call: Channel, c: Config, p: Purchase) {
  const q = p.quote;
  const recurring = q.item.kind === "subscription";
  const sku = offer.parse(await call(`/products/${p.product}`));
  requireThat(
    sku.business_id === c.business &&
      sku.brand_id === c.brand &&
      sku.product_id === p.product &&
      sku.is_recurring === recurring,
    "product",
  );
  if (q.item.kind === "subscription") {
    requireThat(
      sku.price.type === "recurring_price" &&
        sku.price.price === q.principal &&
        sku.price.payment_frequency_interval === (q.item.months === 1 ? "Month" : "Year"),
      "cadence",
    );
  } else
    requireThat(sku.price.type === "one_time_price" && sku.price.price <= q.principal, "product");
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
}
export async function preflight(call: Channel, c: Config, p: Purchase) {
  const { quote: q } = p;
  const recurring = q.item.kind === "subscription";
  const body = request(c, p);
  await checkOffer(call, c, p);
  const x = preview.parse(await call("/checkouts/preview", body));
  const item = x.product_cart[0];
  requireThat(
    x.total_price === q.principal &&
      (q.profile.kind !== "business" || x.tax_id_business_name === q.profile.recipient),
    "price",
  );
  if (q.item.kind === "subscription") {
    const first = x.subscriptions?.[0];
    // The five-minute quote can straddle midnight. The UTC anniversary
    // offset can change when either date falls at the end of a month.
    const months = q.item.months;
    const next = Date.parse(x.next_billing_date ?? "");
    const possible = [p.authorized, q.expires].some((anchor) => {
      const start = next - (anniversary(anchor, months) - anchor);
      return (
        start >= Math.floor(p.authorized / 1000) * 1000 &&
        start <= q.expires &&
        anniversary(start, months) === next
      );
    });
    requireThat(
      possible &&
        first?.product_id === p.product &&
        first.recurring_amount === q.total &&
        first.amount_due_now === q.total &&
        next === Date.parse(first.next_billing_date ?? "") &&
        (first.tax_due_now ?? 0) === q.total - q.principal &&
        (first.recurring_tax ?? 0) === q.total - q.principal,
      "cadence",
    );
  } else requireThat(!x.subscriptions?.length && !x.next_billing_date, "cadence");
  requireThat(
    x.billing_country === q.profile.country &&
      item?.product_id === p.product &&
      (item.amount == null || item.amount === q.principal) &&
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
