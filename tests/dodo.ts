import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { dodo } from "../apps/api/src/checkout/dodo/index.ts";
import type { Purchase } from "../apps/api/src/checkout/merchant.ts";
import { Denied } from "../apps/api/src/ledger/model.ts";
import type { Quote } from "../packages/contracts/src/checkout.ts";
import { DodoFixture } from "./fixtures/dodo.ts";

const now = Date.UTC(2026, 0, 31, 9, 0, 0, 375);

function scenario(plan = false, recipient = "Fixture") {
  const scope = crypto.randomUUID();
  const f = new DodoFixture(scope, () => now);
  f.config.recipient.name = recipient;
  const m = f.adapter();
  const q: Quote = {
    id: crypto.randomUUID(),
    scope,
    method: crypto.randomUUID(),
    term: "example",
    revision: 1,
    created: now,
    expires: now + 300000,
    policy: "individual-1",
    profile: { kind: "business", recipient, country: "DE" },
    item: plan ? { kind: "subscription", plan: "One", months: 1 } : { kind: "manual", cents: 1000 },
    currency: "USD",
    principal: 1000,
    taxBps: 0,
    rounding: 0,
    total: 1000,
  };
  const p: Purchase = {
    quote: q,
    payment: crypto.randomUUID(),
    authorized: now,
    product: m.product(q),
    customer: m.customer,
    method: m.method(0),
    links: {},
  };
  return { m, f, p };
}

async function charge(plan = false, recipient = "Fixture") {
  const s = scenario(plan, recipient);
  const { m, f, p } = s;
  await m.prepare(p);
  p.links = await m.start(p);
  const delivery = f.event();
  const proof = m.verify(delivery, now);
  assert.equal(proof.correlation, p.payment);
  assert.equal(f.calls.at(-1)?.headers["Idempotency-Key"], p.payment);
  return { ...s, proof: proof.signal, delivery };
}

async function preflight() {
  const midnight = scenario(true);
  const start = Date.UTC(2026, 0, 31, 23, 59, 59);
  midnight.p.authorized = start;
  midnight.p.quote.created = start;
  midnight.p.quote.expires = start + 300000;
  const delayed = new DodoFixture(midnight.p.quote.scope, () => start + 90000);
  Object.assign(delayed.config, midnight.f.config);
  await delayed.adapter().prepare(midnight.p);
  assert.equal(delayed.creates, 0);
  for (const change of [
    { subscriptions: null },
    { next_billing_date: null },
    {
      subscriptions: [
        { product_id: "pdt_One_month", amount_due_now: 1000, recurring_amount: 1000 },
      ],
    },
  ]) {
    const { m, f, p } = scenario(true);
    f.previewFields = change;
    await assert.rejects(m.prepare(p));
    assert.equal(f.creates, 0);
  }
  const { f, p, m } = scenario();
  f.previewFields = {
    product_cart: [
      {
        product_id: p.product,
        quantity: 1,
        amount: 2000,
        currency: "USD",
        og_currency: "USD",
        tax_inclusive: false,
        is_subscription: false,
        is_usage_based: false,
        meters: [],
        credit_entitlements: [],
      },
    ],
  };
  await assert.rejects(m.prepare(p));
  assert.equal(f.creates, 0);
  assert.equal(
    dodo({ ...f.config, scope: p.quote.scope.toUpperCase() }, f.exchange, [f.key]).version,
    m.version,
  );
  for (const changes of [
    { recipient: { ...f.config.recipient, zipcode: "00001" } },
    { recipient: { ...f.config.recipient, taxId: "another" } },
    { business: "other" },
    { brand: "other" },
    { customer: "other" },
    { grants: [...f.config.grants].reverse() },
  ]) {
    assert.notEqual(dodo({ ...f.config, ...changes }, f.exchange, [f.key]).version, m.version);
  }
}

async function deliveryChecks() {
  const missing = scenario();
  missing.f.lost = true;
  await missing.m.prepare(missing.p);
  await assert.rejects(missing.m.start(missing.p));
  const recovered = await missing.m.read(missing.p);
  assert.equal(recovered.state, "pending");
  assert.equal(recovered.links.payment, missing.f.id);
  assert.equal(recovered.links.session, missing.f.session);
  assert.equal(missing.f.creates, 1);
  const { f, p, m, proof, delivery } = await charge();
  const other = randomBytes(32);
  const rotated = dodo(f.config, f.exchange, [other, f.key]);
  assert.deepEqual(rotated.verify(delivery, now), m.verify(delivery, now));
  assert.throws(() => dodo(f.config, f.exchange, [other]).verify(delivery, now), /signature/);
  assert.throws(() => m.verify({ ...delivery, body: new Uint8Array(262145) }, now), /signature/);
  const headers = new Headers(delivery.headers);
  headers.delete("webhook-id");
  assert.throws(() => m.verify({ ...delivery, headers }, now), {
    constructor: Denied,
    message: "signature",
  });
  for (const bad of [
    f.send(new Uint8Array([255])),
    f.send(Buffer.from("{")),
    f.send({}, "subscription.cancelled"),
  ]) {
    assert.throws(() => m.verify(bad, now), { constructor: Denied, message: "event" });
  }
  for (const change of [
    { is_update_payment_method: true },
    { is_update_payment_method: undefined },
    { brand_id: "another" },
    { business_id: "another" },
  ]) {
    assert.throws(() => m.verify(f.send({ ...f.result, payload_type: "Payment", ...change }), now));
  }
  for (const state of ["opened", "challenged", "accepted", "cancelled", "expired", "won", "lost"]) {
    const msg = { payload_type: "Dispute", payment_id: f.id, dispute_id: "dis_test" };
    const type = `dispute.${state}`;
    assert.equal(m.verify(f.send(msg, type), now).signal.claim?.status, type);
    assert.throws(() => m.verify(f.send({ ...msg, brand_id: "wrong" }, type), now));
  }
  for (const state of ["failed", "succeeded"]) {
    const msg = { payload_type: "Refund", payment_id: f.id, refund_id: "ref_test" };
    const type = `refund.${state}`;
    assert.equal(m.verify(f.send(msg, type), now).signal.claim?.status, type);
    assert.throws(() => m.verify(f.send({ ...msg, business_id: "wrong" }, type), now));
  }
  for (const status of [408, 429, 503, 400, 401, 403, 404]) {
    f.paymentError = status;
    assert.equal(
      (await m.read(p, proof)).state,
      [408, 429, 503].includes(status) ? "pending" : "review",
    );
  }
  delete f.paymentError;
  const second = Math.floor(now / 1000) * 1000;
  assert.equal((await m.read(p, { ...proof, at: second }, now)).captured, now);
  assert.equal((await m.read(p, { ...proof, at: second - 1000 }, now)).state, "review");
  assert.equal((await m.read(p, { ...proof, at: now + 2000 }, now)).state, "pending");
  assert.equal((await m.read(p, { ...proof, at: now + 2000 }, now + 2000)).state, "paid");
  for (const status of ["failed", "cancelled"]) {
    const s = await charge(true);
    s.f.result.charge_type = null;
    s.f.result.service_periods = [];
    const result = await s.m.read(s.p, s.m.verify(s.f.event(status), now).signal);
    assert.equal(result.state, status === "failed" ? "declined" : "cancelled");
  }
  const initial = await charge(true);
  initial.f.sub.status = "cancelled";
  initial.f.sub.cancel_at_next_billing_date = true;
  initial.f.sub.payment_method_id = "pm_changed";
  initial.f.sub.next_billing_date = new Date(Date.UTC(2026, 2, 31, 9)).toISOString();
  assert.equal((await initial.m.read(initial.p, initial.proof)).state, "paid");
  initial.f.result.payment_method_id = "pm_changed";
  assert.equal((await initial.m.read(initial.p, initial.proof)).state, "review");
}

async function invoices() {
  const a = await charge(false, "Example A");
  const b = await charge(false, "Example B");
  const { f, p, m } = a;
  for (const s of [a, b]) {
    const file = await s.m.invoice(s.p);
    const text = Buffer.from(file.bytes).toString("ascii");
    const offset = Number(/startxref\s+(\d+)/.exec(text)?.[1]);
    assert.equal(text.slice(offset, offset + 4), "xref");
    assert(text.includes(s.p.quote.profile.recipient));
    assert(text.includes(s.f.id));
    assert(text.includes(s.p.customer));
    assert(text.includes("USD cents 1000"));
    assert(!text.includes(s === a ? b.f.id : a.f.id));
  }
  f.pdf = Buffer.from("%PDF-");
  await assert.rejects(m.invoice(p), /document/);
  delete f.pdf;
  f.result.product_cart = [{ product_id: "wrong", quantity: 1, amount: 1000 }];
  await assert.rejects(m.invoice(p), /document/);
}

async function payoutChecks() {
  const { m, f, p } = await charge();
  const batch = {
    business: f.config.business,
    brand: f.config.brand,
    currency: "USD",
    payout: "batch",
    total: 950,
    fees: 50,
    count: 2,
  };
  assert(await m.compare(p, batch));
  for (const change of [{ count: 3 }, { business: "wrong" }, { brand: "wrong" }])
    assert(!(await m.compare(p, { ...batch, ...change })));
  for (const page of [
    { has_more: true },
    { total_count: 3 },
    { cursor: "another" },
    { business_id: "wrong" },
    { currency: "EUR" },
  ]) {
    f.payoutFields = page;
    assert(!(await m.compare(p, batch)));
  }
  const line = (id: string, reference: string, amount: number) => ({
    id,
    event_type: amount > 0 ? "payment" : "payment_fees",
    reference_object_id: reference,
    original_amount: amount,
    payout_currency_amount: amount,
    usd_equivalent_amount: amount,
    original_currency: "USD",
  });
  const items = [
    line("p", f.id, 1000),
    line("f", f.id, -50),
    line("p2", "other", 1000),
    line("f2", "missing", -50),
  ];
  f.payoutFields = { items };
  const pair = { ...batch, total: 1900, count: 4 };
  assert(!(await m.compare(p, pair)));
  items[3] = line("f2", "other", -50);
  assert(await m.compare(p, pair));
  const entries = [
    ...Array.from({ length: 99 }, (_, i) => line(`id_${i}`, `pay_${i}`, 1)),
    ...items,
  ];
  const paged = dodo(
    f.config,
    async ({ path }) => {
      const i = path.endsWith("page_number=0") ? 0 : 1;
      return {
        status: 200,
        media: "application/json",
        body: {
          items: entries.slice(i * 100, (i + 1) * 100),
          unattributed: 0,
          total_count: entries.length,
          has_more: !i,
        },
      };
    },
    [f.key],
  );
  const statement = { ...batch, total: 1999, count: 103 };
  assert(await paged.compare(p, statement));
  entries[100] = line("id_0", f.id, -50);
  assert(!(await paged.compare(p, statement)));
}

export async function dodoChecks() {
  await preflight();
  await deliveryChecks();
  await invoices();
  await payoutChecks();
}
