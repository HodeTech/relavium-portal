import type { Quote } from "@portal/contracts/checkout";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { requireThat } from "../ledger/model.ts";
import type { Context, Order } from "./store.ts";

export const reference = z.string().regex(/^[a-zA-Z0-9_-]{1,128}$/);
export const links = z.strictObject({
  session: reference.optional(),
  submitted: reference.optional(),
  payment: reference.optional(),
  subscription: reference.optional(),
  invoice: reference.optional(),
});
export type Links = z.infer<typeof links>;
export type Purchase = {
  quote: Quote;
  payment: string;
  authorized: number;
  customer: string;
  product: string;
  method: string | null;
  links: Links;
};
const claim = z.strictObject({
  id: reference,
  kind: z.enum(["refund", "dispute"]),
  status: z.string().max(80).optional(),
});
export type Claim = z.infer<typeof claim>;
type Finding = { id: string; state: string } & (
  | { kind: "refund"; cents: number }
  | { kind: "dispute"; reportedAmount: string }
);
export const signal = z.strictObject({
  payment: reference,
  kind: z.enum(["paid", "declined", "cancelled", "review"]),
  at: z.int().positive(),
  claim: claim.optional(),
  details: z
    .strictObject({
      country: z.string().length(2),
      recurring: z.boolean(),
      period: z.tuple([z.int(), z.int()]),
      currency: z.string().max(8),
      total: z.int().nonnegative(),
      tax: z.int().nonnegative(),
      session: reference,
      product: reference,
      amount: z.int().nonnegative(),
      method: reference,
      subscription: reference,
    })
    .partial()
    .optional(),
});
export type Signal = z.infer<typeof signal>;
export type Notification = {
  customer?: string;
  correlation?: string;
  delivery: string;
  fingerprint: string;
  signal: Signal;
};
export type Observation = {
  captured?: number;
  links: Links;
  state: "pending" | "review" | "paid" | "declined" | "cancelled";
};
export type Envelope = { body: Uint8Array; headers: Headers };

// Scope and references come from a trusted, private enrollment. Browser commands
// cannot choose an issuer, supply a remote method ID or submit a payment status.
export interface Merchant {
  readonly scope: string;
  readonly issuer: string;
  readonly version: string;
  readonly customer: string;
  readonly methodCapacity?: number;
  accepts?(profile: Quote["profile"]): boolean;
  locate?(payment: string): Promise<string | undefined>;
  method(index: number): string | null;
  product(quote: Quote): string;
  prepare(p: Purchase): Promise<void>;
  // Start a local exchange synchronously. Only its result may be asynchronous.
  start(p: Purchase): Promise<Links>;
  read(p: Purchase, proof?: Signal, now?: number): Promise<Observation>;
  verify(envelope: Envelope, now: number): Notification;
  inspect(p: Purchase, claim: Claim): Promise<Finding>;
  compare(p: Purchase, batch: unknown): Promise<boolean>;
  invoice(p: Purchase): Promise<{ reference: string; bytes: Uint8Array }>;
  continuation(session: string, authorized: number, now: number): string | undefined;
}

export async function binding(ctx: Context, m: Merchant | undefined) {
  const { scope, db } = ctx;
  const [row] = await db.execute(sql`select * from checkout.merchants where scope=${scope}`);
  if (!m) {
    requireThat(!row, "merchant");
    return;
  }
  requireThat(m.scope === scope, "owner");
  if (row) {
    requireThat(
      row.issuer === m.issuer && row.version === m.version && row.customer === m.customer,
      "merchant",
    );
  } else {
    // Existing 014 profiles must be reconciled explicitly before enrollment.
    requireThat(ctx.s.revision === 1 && ctx.member.active, "merchant");
    await db.execute(sql`insert into checkout.merchants(scope,issuer,version,customer)
   values(${scope},${reference.parse(m.issuer)},${reference.parse(m.version)},${reference.parse(m.customer)})`);
  }
}

export async function associate(ctx: Context, m: Merchant, method: string) {
  const { scope, db } = ctx;
  const [row] = await db.execute(
    sql`select count(*)::int as n from checkout.methods where scope=${scope}`,
  );
  const ref = reference.nullable().parse(m.method(z.int().parse(row?.n)));
  await db.execute(sql`insert into checkout.methods(scope,issuer,method,reference)
 values(${scope},${m.issuer},${method},${ref})`);
}

export async function selected(ctx: Context, method: string) {
  const [row] = await ctx.db.execute(
    sql`select reference from checkout.methods where scope=${ctx.scope} and method=${method}`,
  );
  requireThat(row, "method");
  return reference.nullable().parse(row.reference);
}

export async function pin(ctx: Context, m: Merchant, q: Quote) {
  const { scope, db } = ctx;
  const product = reference.parse(m.product(q));
  await db.execute(sql`insert into checkout.routes(scope,id,issuer,method,product)
 values(${scope},${q.id},${m.issuer},${q.method},${product})`);
}
export async function purchase(ctx: Context, m: Merchant, order: Order): Promise<Purchase> {
  const { scope, db } = ctx;
  const { quote: q, payment, authorized } = order;
  const [row] = await db.execute(sql`select r.product,x.reference,
 (select jsonb_object_agg(kind,reference) from checkout.links where scope=r.scope and id=r.id) as refs
 from checkout.routes r join checkout.methods x using(scope,issuer,method)
 where r.scope=${scope} and r.id=${q.id} and r.issuer=${m.issuer} and r.method=${q.method}`);
  requireThat(row, "merchant");
  return {
    quote: q,
    payment,
    authorized,
    product: reference.parse(row.product),
    customer: m.customer,
    method: reference.nullable().parse(row.reference),
    links: links.parse(row.refs ?? {}),
  };
}

export async function dispute(ctx: Context, id: string) {
  await ctx.db.execute(
    sql`update checkout.orders set disputed=true where scope=${ctx.scope} and id=${id}`,
  );
  return "review" as const;
}

// Compare the whole unique key on conflict, even after a lost acknowledgement.
export async function remember(ctx: Context, m: Merchant, id: string, refs: Links) {
  const { scope, db } = ctx;
  for (const [kind, ref] of Object.entries(links.parse(refs))) {
    if (!ref) continue;
    await db.execute(sql`insert into checkout.links(scope,id,issuer,kind,reference)
     values(${scope},${id},${m.issuer},${kind},${ref}) on conflict do nothing`);
    const [same] = await db.execute(
      sql`select 1 from checkout.links where scope=${scope} and id=${id} and kind=${kind} and reference=${ref}`,
    );
    if (!same) {
      await dispute(ctx, id);
      return false;
    }
  }
  return true;
}

export async function receive(ctx: Context, m: Merchant, id: string | null, n: Notification) {
  const { scope, db } = ctx;
  const body = JSON.stringify(signal.parse(n.signal));
  const event = crypto.randomUUID();
  await db.execute(sql`insert into checkout.deliveries(scope,id,issuer,delivery,fingerprint,event,signal)
 values(${scope},${id},${m.issuer},${reference.parse(n.delivery)},${n.fingerprint},${event},${body}::jsonb) on conflict do nothing`);
  const [same] =
    await db.execute(sql`select 1 from checkout.deliveries where scope=${scope} and (id is null or id=${id})
 and issuer=${m.issuer} and delivery=${n.delivery} and fingerprint=${n.fingerprint} and signal=${body}::jsonb`);
  if (!same) {
    await db.execute(sql`insert into checkout.delivery_conflicts(scope,id,issuer,delivery,fingerprint,signal,observed)
      values(${scope},${id},${m.issuer},${n.delivery},${n.fingerprint},${body}::jsonb,${ctx.now}) on conflict do nothing`);
    const affected = await db.execute(sql`select id from checkout.deliveries
      where scope=${scope} and issuer=${m.issuer} and delivery=${n.delivery}
      union select id from checkout.links where scope=${scope} and issuer=${m.issuer} and kind='payment'
      and reference in (${n.signal.payment},(select signal->>'payment' from checkout.deliveries
        where scope=${scope} and issuer=${m.issuer} and delivery=${n.delivery}))`);
    for (const row of affected) if (row.id !== null) await dispute(ctx, z.uuid().parse(row.id));
    if (id) await dispute(ctx, id);
    return false;
  }
  return true;
}

export async function evidence(ctx: Context, id: string) {
  const [conflict] = await ctx.db.execute(sql`select 1 from checkout.delivery_conflicts c
  left join checkout.deliveries d using (scope,issuer,delivery)
  where c.scope=${ctx.scope} and (c.id=${id} or d.id=${id} or exists (
  select 1 from checkout.links where scope=c.scope and id=${id} and kind='payment'
  and reference in (c.signal->>'payment',d.signal->>'payment'))) limit 1`);
  if (conflict) return "conflict";
  const rows =
    await ctx.db.execute(sql`select distinct on (signal->>'kind',signal->>'payment',signal->'details') signal,event from checkout.deliveries
 where scope=${ctx.scope} and (id=${id} or (id is null and signal->>'payment' in (
 select reference from checkout.links where scope=${ctx.scope} and id=${id} and kind='payment'
 union all select signal->>'payment' from checkout.deliveries where scope=${ctx.scope} and id=${id})))
 order by signal->>'kind',signal->>'payment',signal->'details',position limit 2`);
  // A replay with a different delivery time cannot rewrite the first observation.
  if (rows.length > 1) return "conflict";
  const row = rows[0];
  return row ? { signal: signal.parse(row.signal), event: z.uuid().parse(row.event) } : null;
}
