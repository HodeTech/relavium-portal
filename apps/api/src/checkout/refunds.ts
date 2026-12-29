import { type CheckoutAction, type ReturnView, transfer } from "@portal/contracts/checkout";
import { held } from "../ledger/funds.ts";
import { current, day, open, requireThat } from "../ledger/model.ts";
import { append } from "../ledger/store.ts";
import { valid } from "../ledger/windows.ts";
import { above, type Settings } from "./policy.ts";
import type { Context, Order } from "./store.ts";
import { remaining } from "./subscriptions.ts";

type Claim = Settings["claims"][string];
type FileCommand = Extract<CheckoutAction["command"], { kind: "file" | "withdraw" }>;
export function filing(s: Settings) {
  return s.contract && s.claims[s.contract.order]?.state === "filed";
}
export function offer(ctx: Context, r: Order): ReturnView | undefined {
  const {
    history: { book },
    s,
    now,
  } = ctx;
  const { id, item, total } = r.quote;
  const prior = s.claims[id];
  if (ctx.merchant || r.state !== "paid" || !r.captured) return;
  const deadline = r.captured + 7 * day;
  const info = { order: id, item, deadline, sequence: book.seq };
  if (prior && prior.state !== "filed") {
    const lot = book.lots.get(`paid-${id}`);
    return {
      ...info,
      amount: prior.amount,
      state: prior.state === "pending" && lot?.spent ? "consumed" : prior.state,
      waiting: !!lot && !!held(book, lot.id),
      filed: prior.filed,
      basis: prior.state === "pending" ? prior.basis : undefined,
    };
  }
  if (!prior && (now >= deadline || r.disputed)) return;
  const state = prior ? "filed" : "available";
  if (item.kind === "subscription") return subscriptionOffer(ctx, r, info, prior);
  const l = book.lots.get(`paid-${id}`);
  if (!l || l.claim || l.spent || l.refunded) return;
  return { ...info, state, amount: total, waiting: held(book, l.id) > 0 };
}

function subscriptionOffer(
  ctx: Context,
  r: Order,
  info: Pick<ReturnView, "order" | "item" | "deadline" | "sequence">,
  prior: Claim | undefined,
): ReturnView | undefined {
  const {
    history: { book },
    s,
    now,
  } = ctx;
  const { id, taxBps } = r.quote;
  const state = prior ? "filed" : "available";
  const t = current(book),
    c = s.contract;
  // A continuous renewal keeps the original service history while the
  // filing and settlement refer to the new payment.
  const serviceTerm = prior?.term ?? (c?.order === id ? c.term : undefined);
  const waiting = Array.from(book.attempts.values()).some(
    (a) => open(a) && a.term === serviceTerm && !a.parts.length,
  );
  if (!c?.eligible || c.order !== id || t.id !== c.term || !valid(t, now))
    return prior ? { ...info, state, waiting, amount: 0, filed: prior.filed } : undefined;
  const amount = waiting
    ? 0
    : transfer(remaining(book, now, c.value, c.item.months), 0, taxBps).refund;
  if (!waiting && !amount && !prior) return;
  return { ...info, state, waiting, amount, filed: prior?.filed };
}

async function post(ctx: Context, key: string, input: unknown) {
  // A journal failure must abort the entire transaction including the case.
  if (!(await append(ctx.db, ctx.scope, ctx.history, { actor: ctx.actor }, key, input, ctx.now)))
    throw new Error("return history");
}
export async function file(ctx: Context, op: FileCommand, r: Order, blocked: boolean) {
  const { s, now } = ctx;
  const v = offer(ctx, r);
  requireThat(v, "stale");
  const id = v.order,
    prior = s.claims[id];
  const plan = v.item.kind === "subscription";
  if (op.kind === "withdraw") {
    requireThat(
      prior &&
        ((prior.state === "pending" && prior.amount === op.amount) || prior.state === "filed"),
    );
    requireThat(v.amount === op.amount, "stale");
    return finish(ctx, r, false, "withdrawn");
  }
  requireThat(v.state === "available" || v.state === "filed", "stale");
  // A timely request protects the deadline even if the quoted usage
  // changed first. Only an unchanged amount and sequence may pause service.
  const changed = v.sequence !== op.sequence || v.amount !== op.amount;
  const wait = plan && (v.waiting || blocked || changed);
  if (!plan) requireThat(v.amount === op.amount, "stale");
  requireThat(wait ? !prior : v.amount > 0);
  const claim: Claim = {
    state: wait ? "filed" : "pending",
    amount: wait ? 0 : v.amount,
    filed: prior?.filed ?? now,
    sequence: v.sequence,
  };
  if (plan) {
    const c = s.contract;
    requireThat(c?.order === id);
    claim.term = c.term;
    c.reminders = [];
    if (!wait) {
      claim.basis = remaining(ctx.history.book, now, c.value, c.item.months);
      claim.frozen = now;
      await post(ctx, `pause-${id}`, { type: "pause", term: c.term, free: `review-${id}` });
    }
  } else await post(ctx, `file-${id}`, { type: "file", lot: `paid-${id}`, claim: `case-${id}` });
  s.claims[id] = claim;
  s.preview = null;
}

async function closeSubscription(ctx: Context, id: string, approve: boolean) {
  const {
    s,
    history: { book },
  } = ctx;
  const term = book.paused?.term.id;
  requireThat(term && s.contract?.order === id && term === s.contract.term);
  await post(ctx, `close-${id}`, {
    type: "restore",
    term,
    ...(approve ? { retire: true } : {}),
  });
  if (approve) {
    s.contract = null;
    s.paidTerm = null;
    s.cancelled = null;
    s.recharge = null;
    s.armed = false;
    s.approvedTax = null;
    s.reapprove = false;
    s.reservedCrossing = null;
  }
}

async function closePurchase(ctx: Context, id: string, approve: boolean) {
  const { book } = ctx.history;
  const lot = `paid-${id}`,
    l = book.lots.get(lot);
  requireThat(l && !l.refunded && (!approve || (!l.spent && !held(book, lot))), "pending");
  if (!l.spent)
    await post(ctx, `close-${id}`, {
      type: "refund",
      lot,
      claim: `case-${id}`,
      reference: `return-${id}`,
      ...(approve ? {} : { release: true }),
    });
}

export async function finish(
  ctx: Context,
  r: Order,
  approve: boolean,
  state: "approved" | "denied" | "withdrawn",
) {
  const {
    s,
    history: { book },
  } = ctx;
  const { id, item } = r.quote;
  const c = s.claims[id];
  requireThat(c && (c.state === "pending" || (!approve && c.state === "filed")));
  if (c.state === "pending") {
    if (item.kind === "subscription") await closeSubscription(ctx, id, approve);
    else await closePurchase(ctx, id, approve);
  }
  // Crossings while paid automation was suspended are not collection authority.
  if (item.kind !== "subscription" || (s.contract?.order === id && !approve))
    s.armed = above(book, s);
  c.state = state;
  c.decided = ctx.now;
  s.preview = null;
}
