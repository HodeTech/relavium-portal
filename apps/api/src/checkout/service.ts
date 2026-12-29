import {
  type Billing,
  type CheckoutAction,
  charge,
  checkoutAction,
  quote,
  selectedRelease,
} from "@portal/contracts/checkout";
import { sql } from "drizzle-orm";
import type postgres from "postgres";
import { z } from "zod";
import { current, Denied, requireThat } from "../ledger/model.ts";
import {
  captureCampaign,
  checkCode,
  checkOffers,
  hold,
  optIn,
  redeem,
  select,
} from "./campaigns.ts";
import { exception, readDecision, release, staffFinance } from "./finance.ts";
import { associate, type Merchant, purchase, remember, selected } from "./merchant.ts";
import {
  applyOutcome,
  deliver,
  type Intent,
  instruction,
  type Notice,
  orderNotice,
  reconcile,
} from "./outcomes.ts";
import { compare } from "./period.ts";
import { above, edit, lifecycle, preview, ready, type Schedule, schedule } from "./policy.ts";
import { file, filing, offer } from "./refunds.ts";
import { merchantOperations } from "./settlement.ts";
import {
  auditIntent,
  type Context,
  cancelUnsent,
  eligible,
  exposure,
  find,
  matchesRelease,
  type Order,
  profileEligible,
  refreshQuoteTime,
  reserve,
  save,
  transactions,
  view,
} from "./store.ts";
import { remind, renewal, reprice, scheduleChange, upgrade } from "./subscriptions.ts";

// Private synchronous substitutes only. No vendor client or network I/O inside a transaction.
export interface LocalRail {
  handoff(intent: Intent): void;
  lookup(scope: string, order: string): unknown;
  capture(notice: Notice): void;
}
type Command = CheckoutAction["command"];

async function checkMethod(ctx: Context, op: Command) {
  const { s } = ctx;
  if (op.kind === "remove" && op.method === s.primary)
    requireThat((await exposure(ctx)).inFlight?.item.kind !== "subscription", "pending");
  if (!ctx.merchant) return;
  if (op.kind === "recharge" && op.rule)
    requireThat(profileEligible(ctx) && s.primary && (await selected(ctx, s.primary)), "method");
  if (op.kind === "backup" && op.method) requireThat(await selected(ctx, op.method), "method");
  if (op.kind === "default" && s.recharge) requireThat(await selected(ctx, op.method), "method");
}

async function preparePurchase(
  ctx: Context,
  op: Extract<Command, { kind: "preview" | "confirm" }>,
) {
  const {
    s,
    now,
    history: { book },
  } = ctx;
  requireThat(profileEligible(ctx), "recipient");
  const { inFlight, dispute } = await exposure(ctx);
  requireThat(!inFlight && !dispute, "pending");
  if ((op.kind === "preview" ? op.item : s.preview?.item)?.kind === "subscription")
    requireThat(!filing(s) && !lifecycle(book, s, now).retryUntil, "pending");

  if (op.kind === "preview") {
    const release =
      op.item.kind === "subscription" ? selectedRelease(ctx.catalog, op.item) : undefined;
    requireThat((op.edition ?? 0) === (release?.number ?? 0), "stale");
    const next = preview(s, book, ctx.scope, now, op.item, ctx.prices.taxBps, release);
    if (!ctx.merchant && op.item.kind === "subscription")
      next.cycle = { kind: "start", version: "lifecycle-1" };
    if (op.codes) {
      requireThat(!ctx.merchant && op.item.kind === "subscription", "ineligible");
      const benefits = await select(ctx, op.codes, op.item);
      const discount = benefits.find((b) => b.kind === "discount");
      s.preview = quote.parse({
        ...next,
        benefits,
        ...charge(op.item, next.taxBps, discount, release),
      });
    } else s.preview = next;
    return;
  }
  const q = s.preview;
  requireThat(
    q?.id === op.order &&
      matchesRelease(ctx, q) &&
      q.revision === s.revision &&
      q.expires > now &&
      q.term === current(book).id &&
      q.taxBps === ctx.prices.taxBps &&
      q.method === s.primary &&
      ready(book, now, q.item, q.cycle?.kind === "change"),
    "stale",
  );
  reprice(ctx, q);
  if (q.benefits) {
    requireThat(!ctx.merchant, "ineligible");
    // A recorded refusal must not commit a partial hold.
    await ctx.db.transaction(async (db) => {
      const locked = { ...ctx, db };
      try {
        await hold(locked, q);
        await refreshQuoteTime(locked, q);
        // A price or window can change while waiting for campaign capacity.
        // Reject inside the savepoint so neither hold survives a stale quote.
        requireThat(
          q.expires > locked.now &&
            matchesRelease(locked, q) &&
            q.taxBps === ctx.readPrices().taxBps &&
            ready(book, locked.now, q.item),
          "stale",
        );
      } finally {
        ctx.now = locked.now;
        ctx.catalog = locked.catalog;
        ctx.catalogAsOf = locked.catalogAsOf;
        ctx.catalogUntil = locked.catalogUntil;
      }
    });
  }
  return q;
}

async function replay(ctx: Context, c: CheckoutAction) {
  const { db, scope } = ctx;
  const [previous] = await db.execute(
    sql`select revision,intent in (${auditIntent(c)}::jsonb,${JSON.stringify(c)}::jsonb) as same from checkout.settings where scope=${scope} and operation=${c.operation}`,
  );
  if (previous) {
    requireThat(previous.same, "operation");
    const reply = { receipt: z.int().parse(previous.revision) };
    if (c.command.kind === "file" || c.command.kind === "withdraw")
      return view(ctx, { ...reply, request: offer(ctx, await find(ctx, c.command.order)) });
    return view(ctx, reply);
  }
  const [refused] = await db.execute(
    sql`select reason,intent in (${auditIntent(c)}::jsonb,${JSON.stringify(c)}::jsonb) as same from checkout.refusals where scope=${scope} and operation=${c.operation}`,
  );
  if (refused) return new Denied(refused.same ? String(refused.reason) : "operation");
}
// The payer lock orders a status check against the original request. If the check
// wins, fence the late request with a refusal before reporting a terminal result.
async function creditStatus(ctx: Context, operation: string, revision: number) {
  const { db, scope } = ctx;
  requireThat(!ctx.merchant, "ineligible");
  const [saved] = await db.execute(sql`select intent->>'kind' as kind from checkout.settings
    where scope=${scope} and operation=${operation}`);
  if (!saved) await fenceUnknownCredit(ctx, operation, revision);
  return view(ctx, {
    creditStatus: { operation, state: saved?.kind === "redeem" ? "added" : "refused" },
  });
}

async function fenceUnknownCredit(
  { db, scope, member, s, now }: Context,
  operation: string,
  revision: number,
) {
  const [known] = await db.execute(
    sql`select from checkout.refusals where scope=${scope} and operation=${operation}`,
  );
  if (known) return;
  requireThat(!member.verify && member.revision === revision, "owner");
  const [limited] = await db.execute(sql`select from checkout.refusals where scope=${scope}
    and refused>${now - 60_000} and intent->>'kind'='creditStatus' offset 29 limit 1`);
  requireThat(!limited, "ineligible");
  await db.execute(sql`insert into checkout.refusals(scope,operation,intent,refused,reason,actor,prior_revision)
    values(${scope},${operation},'{"kind":"creditStatus"}'::jsonb,${now},'operation',${member.principal},${s.revision})`);
}

async function customer(ctx: Context, c: CheckoutAction): Promise<Billing | string | Denied> {
  const op = c.command;
  if (op.kind === "return") {
    requireThat(!ctx.member.verify);
    const request = offer(ctx, await find(ctx, op.order));
    requireThat(request, "ineligible");
    return view(ctx, { request });
  }
  if (op.kind === "status") return view(ctx);
  if (op.kind === "read") return view(ctx, {}, op.before);
  if (op.kind === "creditStatus") return creditStatus(ctx, op.operation, c.revision);
  if (op.kind === "document") {
    const r = await find(ctx, op.order);
    requireThat(r.state === "paid" && r.captured && !r.disputed, "document");
    return view(ctx, {
      document: {
        quote: r.quote,
        captured: r.captured,
        ...(ctx.merchant ? { issuerPdf: "available" as const } : {}),
      },
    });
  }
  return updateCheckout(ctx, c);
}

async function changePlan(
  ctx: Context,
  op: Extract<CheckoutAction["command"], { kind: "cancel" | "change" | "schedule" | "resume" }>,
) {
  const { s } = ctx;
  const { inFlight, dispute } = await exposure(ctx);
  requireThat(op.kind === "cancel" || (!filing(s) && !inFlight && !dispute), "pending");
  s.preview = null;
  if (op.kind === "change") {
    requireThat((op.edition ?? 0) === ctx.catalog[op.item.plan].number, "stale");
    s.preview = upgrade(ctx, op.item);
  } else scheduleChange(ctx, op);
}

function checkUpdate({ member, s }: Context, c: CheckoutAction) {
  const op = c.command;
  requireThat(c.revision === member.revision && c.expected === s.revision, "stale");
  const revoke =
    op.kind === "cancel" ||
    (op.kind === "optIn" && !op.enabled) ||
    (op.kind === "recharge" && !op.rule) ||
    (op.kind === "backup" && !op.method);
  requireThat(!member.verify || revoke, "owner");
}

async function checkLookupLimit({ db, scope, now }: Context, op: CheckoutAction["command"]) {
  // Bound failed code lookups per payer. Replays, status and ordinary
  // checkout remain available. Throttled requests create no additional rows.
  if (op.kind === "checkGrant" || op.kind === "redeem" || (op.kind === "preview" && op.codes)) {
    const [limited] = await db.execute(sql`select 1 from checkout.refusals where scope=${scope}
      and refused>${now - 60_000} and (intent->>'kind'='redeem' or (reason='ineligible' and intent->>'kind' in ('checkGrant','preview')))
      offset 29 limit 1`);
    requireThat(!limited, "ineligible");
  }
}
async function preparePromotion(
  ctx: Context,
  op: Extract<CheckoutAction["command"], { kind: "redeem" | "optIn" }>,
  operation: string,
) {
  requireThat(!ctx.merchant, "ineligible");
  if (op.kind === "optIn") {
    await optIn(ctx, op.enabled);
    return;
  }
  const { inFlight, dispute } = await exposure(ctx);
  requireThat(!inFlight && !dispute, "pending");
  return redeem(ctx, op.code, operation, op.expected);
}

async function completeUpdate(ctx: Context, c: CheckoutAction, grant?: () => Promise<void>) {
  const { s } = ctx;
  const op = c.command;
  if (grant) await grant();
  if (ctx.merchant && op.kind === "save") {
    const method = s.methods.at(-1);
    requireThat(method);
    await associate(ctx, ctx.merchant, method);
  }
  await save(ctx, c);
  if (op.kind === "file" || op.kind === "withdraw")
    return view(ctx, { receipt: s.revision, request: offer(ctx, await find(ctx, op.order)) });
  return view(ctx, { receipt: s.revision, ...(s.preview ? { preview: s.preview } : {}) });
}
async function updateCheckout(ctx: Context, c: CheckoutAction) {
  const {
    scope,
    member,
    db,
    s,
    now,
    history: { book },
  } = ctx;
  const op = c.command;
  const prior = await replay(ctx, c);
  if (prior) return prior;
  await checkLookupLimit(ctx, op);
  let grant: (() => Promise<void>) | undefined;
  try {
    checkUpdate(ctx, c);
    if (op.kind === "checkGrant") {
      requireThat(!ctx.merchant, "ineligible");
      return op.all
        ? view(ctx, { checkedOffers: await checkOffers(ctx, op.code, op.additional) })
        : view(ctx, { grantPreview: await checkCode(ctx, op.code) });
    }
    if (op.kind === "file" || op.kind === "withdraw") {
      const { inFlight, dispute } = await exposure(ctx);
      await file(ctx, op, await find(ctx, op.order), !!inFlight || dispute);
    } else if (
      op.kind === "change" ||
      op.kind === "schedule" ||
      op.kind === "resume" ||
      op.kind === "cancel"
    ) {
      await changePlan(ctx, op);
    } else if (op.kind === "preview" || op.kind === "confirm") {
      const quote = await preparePurchase(ctx, op);
      if (quote) return reserve(ctx, quote, c);
    } else if (op.kind === "optIn" || op.kind === "redeem") {
      grant = await preparePromotion(ctx, op, c.operation);
      s.preview = null;
    } else {
      s.preview = null;
      await checkMethod(ctx, op);
      edit(s, op, book, now, ctx.prices.taxBps);
    }
  } catch (error) {
    if (!(error instanceof Denied)) throw error;
    await db.execute(
      sql`insert into checkout.refusals(scope,operation,intent,refused,reason,actor,prior_revision) values(${scope},${c.operation},${auditIntent(c)}::jsonb,${ctx.now},${error.message},${member.principal},${s.revision})`,
    );
    return error;
  }
  return completeUpdate(ctx, c, grant);
}

async function authorized(
  ctx: Context,
  id: string,
  sid: string | null,
  claimed: boolean,
  prepared = true,
) {
  const r = await find(ctx, id);
  if (r.state !== "pending" || r.claimed !== claimed || r.disputed) return;
  const [authority] = await ctx.db.execute(
    sql`select checkout.owner(${ctx.scope},${sid}) is not null as valid`,
  );
  if (
    !prepared ||
    !authority?.valid ||
    !eligible(ctx, r) ||
    !ready(ctx.history.book, ctx.now, r.quote.item, r.quote.cycle?.kind === "change") ||
    (await exposure(ctx)).dispute
  ) {
    await cancelUnsent(ctx, r);
    return;
  }
  return r;
}

function stillAuthorized(ctx: Context, r: Order) {
  return (
    eligible(ctx, r) &&
    r.quote.taxBps === ctx.readPrices().taxBps &&
    ready(ctx.history.book, ctx.now, r.quote.item, r.quote.cycle?.kind === "change")
  );
}

// Isolated host inventory only. Never give a payer or the worker the
// custodian connection. The worker resolves each ID to its own scoped pool.
export async function campaignHolders(custodian: postgres.Sql) {
  const rows =
    await custodian`select distinct scope from campaigns.redemption where state='held' order by scope`;
  return rows.map((r) => z.uuid().parse(r.scope));
}

export function checkout(
  account: postgres.Sql,
  receipts: postgres.Sql,
  rail: LocalRail | { merchant: Merchant; capture: LocalRail["capture"] },
  prices: () => Schedule,
  clock?: () => number,
) {
  const m = "merchant" in rail ? rail.merchant : undefined;
  const locked = transactions(account, receipts, () => schedule.parse(prices()), clock, m);
  const routed = m ? merchantOperations(m, locked) : undefined;

  async function send(scope: string, id: string, sid: string | null) {
    // An unclaimed reservation may expire during preparation. Claim before
    // calling the transport so even a lost commit reply cannot allow a resend.
    let prepared = true;
    if (m) {
      const p = await locked(scope, "term", null, async (ctx) => {
        const r = await authorized(ctx, id, sid, false);
        return r && purchase(ctx, m, r);
      });
      if (!p) return;
      try {
        await m.prepare(p);
      } catch {
        prepared = false;
      }
    }
    const claimed = await locked(scope, "term", null, async (ctx) => {
      if (!(await authorized(ctx, id, sid, false, prepared))) return false;
      await ctx.db.execute(
        sql`update checkout.orders set claimed=true where scope=${scope} and id=${id}`,
      );
      return true;
    });
    if (!claimed) return;
    const started = await locked(scope, "term", null, async (ctx) => {
      const r = await authorized(ctx, id, sid, true);
      if (!r) return;
      const p = m ? await purchase(ctx, m, r) : undefined;
      await refreshQuoteTime(ctx, r.quote);
      if (!stillAuthorized(ctx, r)) return cancelUnsent(ctx, r);
      if ("handoff" in rail) return rail.handoff(instruction(r));
      requireThat(p, "order");
      return { result: rail.merchant.start(p).catch(() => null) };
    });
    if (started && m) {
      const refs = await started.result;
      if (refs) await locked(scope, "term", null, (ctx) => remember(ctx, m, id, refs), "inbox");
    }
  }
  // An inactive account can still have an outstanding payment. Process only
  // existing campaign evidence. Never grant service or start another charge.
  async function reconcileCampaign(ctx: Context) {
    if (!("lookup" in rail)) return;
    const [pending] = await ctx.db.execute(sql`select id from checkout.orders
      where scope=${ctx.scope} and state in ('pending','review') and quote ? 'benefits'`);
    if (!pending) return;
    const r = await find(ctx, z.uuid().parse(pending.id));
    if (r.disputed) return;
    if (!r.claimed) {
      if (r.state === "pending" && r.quote.expires <= ctx.now) await cancelUnsent(ctx, r);
      return;
    }
    const raw = rail.lookup(ctx.scope, r.quote.id);
    if (raw != null) await applyOutcome(ctx, r, raw);
  }
  async function pending(scope: string) {
    return locked(
      scope,
      "term",
      null,
      async (ctx) => {
        if (ctx.merchant) return;
        if (!ctx.member.active) {
          await reconcileCampaign(ctx);
          return "inactive";
        }
        const { inFlight, dispute } = await exposure(ctx);
        if (!inFlight || dispute) return;
        const r = await find(ctx, inFlight.order);
        return r.claimed ? inFlight.order : undefined;
      },
      "reconcile",
    );
  }
  async function poll(scope: string, id: string) {
    id = z.uuid().toLowerCase().parse(id);
    if (routed) return routed.poll(scope, id);
    requireThat("lookup" in rail);
    const kind = await locked(
      scope,
      "term",
      null,
      async (ctx) => (await find(ctx, id)).quote.item.kind,
    );
    return locked(scope, kind === "subscription" ? "term" : "purchase", null, async (ctx) => {
      const r = await find(ctx, id);
      if (!r.claimed) return r.disputed ? "review" : r.state;
      const raw = rail.lookup(ctx.scope, id);
      if (raw == null) return r.disputed ? "review" : r.state;
      return applyOutcome(ctx, r, raw);
    });
  }
  return {
    captureCampaign: (scope: string, id: string) =>
      locked(
        scope,
        "term",
        null,
        (ctx) => (ctx.member.active ? captureCampaign(ctx, id) : Promise.resolve(false)),
        "capture",
      ),
    comparePeriod: (scope: string, value: unknown) =>
      locked(scope, "term", null, (ctx) => compare(ctx, value), m ? "compare" : "inbox"),
    financeStatus: m ? undefined : readDecision(account),
    finance: m ? undefined : staffFinance(locked, clock),
    releaseRefund: m ? undefined : release(locked),
    external: (scope: string, input: unknown) =>
      locked(scope, "term", null, (ctx) => exception(ctx, input)),
    async recordDocument(
      scope: string,
      actor: string,
      target: string | null,
      format: "pdf" | "record",
    ) {
      await account`insert into checkout.document_access(scope,actor,target,format,allowed)
        values(${scope},${actor},${target},${format},${target !== null})`;
    },
    async customer(sid: string, input: unknown) {
      z.string().min(1).parse(sid);
      const c = checkoutAction.parse(input);
      const op = c.command;
      const pool =
        op.kind === "file" || op.kind === "withdraw"
          ? await locked(c.scope, "term", sid, async (ctx) =>
              (await find(ctx, op.order)).quote.item.kind === "subscription"
                ? ("term" as const)
                : ("purchase" as const),
            )
          : "term";
      const result = await locked(c.scope, pool, sid, (ctx) => customer(ctx, c));
      if (result instanceof Denied) throw result;
      if (c.command.kind === "status" && typeof result !== "string" && result.inFlight) {
        // A browser can ask for a lookup of its own pending intent. Neither
        // the merchant reference nor the outcome comes from this request.
        await poll(c.scope, result.inFlight.order);
        return locked(c.scope, "term", sid, (ctx) => view(ctx));
      }
      if (
        pool === "purchase" &&
        !m &&
        typeof result !== "string" &&
        (op.kind === "file" || op.kind === "withdraw")
      )
        return locked(c.scope, "term", sid, async (ctx) =>
          view(ctx, { receipt: result.receipt, request: offer(ctx, await find(ctx, op.order)) }),
        );
      if (typeof result !== "string") return result;
      await send(c.scope, result, sid);
      return locked(c.scope, "term", sid, (ctx) => view(ctx, { receipt: c.expected + 1 }));
    },
    poll,
    claimTick: (scope: string) =>
      locked(
        scope,
        "term",
        null,
        async (ctx) => {
          requireThat(!ctx.merchant, "merchant");
          const token = crypto.randomUUID();
          const [lease] = await ctx.db.execute(sql`insert into checkout.ticks(scope,lease,due)
        values(${ctx.scope},${token},${ctx.now + 60000})
        on conflict(scope) do update set lease=excluded.lease,due=excluded.due
        where checkout.ticks.due<=${ctx.now} returning lease`);
          return lease ? token : undefined;
        },
        "inbox",
      ),
    finishTick: (scope: string, token: string, failed: boolean) =>
      locked(
        scope,
        "term",
        null,
        async (ctx) => {
          requireThat(!ctx.merchant, "merchant");
          await ctx.db.execute(sql`update checkout.ticks
        set lease=null, failures=case when ${failed} then least(failures+1,5) else 0 end,
        due=${ctx.now}::bigint + case when ${failed} then 30000*(1<<failures) else 15000 end
        where scope=${ctx.scope} and lease=${token}`);
        },
        "inbox",
      ),
    async reconcilePending(scope: string) {
      const id = await pending(scope);
      return id && id !== "inactive" ? poll(scope, id) : id;
    },
    routed,
    async trigger(scope: string) {
      const id = await locked(scope, "term", null, async (ctx) => {
        const {
          s,
          history: { book },
          now,
        } = ctx;
        if (!s.recharge) return;
        if (above(book, s)) {
          if (!s.armed) {
            s.armed = true;
            s.preview = null;
            await save(ctx);
          }
          return;
        }
        const item = { kind: "automatic" as const, cents: s.recharge.cents };
        if (!s.armed || (await exposure(ctx)).reason !== "allowed" || !ready(book, now, item))
          return;
        const q = preview(s, book, scope, now, item, ctx.prices.taxBps);
        s.armed = false;
        s.reservedCrossing = q.id;
        return reserve(ctx, q);
      });
      if (id) await send(scope, id, null);
      return id;
    },
    deliver: (scope: string) =>
      locked(scope, "term", null, (ctx) => deliver(ctx, (n) => rail.capture(n))),
    payout: (scope: string, id: string, value: unknown) =>
      locked(
        scope,
        "term",
        null,
        async (ctx) => {
          requireThat(!ctx.merchant, "merchant");
          return reconcile(ctx, await find(ctx, id), value);
        },
        "compare",
      ),
    async renew(scope: string) {
      const id = await locked(scope, "term", null, async (ctx) => {
        const { dispute, inFlight } = await exposure(ctx);
        if (dispute || inFlight) return;
        const q = await renewal(ctx);
        if (q) return reserve(ctx, q);
      });
      if (id) await send(scope, id, null);
      return id;
    },
    notice: (scope: string, key: string) =>
      locked(
        scope,
        "term",
        null,
        async (ctx) => {
          if (!ctx.member.active) return;
          // Capture the temporary hold under the same lock as the order.
          if (ctx.member.verify) return null;
          const [owner, id, offset] = key.split("/");
          if (owner !== ctx.scope || !id) return;
          if (offset) {
            if ((await exposure(ctx)).dispute) return;
            const n = remind(ctx, true);
            return n?.key === key ? n : undefined;
          }
          const r = await find(ctx, id);
          const failure =
            (r.quote.item.kind === "automatic" && ["declined", "cancelled"].includes(r.state)) ||
            (r.quote.cycle?.kind === "renewal" &&
              r.serial > 0 &&
              ["declined", "cancelled"].includes(r.state));
          if (!r.disputed && (r.state === "paid" || failure))
            return orderNotice(ctx, id, r.state, r.quote.item.kind);
        },
        "maintain",
      ),
    reminder: (scope: string) =>
      locked(scope, "term", null, async (ctx) => {
        if ((await exposure(ctx)).dispute) return false;
        const n = remind(ctx);
        if (!n) return false;
        await save(ctx);
        const expiry = n.expires;
        const [route] = await ctx.db.execute(
          sql`select mail.reminder(${ctx.scope},${n.key},${ctx.now},${expiry}) as queued`,
        );
        if (!route?.queued) rail.capture(n);
        return true;
      }),
    // Preserve the P06 rehearsal entry points. They cannot dispatch a payment.
    cancellation: (scope: string, term: string) =>
      locked(scope, "term", null, async (ctx) => {
        const active = current(ctx.history.book);
        requireThat(!ctx.history.book.paused && active.id === term && active.plan !== "Free");
        ctx.s.cancelled = term;
        ctx.s.mandate = null;
        if (ctx.s.contract) ctx.s.contract.reminders = [];
        ctx.s.preview = null;
        await save(ctx);
      }),
    simulatedBackup: (
      scope: string,
      term: string,
      method: string,
      outcome: "declined" | "unknown",
      revision: number,
    ) =>
      locked(scope, "term", null, async (ctx) => {
        const {
          s,
          now,
          history: { book },
        } = ctx;
        const { dispute, inFlight } = await exposure(ctx);
        if (book.paused || dispute || inFlight) return null;
        const { retryUntil } = lifecycle(book, s, now);
        const active = current(book);
        const expected = active.plan === "Free" ? s.paidTerm?.id : active.id;
        return term === expected &&
          retryUntil &&
          outcome === "declined" &&
          s.revision === revision &&
          s.primary === method &&
          !ctx.member.verify
          ? s.backup
          : null;
      }),
  };
}
