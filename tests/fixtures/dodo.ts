import assert from "node:assert/strict";
import { createHmac, randomBytes } from "node:crypto";
import { z } from "zod";
import { dodo } from "../../apps/api/src/checkout/dodo/index.ts";
import type { Config, Exchange } from "../../apps/api/src/checkout/dodo/protocol.ts";
import { anniversary } from "../../apps/api/src/ledger/windows.ts";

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
const intent = z.object({
  customer: z.object({ customer_id: z.string() }),
  metadata: z.object({ portal_payment: z.uuid() }),
  billing_address: z.object({ country: z.string(), zipcode: z.string().min(2) }),
  minimal_address: z.literal(true),
  billing_currency: z.literal("USD"),
  product_cart: z.tuple([
    z.object({ product_id: z.string(), quantity: z.literal(1), amount: z.int().optional() }),
  ]),
  feature_flags: z.object({
    allow_currency_selection: z.literal(false),
    allow_discount_code: z.literal(false),
  }),
  confirm: z.boolean().optional(),
  payment_method_id: z.string().optional(),
  session_expires_in_minutes: z.literal(15).optional(),
});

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
    return dodo(this.config, this.exchange, [this.key]);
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
    const body = Buffer.from(
      JSON.stringify({ business_id: this.config.business, data, type, timestamp: this.date() }),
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
  exchange: Exchange = async (cmd) => {
    this.calls.push(cmd);
    const { path, body } = cmd;
    const json = (body: unknown) => ({ status: 200, media: "application/json", body });
    if (path.startsWith("/products/")) {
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
    if (path === "/checkouts/preview" || path === "/checkouts") {
      const x = intent.parse(body);
      const [cart] = x.product_cart;
      const [, plan, freq] = cart.product_id.split("_");
      assert.equal(x.customer.customer_id, this.config.customer);
      assert.equal(cmd.method, "POST");
      const recurring = plan !== "funds";
      const year = freq === "year";
      const principal = recurring ? (cents.get(plan ?? "") ?? 0) * (year ? 10 : 1) : cart.amount;
      assert(principal);
      const total = principal + this.tax;
      const breakup = { subtotal: principal, tax: this.tax, total_amount: total, discount: 0 };
      if (path === "/checkouts/preview") {
        if (this.beforeStart) await this.beforeStart();
        return json({
          billing_country: x.billing_address.country,
          currency: "USD",
          total_price: principal,
          tax_id_business_name: this.config.recipient.name,
          next_billing_date: recurring
            ? new Date(anniversary(this.clock(), year && !this.wrongCadence ? 12 : 1)).toISOString()
            : null,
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
                },
              ]
            : null,
        });
      }
      assert.equal(cmd.headers["Idempotency-Key"], x.metadata.portal_payment);
      assert.equal(!!x.payment_method_id, !!x.confirm);
      assert.equal(x.session_expires_in_minutes, x.confirm ? undefined : 15);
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
        payment_method_id: x.payment_method_id,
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
        payment_method_id: x.payment_method_id,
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
    assert.equal(cmd.method, "GET");
    if (path === `/customers/${this.config.customer}/payment-methods`)
      return json({
        items: this.config.grants.filter(Boolean).map((payment_method_id) => ({
          payment_method_id,
          vault_stored: true,
          recurring_enabled: this.method,
        })),
      });
    if (path === `/checkouts/${this.session}`)
      return json({
        id: this.session,
        payment_id: !this.submitted && this.result.status === "processing" ? null : this.id,
        payment_status: this.result.status,
      });
    if (path === `/payments/${this.id}`)
      return this.unavailable ? { ...json({}), status: 503 } : json(this.result);
    if (path === `/subscriptions/${String(this.sub.subscription_id)}`) return json(this.sub);
    if (path === `/invoices/payments/${this.id}`) {
      if (this.afterInvoice) await this.afterInvoice();
      return {
        status: 200,
        media: "application/pdf",
        body: Buffer.from("%PDF-1.4\n% private fixture\n%%EOF"),
      };
    }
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
      });
    }
    throw new Error("unknown operation");
  };
}
