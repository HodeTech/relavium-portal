import { z } from "zod";
import { requireThat } from "../../ledger/model.ts";
import { anniversary } from "../../ledger/windows.ts";
import { type Observation, type Purchase, reference, type Signal } from "../merchant.ts";
import { type Channel, type Config, RetryRead } from "./protocol.ts";

const empty = z.array(z.never()).length(0);
const customer = z.object({ customer_id: reference });
const date = z.iso.datetime({ offset: true });
const session = z.object({
  id: reference,
  payment_id: reference.nullish(),
  payment_status: z.string().nullish(),
});
const association = z.object({
  business_id: reference,
  brand_id: reference,
  customer,
  payment_id: reference,
});
const linked = association.extend({
  checkout_session_id: reference,
  metadata: z.object({ portal_payment: z.uuid() }),
});
const payment = linked.extend({
  billing: z.object({ country: z.string() }),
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
    .array(
      z.object({
        product_id: reference,
        quantity: z.literal(1),
        amount: z.int().nonnegative().nullish(),
        addons: empty.nullish(),
      }),
    )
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
  status: z.enum(["active", "cancelled", "on_hold", "expired", "paused", "past_due"]),
  currency: z.literal("USD"),
  quantity: z.literal(1),
  payment_frequency_count: z.literal(1),
  payment_frequency_interval: z.enum(["Month", "Year"]),
  recurring_pre_tax_amount: z.int().positive(),
  on_demand: z.literal(false),
  tax_inclusive: z.literal(false),
  trial_period_days: z.literal(0),
  next_billing_date: date.nullish(),
  cancel_at_next_billing_date: z.boolean(),
  payment_method_id: reference.nullish(),
  addons: empty,
  meters: empty,
  credit_entitlement_cart: empty,
  discounts: empty.nullish(),
});
const final = { succeeded: "paid", failed: "declined", cancelled: "cancelled" } as const;

export async function locate(call: Channel, c: Config, paymentId: string) {
  try {
    const x = association.parse(await call(`/payments/${reference.parse(paymentId)}`));
    if (x.payment_id === paymentId && x.brand_id === c.brand && x.business_id === c.business)
      return x.customer.customer_id;
  } catch {
    // A claim without a confirmed payer must wait for a verified delivery.
  }
  return undefined;
}

function associated(c: Config, p: Purchase, x: z.infer<typeof linked>, id: string) {
  return (
    x.payment_id === id &&
    x.business_id === c.business &&
    x.brand_id === c.brand &&
    x.customer.customer_id === p.customer &&
    x.metadata.portal_payment === p.payment &&
    (!p.links.session || p.links.session === x.checkout_session_id)
  );
}
function identity(c: Config, p: Purchase, x: z.infer<typeof payment>, id: string) {
  const q = p.quote;
  return (
    associated(c, p, x, id) &&
    x.billing.country === q.profile.country &&
    x.total_amount === q.total &&
    (x.tax ?? 0) === q.total - q.principal &&
    (!p.method || x.payment_method_id === p.method) &&
    Date.parse(x.created_at) >= Math.floor(p.authorized / 1000) * 1000
  );
}
function matchesProof(proof: Signal, x: z.infer<typeof payment>) {
  const d = proof.details;
  if (!d) return false;
  const item = x.product_cart?.[0];
  return (
    (!d.country || d.country === x.billing.country) &&
    (d.recurring === undefined || d.recurring === (x.charge_type === "new")) &&
    (!d.period ||
      (x.service_periods[0] &&
        d.period[0] === Date.parse(x.service_periods[0].starts_at) &&
        d.period[1] === Date.parse(x.service_periods[0].ends_at))) &&
    d.currency === x.currency &&
    d.total === x.total_amount &&
    (d.tax ?? 0) === (x.tax ?? 0) &&
    d.session === x.checkout_session_id &&
    d.product === item?.product_id &&
    (d.amount === undefined || d.amount === x.total_amount - (x.tax ?? 0)) &&
    (!d.method || d.method === x.payment_method_id) &&
    (!d.subscription || d.subscription === x.subscription_id)
  );
}
async function confirmsProduct(
  call: Channel,
  c: Config,
  p: Purchase,
  x: z.infer<typeof payment>,
  proof?: Signal,
) {
  const item = p.quote.item;
  if (item.kind !== "subscription") {
    return (
      !x.charge_type &&
      !x.subscription_id &&
      !x.subscription_ids.length &&
      !x.service_periods.length &&
      x.product_cart?.[0]?.product_id === p.product &&
      (x.product_cart[0].amount == null || x.product_cart[0].amount === p.quote.principal)
    );
  }
  if (x.product_cart?.length) return false;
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
  if (
    x.charge_type !== "new" ||
    !sub ||
    x.subscription_ids[0] !== sub ||
    period?.subscription_id !== sub
  )
    return false;
  const parsed = subscription.safeParse(await call(`/subscriptions/${sub}`));
  if (!parsed.success) return false;
  const s = parsed.data;
  return (
    s.subscription_id === sub &&
    s.product_id === p.product &&
    s.customer.customer_id === p.customer &&
    s.brand_id === c.brand &&
    !!x.payment_method_id &&
    // A saved grant is pinned on the original order. Later edits to the
    // subscription's renewal method cannot replace this historical evidence.
    (s.payment_method_id === x.payment_method_id ||
      (p.method === x.payment_method_id && (!proof || proof.details?.method === p.method))) &&
    s.payment_frequency_interval === (item.months === 1 ? "Month" : "Year") &&
    s.recurring_pre_tax_amount === p.quote.principal &&
    Date.parse(period.starts_at) >= Math.floor(p.authorized / 1000) * 1000 &&
    anniversary(Date.parse(period.starts_at), item.months) === Date.parse(period.ends_at)
  );
}

export async function read(
  call: Channel,
  c: Config,
  p: Purchase,
  proof?: Signal,
  now = proof?.at ?? p.authorized,
  candidate?: string,
): Promise<Observation> {
  const pending = { links: {}, state: "pending" } as const,
    hold = { links: {}, state: "review" } as const;
  let id = p.links.payment ?? proof?.payment ?? candidate;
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
  } catch (error) {
    return error instanceof RetryRead ? waiting : hold;
  }
  return inspectPayment({ call, c, p, now, proof }, id, raw, waiting);
}

type PaymentCheck = Readonly<{
  call: Channel;
  c: Config;
  p: Purchase;
  now: number;
  proof: Signal | undefined;
}>;
async function inspectPayment(
  check: PaymentCheck,
  id: string,
  raw: unknown,
  waiting: Observation,
): Promise<Observation> {
  const { c, p } = check;
  const hold = { state: "review", links: {} } as const;
  const attempt = z.object({ payment_id: reference, status: z.string().nullish() }).safeParse(raw);
  if (!attempt.success || attempt.data.payment_id !== id) return hold;
  const status = z.enum(["succeeded", "failed", "cancelled"]).safeParse(attempt.data.status);
  const relation = linked.safeParse(raw);
  if (!status.success) {
    if (
      ![
        "processing",
        "requires_customer_action",
        "requires_payment_method",
        "requires_merchant_action",
        "partially_captured",
      ].includes(attempt.data.status ?? "")
    )
      return hold;
    // Some processing responses contain only a status. Retain links as
    // soon as the independent record establishes the complete association.
    if (!relation.success) return waiting;
    if (!associated(c, p, relation.data, id)) return hold;
    return {
      state: "pending",
      links: { ...waiting.links, payment: id, session: relation.data.checkout_session_id },
    };
  }
  // Preserve confirmed ownership even if a refund or dispute disqualifies settlement.
  if (!relation.success || !associated(c, p, relation.data, id)) return hold;
  const review: Observation = {
    state: "review",
    links: { payment: id, session: relation.data.checkout_session_id },
  };
  const result = payment.safeParse(raw);
  if (!result.success || !identity(c, p, result.data, id)) return review;
  return confirmPayment(check, result.data, review, final[status.data]);
}

async function confirmPayment(
  { call, c, p, proof, now }: PaymentCheck,
  x: z.infer<typeof payment>,
  review: Observation,
  expected: (typeof final)[keyof typeof final],
): Promise<Observation> {
  const id = x.payment_id;
  const period = x.service_periods[0];
  const earliest = Math.max(
    p.authorized,
    Date.parse(x.created_at),
    period ? Date.parse(period.starts_at) : 0,
  );
  if (
    proof &&
    (proof.kind !== expected ||
      !matchesProof(proof, x) ||
      proof.at < Math.floor(earliest / 1000) * 1000)
  )
    return review;
  if (!(await confirmsProduct(call, c, p, x, proof))) return review;
  const refs = {
    session: x.checkout_session_id,
    payment: id,
    ...(x.invoice_id ? { invoice: x.invoice_id } : {}),
    ...(x.subscription_id ? { subscription: x.subscription_id } : {}),
  };
  if (!proof || Math.max(earliest, proof.at) > now) return { state: "pending", links: refs };
  return {
    state: proof.kind,
    links: refs,
    ...(proof.kind === "paid" ? { captured: Math.max(earliest, proof.at) } : {}),
  };
}

export async function invoice(call: Channel, c: Config, p: Purchase) {
  const id = p.links.payment;
  requireThat(id, "document");
  const x = payment.parse(await call(`/payments/${id}`));
  requireThat(
    identity(c, p, x, id) &&
      x.status === "succeeded" &&
      x.invoice_id &&
      (!p.links.invoice || x.invoice_id === p.links.invoice) &&
      (p.links.subscription ?? null) === (x.subscription_id ?? null) &&
      (await confirmsProduct(call, c, p, x)),
    "document",
  );
  const bytes = await call(`/invoices/payments/${id}`, undefined, undefined, true);
  requireThat(
    bytes instanceof Uint8Array &&
      bytes.length <= 5 * 1024 * 1024 &&
      /^%PDF-\d\.\d/.test(new TextDecoder().decode(bytes.subarray(0, 8))) &&
      /startxref\s+\d+\s+%%EOF\s*$/.test(new TextDecoder().decode(bytes.subarray(-64))),
    "document",
  );
  return { reference: x.invoice_id, bytes };
}
