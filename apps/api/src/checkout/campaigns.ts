import { type Benefit, benefit, campaignFee, type Offer, offer } from "@portal/contracts/campaigns";
import type { Quote, Subscription } from "@portal/contracts/checkout";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { current, requireThat, time } from "../ledger/model.ts";
import { append, instant } from "../ledger/store.ts";
import { valid } from "../ledger/windows.ts";
import { lifecycle } from "./policy.ts";
import type { Context } from "./store.ts";

// The final report signature and terms guard are installed transactionally in 029 and 028.
// Inspect the catalog without granting the receipts writer campaign access.
export const campaignReady = sql`exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='campaigns' and p.proname='report' and p.pronargs=3)
  and exists(select 1 from pg_constraint c join pg_namespace n on n.oid=c.connamespace
  where n.nspname='campaigns' and c.conname='valid_terms' and c.convalidated)`;

export function journalUSD(cents: number) {
  return `${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, "0")}0000`;
}

function plan(ctx: Context) {
  return current(ctx.history.book).plan;
}

// READ COMMITTED takes the next statement's snapshot after all waits. Both
// editors and buyers use this order, independent of the submitted code order.
async function lock(ctx: Context, ids: string[]) {
  // Canonical hexadecimal order matches PostgreSQL ORDER BY uuid across host locales.
  const ordered = ids.map((id) => id.toLowerCase()).sort((a, b) => a.localeCompare(b, "en"));
  for (const id of ordered) await ctx.db.execute(sql`select campaigns.lock(${id})`);
  const now = ctx.clock ? time.parse(ctx.clock()) : await instant(ctx.db);
  requireThat(now >= ctx.now, "clock");
  ctx.now = now;
  await ctx.recheckSession();
  return now;
}

const row = z.object({
  id: z.uuid(),
  revision: z.int(),
  code: z.string(),
  benefit: z.object({
    kind: z.enum(["discount", "grant"]),
    cents: z.int(),
    plan: z.string().optional(),
    days: z.int().optional(),
  }),
  ends: z.coerce.number(),
  combine: z.boolean(),
  distribution: z.enum(["portal", "email", "unlisted"]),
});
async function available(ctx: Context, now: number, listing = false) {
  const {
    db,
    scope,
    member,
    history: { book },
    s,
  } = ctx;
  // The term loaded under the payer lock can expire during a campaign wait.
  // Let the next checkout transaction advance it before targeting the payer.
  if (ctx.merchant || member.verify || !member.active || !valid(current(book), now)) return [];
  const rows = await db.execute(
    sql`select * from campaigns.available(${scope},${now},${plan(ctx)})`,
  );
  const offers: Offer[] = [];
  const suspended = !!book.paused || !!lifecycle(book, s, now).retryUntil;
  for (const raw of rows) {
    const { distribution, benefit: b, ...shared } = row.parse(raw);
    if (listing && distribution === "unlisted") continue;
    if (b.kind === "discount" && suspended) continue;
    offers.push(offer.parse({ ...shared, ...b, days: b.days ?? null, plan: b.plan ?? null }));
  }
  return offers;
}

export async function listed(ctx: Context) {
  const [consent] = await ctx.db.execute(
    sql`select enabled from campaigns.consent where scope=${ctx.scope} order by revision desc limit 1`,
  );
  return { offers: await available(ctx, ctx.now, true), optedIn: consent?.enabled === true };
}

export async function optIn(ctx: Context, enabled: boolean) {
  requireThat(!ctx.merchant && (!enabled || !ctx.member.verify), "owner");
  await ctx.db.execute(sql`insert into campaigns.consent(scope,revision,enabled,changed)
    values(${ctx.scope},${ctx.s.revision + 1},${enabled},${ctx.now})`);
}

// Capture is the complete isolated handoff. There is no queue that can
// release after withdrawal, and no dependency on transactional email grants.
export async function captureCampaign(ctx: Context, id: string) {
  const selected = z.uuid().toLowerCase().parse(id);
  const at = await lock(ctx, [selected]);
  if (!(await available(ctx, at, true)).some((x) => x.id === selected)) return false;
  const [r] = await ctx.db.execute(
    sql`select campaigns.capture_offer(${ctx.scope},${selected},${at},${plan(ctx)}) as accepted`,
  );
  return r?.accepted === true;
}

function resolve(selected: (Offer | undefined)[], item?: Subscription) {
  requireThat(selected.length === 1 || selected.length === 2, "ineligible");
  const kinds = new Set<string>();
  return selected.map((x) => {
    requireThat(x && !kinds.has(x.kind) && (selected.length === 1 || x.combine), "ineligible");
    requireThat(x.kind === "grant" || (item?.months === 1 && item.plan === x.plan), "ineligible");
    kinds.add(x.kind);
    const { id, revision, kind, cents, days, plan } = x;
    return benefit.parse({ id, revision, kind, cents, days, plan });
  });
}

export async function checkCode(ctx: Context, code: string) {
  const found = (await available(ctx, ctx.now)).find((x) => x.code === code);
  requireThat(found, "ineligible");
  const { id, revision, kind, cents, days, plan } = found;
  return benefit.parse({ id, revision, kind, cents, days, plan });
}

export async function select(ctx: Context, codes: string[], item?: Subscription) {
  const live = await available(ctx, ctx.now);
  return resolve(
    codes.map((code) =>
      live.find((x) => x.code === code && (x.kind === "grant" || x.plan === item?.plan)),
    ),
    item,
  );
}

async function record(
  ctx: Context,
  ref: string,
  now: number,
  selected: Benefit[],
  direct: boolean,
) {
  const fee = direct ? 0 : campaignFee;
  await ctx.db.execute(
    sql`select campaigns.reserve(${ctx.scope},${ref},${now},${plan(ctx)},${JSON.stringify(selected)}::jsonb,${direct},${fee})`,
  );
}

export async function hold(ctx: Context, q: Quote) {
  requireThat(
    q.benefits && q.item.kind === "subscription" && q.cycle?.kind === "start",
    "ineligible",
  );
  const now = await lock(
    ctx,
    q.benefits.map((b) => b.id),
  );
  requireThat(now < q.expires, "stale");
  const live = await available(ctx, now);
  const selected = resolve(
    q.benefits.map((b) => live.find((x) => x.id === b.id && x.plan === b.plan)),
    q.item,
  );
  requireThat(JSON.stringify(selected) === JSON.stringify(q.benefits), "stale");
  await record(ctx, q.id, now, selected, false);
  return now;
}

async function credit(ctx: Context, id: string, b: Benefit, at: number) {
  const lot = `promo-${id}`;
  const amountUSD = journalUSD(b.cents);
  const posted = await append(
    ctx.db,
    ctx.scope,
    ctx.history,
    { actor: ctx.actor },
    lot,
    {
      type: "grant",
      source: "promotion",
      origin: lot,
      lot,
      currency: "USD",
      amountUSD,
      validDays: b.days,
    },
    at,
  );
  requireThat(posted, "conflict");
}

export async function issue(ctx: Context, q: Quote) {
  const grant = q.benefits?.find((b) => b.kind === "grant");
  requireThat(grant, "conflict");
  await credit(ctx, q.id, grant, ctx.now);
}

export async function redeem(ctx: Context, code: string, operation: string, expected: Benefit) {
  const [order] = await ctx.db.execute(
    sql`select 1 from checkout.orders where scope=${ctx.scope} and id=${operation}`,
  );
  requireThat(!order, "operation");
  const at = await lock(ctx, [expected.id]);
  const live = await available(ctx, at);
  const [b] = resolve([live.find((x) => x.code === code)]);
  requireThat(b && JSON.stringify(b) === JSON.stringify(expected), "stale");
  // Run both writes outside the checkout refusal handler. An interrupted
  // append must roll back the reservation as well as the setting receipt.
  return async () => {
    await record(ctx, operation, at, [b], true);
    await credit(ctx, operation, b, at);
    ctx.now = at;
  };
}
