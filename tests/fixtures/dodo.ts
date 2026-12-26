import assert from "node:assert/strict";
import { createHmac, randomBytes } from "node:crypto";
import { z } from "zod";
import { dodo } from "../../apps/api/src/checkout/dodo/index.ts";
import type { Config, Exchange } from "../../apps/api/src/checkout/dodo/protocol.ts";
import { anniversary } from "../../apps/api/src/ledger/windows.ts";

function json(body: unknown) {
  return { status: 200, media: "application/json", body };
}
type Request = Parameters<Exchange>[0];
const cents = new Map([
  ["One", 1000],
  ["Plus", 2000],
  ["Pro", 5000],
  ["Ultra", 10000],
  ["Max", 20000],
]);
function sku(plan: string) {
  return { month: `pdt_${plan}_month`, year: `pdt_${plan}_year` };
}
const intent = z.strictObject({
  customer: z.object({ customer_id: z.string() }),
  metadata: z.object({ portal_payment: z.uuid() }),
  billing_address: z.object({ country: z.string(), zipcode: z.string().min(2) }),
  customer_business_name: z.string().optional(),
  tax_id: z.string().optional(),
  minimal_address: z.literal(true),
  billing_currency: z.literal("USD"),
  product_cart: z.tuple([
    z.object({ product_id: z.string(), quantity: z.literal(1), amount: z.int().optional() }),
  ]),
  feature_flags: z.strictObject({
    allow_currency_selection: z.literal(false),
    allow_discount_code: z.literal(false),
    allow_customer_editing_country: z.literal(false),
    allow_customer_editing_name: z.literal(false),
    allow_customer_editing_email: z.literal(false),
    allow_customer_editing_business_name: z.literal(false),
    allow_tax_id: z.boolean(),
    allow_customer_editing_tax_id: z.literal(false),
    allow_customer_editing_zipcode: z.literal(false),
  }),
  confirm: z.boolean().optional(),
  payment_method_id: z.string().optional(),
  session_expires_in_minutes: z.literal(15).optional(),
  return_url: z.literal("https://portal.invalid/account#billing").optional(),
  cancel_url: z.literal("https://portal.invalid/account#billing").optional(),
  show_saved_payment_methods: z.literal(false).optional(),
});

// Standalone one-page document for the offline issuer. All offsets are byte offsets.
function document(lines: string[]) {
  const pdfEscape = String.raw`\$&`;
  const text = lines
    .map((s) => `(${s.replace(/[^ -~]/g, "?").replace(/[()\\]/g, pdfEscape)}) Tj T*`)
    .join("\n");
  const content = `BT /F1 10 Tf 40 740 Td 18 TL\n${text}\nET\n`;
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Count 1 /Kids [3 0 R] >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    `<< /Length ${content.length} >>\nstream\n${content}endstream`,
  ];
  let bytes = "%PDF-1.4\n";
  const offsets = objects.map((object, i) => {
    const offset = bytes.length;
    bytes += `${i + 1} 0 obj\n${object}\nendobj\n`;
    return `${String(offset).padStart(10, "0")} 00000 n \n`;
  });
  return Buffer.from(
    `${bytes}xref\n0 6\n0000000000 65535 f \n${offsets.join("")}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${bytes.length}\n%%EOF\n`,
  );
}

export class DodoFixture {
  readonly config: Config;
  readonly key = randomBytes(32);
  readonly calls: Parameters<Exchange>[0][] = [];
  readonly token = crypto.randomUUID();
  readonly clock: () => number;
  tax = 0;
  submitted = false;
  wrongPreview = false;
  wrongCadence = false;
  previewFields: Record<string, unknown> = {};
  payoutFields: Record<string, unknown> = {};
  pdf?: Uint8Array;
  paymentError?: number;
  unknownEntry = false;
  lost = false;
  unavailable = false;
  method = true;
  beforeStart?: () => Promise<void>;
  afterInvoice?: () => Promise<void>;
  result: Record<string, unknown> = {};
  sub: Record<string, unknown> = {};
  id = "";
  session = "";
  creates = 0;
  readonly prior = new Map<
    string,
    {
      result: Record<string, unknown>;
      sub: Record<string, unknown>;
      session: string;
      recipient: string;
    }
  >();
  constructor(scope: string, clock: () => number, hosted = false) {
    this.clock = clock;
    this.config = {
      scope,
      business: "bus_test",
      brand: "br_test",
      customer: `cus_${this.token}`,
      recipient: { name: "Sample Shop", country: "DE", zipcode: "00000", taxId: "TEST_ONLY" },
      grants: [hosted ? null : `pm_${this.token}`, `pm_other_${this.token}`],
      plans: {
        One: sku("One"),
        Plus: sku("Plus"),
        Pro: sku("Pro"),
        Ultra: sku("Ultra"),
        Max: sku("Max"),
      },
      topup: "pdt_funds",
    };
  }
  adapter() {
    return dodo(this.config, this.exchange, [this.key], (correlation) => {
      const matches = (result: Record<string, unknown>) =>
        z.object({ portal_payment: z.uuid() }).safeParse(result.metadata).data?.portal_payment ===
        correlation;
      if (matches(this.result)) return this.id;
      for (const [id, record] of this.prior) if (matches(record.result)) return id;
    });
  }
  date() {
    return new Date(this.clock()).toISOString();
  }
  send(
    data: object,
    type = "payment.succeeded",
    delivery = `msg_${crypto.randomUUID()}`,
    time = this.clock(),
  ) {
    const body =
      data instanceof Uint8Array
        ? Buffer.from(data)
        : Buffer.from(
            JSON.stringify({
              business_id: this.config.business,
              data,
              type,
              timestamp: this.date(),
            }),
          );
    const ts = String(Math.floor(time / 1000));
    const sig = createHmac("sha256", this.key)
      .update(Buffer.concat([Buffer.from(`${delivery}.${ts}.`), body]))
      .digest("base64");
    return {
      body,
      headers: new Headers({
        "webhook-id": delivery,
        "webhook-timestamp": ts,
        "webhook-signature": `v1,${sig}`,
      }),
    };
  }
  event(status = "succeeded") {
    this.result.status = status;
    return this.send({ ...this.result, payload_type: "Payment" }, `payment.${status}`);
  }
  private product(path: string) {
    const product = path.slice("/products/".length);
    const [, plan, freq] = product.split("_");
    const year = freq === "year";
    return json({
      product_id: product,
      business_id: this.config.business,
      brand_id: this.config.brand,
      is_recurring: !!freq,
      license_key_enabled: false,
      entitlements: [],
      credit_entitlements: [],
      price: freq
        ? {
            type: "recurring_price",
            price: (cents.get(plan ?? "") ?? 0) * (year ? 10 : 1),
            currency: "USD",
            payment_frequency_count: 1,
            payment_frequency_interval: year ? "Year" : "Month",
          }
        : { type: "one_time_price", pay_what_you_want: true, price: 500, currency: "USD" },
    });
  }
  private checkout(cmd: Request) {
    const x = intent.parse(cmd.body);
    const [cart] = x.product_cart;
    const [, plan, freq] = cart.product_id.split("_");
    assert.equal(x.customer.customer_id, this.config.customer);
    assert.equal(x.tax_id, this.config.recipient.taxId);
    assert.equal(x.customer_business_name, x.tax_id ? this.config.recipient.name : undefined);
    assert.equal(x.feature_flags.allow_tax_id, !!x.tax_id);
    assert.deepEqual(x.billing_address, {
      country: this.config.recipient.country,
      zipcode: this.config.recipient.zipcode,
    });
    assert.equal(!!x.return_url, !x.payment_method_id);
    assert.equal(x.return_url, x.cancel_url);
    assert.equal(x.show_saved_payment_methods, x.payment_method_id ? undefined : false);
    assert.equal(cmd.method, "POST");
    const recurring = plan !== "funds";
    const year = freq === "year";
    const multiplier = year ? 10 : 1;
    const principal = recurring ? (cents.get(plan ?? "") ?? 0) * multiplier : cart.amount;
    assert(principal);
    const total = principal + this.tax;
    return { x, cart, year, recurring, principal, total };
  }
  private async preview(cmd: Request) {
    const { x, cart, year, recurring, principal, total } = this.checkout(cmd);
    const breakup = { subtotal: principal, tax: this.tax, total_amount: total, discount: 0 };
    if (this.beforeStart) await this.beforeStart();
    const months = year && !this.wrongCadence ? 12 : 1;
    const next = recurring ? new Date(anniversary(this.clock(), months)).toISOString() : null;
    return json({
      billing_country: x.billing_address.country,
      currency: "USD",
      total_price: principal,
      tax_id_business_name: this.config.recipient.name,
      next_billing_date: next,
      total_tax: this.tax,
      is_byop: false,
      payment_method_required: true,
      product_cart: [
        {
          ...cart,
          currency: "USD",
          og_currency: "USD",
          tax_inclusive: false,
          is_subscription: recurring,
          is_usage_based: false,
          meters: [],
          credit_entitlements: [],
        },
      ],
      current_breakup: { ...breakup, total_amount: this.wrongPreview ? total + 1 : total },
      recurring_breakup: recurring ? breakup : null,
      subscriptions: recurring
        ? [
            {
              product_id: cart.product_id,
              amount_due_now: total,
              recurring_amount: total,
              tax_due_now: this.tax,
              recurring_tax: this.tax,
              next_billing_date: next,
            },
          ]
        : null,
      ...this.previewFields,
    });
  }
  private start(cmd: Request) {
    const { x, cart, year, recurring, principal, total } = this.checkout(cmd);
    assert.equal(cmd.headers["Idempotency-Key"], x.metadata.portal_payment);
    assert.equal(!!x.payment_method_id, !!x.confirm);
    assert.equal(x.session_expires_in_minutes, x.confirm ? undefined : 15);
    if (this.id)
      this.prior.set(
        this.id,
        structuredClone({
          result: this.result,
          sub: this.sub,
          session: this.session,
          recipient: this.config.recipient.name,
        }),
      );
    this.creates++;
    this.id = `pay_${crypto.randomUUID()}`;
    this.session = `cks_${crypto.randomUUID()}`;
    const sub = recurring ? `sub_${this.id}` : null;
    const ends = new Date(anniversary(this.clock(), year ? 12 : 1)).toISOString();
    this.sub = {
      subscription_id: sub,
      product_id: cart.product_id,
      customer: x.customer,
      brand_id: this.config.brand,
      status: "active",
      currency: "USD",
      quantity: 1,
      payment_frequency_count: 1,
      payment_frequency_interval: year ? "Year" : "Month",
      recurring_pre_tax_amount: principal,
      on_demand: false,
      tax_inclusive: false,
      trial_period_days: 0,
      next_billing_date: ends,
      payment_method_id: x.payment_method_id ?? (recurring ? `pm_${this.id}` : undefined),
      cancel_at_next_billing_date: false,
      addons: [],
      meters: [],
      credit_entitlement_cart: [],
    };
    this.result = {
      payment_id: this.id,
      business_id: this.config.business,
      brand_id: this.config.brand,
      checkout_session_id: this.session,
      metadata: x.metadata,
      created_at: this.date(),
      customer: x.customer,
      billing: x.billing_address,
      currency: "USD",
      total_amount: total,
      tax: this.tax,
      invoice_id: `inv_${this.id}`,
      payment_method_id: x.payment_method_id ?? (recurring ? `pm_${this.id}` : undefined),
      charge_type: recurring ? "new" : null,
      subscription_id: sub,
      subscription_ids: sub ? [sub] : [],
      service_periods: sub
        ? [{ starts_at: this.date(), ends_at: ends, subscription_id: sub, proration_factor: "1" }]
        : [],
      retry_attempt: 0,
      includes_usage: false,
      is_multi_subscription: false,
      is_update_payment_method: false,
      product_cart: sub ? null : [cart],
      refunds: [],
      disputes: [],
      status: "processing",
    };
    if (this.lost) throw new Error("interrupted");
    return json({
      session_id: this.session,
      ...(x.confirm
        ? { payment_id: this.id }
        : { checkout_url: `https://checkout.invalid/${this.session}` }),
    });
  }
  private lookup(path: string) {
    for (const [id, record] of this.prior) {
      if (path === `/payments/${id}`) return json(record.result);
      if (path === `/subscriptions/${record.sub.subscription_id}`) return json(record.sub);
      if (path === `/checkouts/${record.session}`)
        return json({ id: record.session, payment_id: id, payment_status: record.result.status });
    }
    if (path === `/checkouts/${this.session}`)
      return json({
        id: this.session,
        payment_id: !this.submitted && this.result.status === "processing" ? null : this.id,
        payment_status: this.result.status,
      });
    if (path === `/payments/${this.id}`)
      return this.unavailable || this.paymentError
        ? { ...json({}), status: this.paymentError ?? 503 }
        : json(this.result);
    if (path === `/subscriptions/${String(this.sub.subscription_id)}`) return json(this.sub);
  }
  private async invoice(invoice: string) {
    const record = this.prior.get(invoice);
    const result = record?.result ?? this.result;
    if (this.afterInvoice) await this.afterInvoice();
    return {
      status: 200,
      media: "application/pdf",
      body:
        this.pdf ??
        document([
          "PRIVATE TEST INVOICE",
          String(result.invoice_id),
          record?.recipient ?? this.config.recipient.name,
          this.config.customer,
          invoice,
          `USD cents ${result.total_amount}`,
        ]),
    };
  }
  private report(path: string) {
    const details = {
      business_id: this.config.business,
      brand_id: this.config.brand,
      customer: this.result.customer,
      currency: "USD",
      payment_id: this.id,
    };
    if (path === "/refunds/ref_test")
      return json({ ...details, refund_id: "ref_test", status: "succeeded", amount: 500 });
    if (path === "/disputes/dis_test")
      return json({
        ...details,
        dispute_id: "dis_test",
        dispute_status: "dispute_opened",
        amount: "200.00",
      });
    if (path === "/payouts/batch/breakup/details?page_size=100&page_number=0") {
      const entry = (event_type: string, value: number) => ({
        id: event_type,
        event_type,
        reference_object_id: this.id,
        original_currency: "USD",
        original_amount: value,
        usd_equivalent_amount: value,
        payout_currency_amount: value,
      });
      return json({
        items: [
          entry("payment", Number(this.result.total_amount)),
          entry("payment_fees", -50),
          ...(this.unknownEntry ? [{ ...entry("dispute", -100), reference_object_id: null }] : []),
        ],
        unattributed: 0,
        ...this.payoutFields,
      });
    }
    throw new Error("unknown operation");
  }
  exchange: Exchange = async (cmd) => {
    this.calls.push(cmd);
    const { path } = cmd;
    if (path.startsWith("/products/")) return this.product(path);
    if (path === "/checkouts/preview") return this.preview(cmd);
    if (path === "/checkouts") return this.start(cmd);
    assert.equal(cmd.method, "GET");
    if (path === `/customers/${this.config.customer}/payment-methods`)
      return json({
        items: this.config.grants.filter(Boolean).map((payment_method_id) => ({
          payment_method_id,
          vault_stored: true,
          recurring_enabled: this.method,
        })),
      });

    const record = this.lookup(path);
    if (record) return record;
    const invoice = /^\/invoices\/payments\/([\w-]+)$/.exec(path)?.[1];
    if (invoice && (invoice === this.id || this.prior.has(invoice))) return this.invoice(invoice);
    return this.report(path);
  };
}
