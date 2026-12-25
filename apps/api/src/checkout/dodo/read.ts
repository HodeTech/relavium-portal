import { z } from "zod";
import { requireThat } from "../../ledger/model.ts";
import { anniversary } from "../../ledger/windows.ts";
import { type Observation, type Purchase, reference, type Signal } from "../merchant.ts";
import type { Channel, Config } from "./protocol.ts";

const empty = z.array(z.never()).length(0);
const customer = z.object({ customer_id: reference });
const date = z.iso.datetime({ offset: true });
const session = z.object({
  id: reference,
  payment_id: reference.nullish(),
  payment_status: z.string().nullish(),
});
const payment = z.object({
  business_id: reference,
  brand_id: reference,
  customer,
  billing: z.object({ country: z.string() }),
  payment_id: reference,
  checkout_session_id: reference,
  metadata: z.object({ portal_payment: z.uuid() }),
  created_at: date,
  status: z.string().nullish(),
  currency: z.literal("USD"),
  total_amount: z.int().positive(),
  tax: z.int().nonnegative().nullish(),
  payment_method_id: reference.nullish(),
  invoice_id: reference.nullish(),
  charge_type: z.literal("new").nullish(),
  subscription_id: reference.nullish(),
  subscription_ids: z.array(reference).max(1),
  service_periods: z
    .array(
      z.object({
        subscription_id: reference,
        starts_at: date,
        ends_at: date,
        proration_factor: z.literal("1"),
      }),
    )
    .max(1),
  retry_attempt: z.literal(0),
  includes_usage: z.literal(false),
  is_update_payment_method: z.literal(false),
  is_multi_subscription: z.literal(false),
  product_cart: z
    .array(z.object({ product_id: reference, quantity: z.literal(1), addons: empty.nullish() }))
    .max(1)
    .nullish(),
  refunds: empty,
  disputes: empty,
  refund_status: z.null().optional(),
  discounts: empty.nullish(),
  discount_id: z.null().optional(),
});
const subscription = z.object({
  customer,
  brand_id: reference,
  subscription_id: reference,
  product_id: reference,
  status: z.literal("active"),
  currency: z.literal("USD"),
  quantity: z.literal(1),
  payment_frequency_count: z.literal(1),
  payment_frequency_interval: z.enum(["Month", "Year"]),
  recurring_pre_tax_amount: z.int().positive(),
  on_demand: z.literal(false),
  tax_inclusive: z.literal(false),
  trial_period_days: z.literal(0),
  next_billing_date: date,
  cancel_at_next_billing_date: z.literal(false),
  payment_method_id: reference.nullish(),
  addons: empty,
  meters: empty,
  credit_entitlement_cart: empty,
  discounts: empty.nullish(),
});
const final = { succeeded: "paid", failed: "declined", cancelled: "cancelled" } as const;

function identity(c: Config, p: Purchase, x: z.infer<typeof payment>, id: string) {
  const q = p.quote;
  return (
    x.payment_id === id &&
    x.business_id === c.business &&
    x.brand_id === c.brand &&
    x.customer.customer_id === p.customer &&
    x.metadata.portal_payment === p.payment &&
    x.billing.country === q.profile.country &&
    x.total_amount === q.total &&
    (x.tax ?? 0) === q.total - q.principal &&
    (!p.links.session || p.links.session === x.checkout_session_id) &&
    (!p.method || x.payment_method_id === p.method) &&
    Date.parse(x.created_at) >= p.authorized
  );
}
async function confirmsProduct(call: Channel, c: Config, p: Purchase, x: z.infer<typeof payment>) {
  const item = p.quote.item;
  if (item.kind !== "subscription") {
    return (
      !x.charge_type &&
      !x.subscription_id &&
      !x.subscription_ids.length &&
      !x.service_periods.length &&
      x.product_cart?.[0]?.product_id === p.product
    );
  }
  if (x.charge_type !== "new" || x.product_cart?.length) return false;
  if (x.status !== "succeeded") {
    if (x.service_periods.length || (x.subscription_id ?? undefined) !== x.subscription_ids[0])
      return false;
    if (!x.subscription_id) return true;
    const related = subscription
      .pick({ subscription_id: true, brand_id: true, customer: true, product_id: true })
      .safeParse(await call(`/subscriptions/${x.subscription_id}`));
    return (
      related.success &&
      related.data.subscription_id === x.subscription_id &&
      related.data.brand_id === c.brand &&
      related.data.customer.customer_id === p.customer &&
      related.data.product_id === p.product
    );
  }
  const sub = x.subscription_id,
    period = x.service_periods[0];
  if (!sub || x.subscription_ids[0] !== sub || period?.subscription_id !== sub) return false;
  const parsed = subscription.safeParse(await call(`/subscriptions/${sub}`));
  if (!parsed.success) return false;
  const s = parsed.data;
  return (
    s.subscription_id === sub &&
    s.product_id === p.product &&
    s.customer.customer_id === p.customer &&
    s.brand_id === c.brand &&
    !!x.payment_method_id &&
    s.payment_method_id === x.payment_method_id &&
    s.payment_frequency_interval === (item.months === 1 ? "Month" : "Year") &&
    s.recurring_pre_tax_amount === p.quote.principal &&
    Date.parse(period.ends_at) === Date.parse(s.next_billing_date) &&
    Date.parse(period.starts_at) >= p.authorized &&
    anniversary(Date.parse(period.starts_at), item.months) === Date.parse(period.ends_at)
  );
}

export async function read(
  call: Channel,
  c: Config,
  p: Purchase,
  proof?: Signal,
): Promise<Observation> {
  const pending = { links: {}, state: "pending" } as const,
    hold = { links: {}, state: "review" } as const;
  let id = p.links.payment ?? proof?.payment;
  if (!id && p.links.session) {
    const x = session.parse(await call(`/checkouts/${p.links.session}`));
    if (x.id !== p.links.session) return hold;
    id = x.payment_id ?? undefined;
  }
  if (!id) return pending;
  if (proof && proof.payment !== id) return hold;
  const waiting: Observation = {
    state: "pending",
    links: p.links.session ? { submitted: p.links.session } : {},
  };
  let raw: unknown;
  try {
    raw = await call(`/payments/${id}`);
  } catch {
    return waiting;
  }
  const attempt = z.object({ payment_id: reference, status: z.string().nullish() }).safeParse(raw);
  if (!attempt.success || attempt.data.payment_id !== id) return hold;
  const status = z.enum(["succeeded", "failed", "cancelled"]).safeParse(attempt.data.status);
  if (!status.success) return waiting;
  const result = payment.safeParse(raw);
  if (!result.success || !identity(c, p, result.data, id)) return hold;
  const x = result.data;
  const period = x.service_periods[0];
  if (period && proof && Date.parse(period.starts_at) > proof.at) return hold;
  if (!(await confirmsProduct(call, c, p, x))) return hold;
  const refs = {
    session: x.checkout_session_id,
    payment: id,
    ...(x.invoice_id ? { invoice: x.invoice_id } : {}),
    ...(x.subscription_id ? { subscription: x.subscription_id } : {}),
  };
  if (!proof) return { state: "pending", links: refs };
  if (proof.kind !== final[status.data] || Date.parse(x.created_at) > proof.at) return hold;
  return { state: proof.kind, links: refs };
}

export async function invoice(call: Channel, c: Config, p: Purchase) {
  const id = p.links.payment;
  requireThat(id, "document");
  const x = payment.parse(await call(`/payments/${id}`));
  requireThat(
    identity(c, p, x, id) &&
      x.status === "succeeded" &&
      x.invoice_id &&
      (!p.links.invoice || x.invoice_id === p.links.invoice),
    "document",
  );
  const bytes = await call(`/invoices/payments/${id}`, undefined, undefined, true);
  requireThat(
    bytes instanceof Uint8Array &&
      bytes.length <= 5 * 1024 * 1024 &&
      new TextDecoder().decode(bytes.subarray(0, 5)) === "%PDF-",
    "document",
  );
  return { reference: x.invoice_id, bytes };
}
