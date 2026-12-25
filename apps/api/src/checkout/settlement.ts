import { sql } from "drizzle-orm";
import { z } from "zod";
import { requireThat } from "../ledger/model.ts";
import {
  dispute,
  type Envelope,
  evidence,
  type Merchant,
  purchase,
  receive,
  reference,
  remember,
  signal,
} from "./merchant.ts";
import { applyOutcome, instruction } from "./outcomes.ts";
import { find, type transactions } from "./store.ts";

export function merchantOperations(m: Merchant, locked: ReturnType<typeof transactions>) {
  async function prepare(scope: string, id: string) {
    const p = await locked(scope, "term", null, async (ctx) =>
      purchase(ctx, m, await find(ctx, id)),
    );
    try {
      await m.prepare(p);
      return true;
    } catch {
      // No call to start was made. Do not leave a non-payable quote in flight.
      return false;
    }
  }

  async function poll(scope: string, id: string) {
    const snapshot = await locked(scope, "term", null, async (ctx) => {
      const r = await find(ctx, id);
      const proof = await evidence(ctx, id);
      if (proof === "conflict" || r.disputed || proof?.signal.kind === "review")
        return dispute(ctx, id);
      if (r.state !== "pending" && r.state !== "review") {
        if (proof && proof.signal.kind !== r.state) return dispute(ctx, id);
        return r.state;
      }
      return { p: await purchase(ctx, m, r), proof };
    });
    if (typeof snapshot === "string") return snapshot;
    const { p, proof } = snapshot;
    const result = await m.read(p, proof?.signal);
    return locked(
      scope,
      p.quote.item.kind === "subscription" ? "term" : "purchase",
      null,
      async (ctx) => {
        const r = await find(ctx, id);
        const current = await evidence(ctx, id);
        if (current === "conflict" || current?.signal.kind === "review" || r.disputed)
          return dispute(ctx, id);
        if (r.state !== "pending" && r.state !== "review") return r.state;
        if (current?.event !== proof?.event) return "pending";
        if (result.state === "review" || !(await remember(ctx, m, id, result.links)))
          return dispute(ctx, id);
        if (!proof && result.links.payment) {
          const joined = await evidence(ctx, id);
          if (joined === "conflict" || joined?.signal.kind === "review") return dispute(ctx, id);
        }
        if (!proof || result.state === "pending") return r.state;
        if (proof.signal.at < r.authorized || proof.signal.at > ctx.now) return dispute(ctx, id);
        if (result.state !== proof.signal.kind || result.links.payment !== proof.signal.payment)
          return dispute(ctx, id);
        // There is one independently verified final outcome per initial purchase.
        // Provider event times and delivery IDs are not ordered revisions.
        return applyOutcome(ctx, r, {
          intent: instruction(r),
          event: proof.event,
          serial: 1,
          state: result.state,
          captured: result.state === "paid" ? proof.signal.at : null,
        });
      },
    );
  }
  async function ingest(envelope: Envelope, now: number) {
    const n = m.verify(envelope, now);
    const { scope } = m;
    const id = await locked(scope, "term", null, async (ctx) => {
      const [row] = n.correlation
        ? await ctx.db.execute(
            sql`select id from checkout.orders where scope=${scope} and payment=${n.correlation}`,
          )
        : await ctx.db.execute(
            sql`select id from checkout.links where scope=${scope} and issuer=${m.issuer} and kind='payment' and reference=${n.signal.payment}`,
          );
      if (n.customer) requireThat(n.customer === m.customer, "owner");
      if (!row) {
        // A signed reversal can arrive before a hosted payment can be looked up.
        requireThat(!n.correlation && n.customer === m.customer && n.signal.at <= ctx.now, "order");
        await receive(ctx, m, null, n);
        return null;
      }
      const id = z.uuid().parse(row.id);
      const r = await find(ctx, id);
      const p = await purchase(ctx, m, r);
      if (
        n.signal.at < p.authorized ||
        n.signal.at > ctx.now ||
        (p.links.payment && p.links.payment !== n.signal.payment)
      ) {
        await dispute(ctx, id);
        return null;
      }
      if (!(await receive(ctx, m, id, n))) return null;
      // Preserve the signed customer and payment association for case inspection
      // even when an earlier reversal bars settlement.
      if (
        !p.links.payment &&
        n.correlation &&
        n.customer === m.customer &&
        !(await remember(ctx, m, id, { payment: n.signal.payment }))
      )
        return null;
      const proof = await evidence(ctx, id);
      if (proof === "conflict" || n.signal.kind === "review") {
        await dispute(ctx, id);
        return null;
      }
      return id;
    });
    // The inbox transaction has committed before any remote read. Retry by
    // polling this order, never by creating another session.
    return id ? poll(scope, id) : "review";
  }

  async function invoice(sid: string, id: string) {
    requireThat(sid && z.uuid().safeParse(id).success, "session");
    const check = () =>
      locked(m.scope, "term", sid, async (ctx) => {
        const r = await find(ctx, id);
        requireThat(r.state === "paid" && !r.disputed, "document");
        const p = await purchase(ctx, m, r);
        requireThat(p.links.payment, "document");
        return p;
      });
    const p = await check();
    const file = await m.invoice(p);
    const bound = await locked(m.scope, "term", sid, async (ctx) => {
      const r = await find(ctx, id);
      requireThat(r.state === "paid" && !r.disputed, "document");
      return remember(ctx, m, id, { invoice: file.reference });
    });
    requireThat(bound, "document");
    return file.bytes;
  }
  async function inspect(delivery: string) {
    const snapshot = await locked(
      m.scope,
      "term",
      null,
      async (ctx) => {
        const [row] = await ctx.db.execute(
          sql`select coalesce(d.id,l.id) as id,d.signal from checkout.deliveries d
            left join checkout.links l on l.scope=d.scope and l.issuer=d.issuer and l.kind='payment' and l.reference=d.signal->>'payment'
            where d.issuer=${m.issuer} and d.scope=${m.scope} and d.delivery=${reference.parse(delivery)}`,
        );
        const proof = signal.parse(row?.signal);
        requireThat(proof.claim, "case");
        const r = await find(ctx, z.uuid().parse(row?.id));
        const p = await purchase(ctx, m, r);
        requireThat(p.links.payment === proof.payment, "case");
        return { p, claim: proof.claim };
      },
      "compare",
    );
    return m.inspect(snapshot.p, snapshot.claim);
  }
  async function compare(id: string, batch: unknown) {
    const check = () =>
      locked(
        m.scope,
        "term",
        null,
        async (ctx) => {
          const r = await find(ctx, z.uuid().parse(id));
          if (ctx.history.book.lots.get(`paid-${r.quote.id}`)?.refunded) return null;
          requireThat(!r.disputed && r.state === "paid", "order");
          return purchase(ctx, m, r);
        },
        "compare",
      );
    const p = await check();
    if (!p || !(await m.compare(p, batch))) return false;
    return (await check())?.links.payment === p.links.payment;
  }
  return { prepare, poll, ingest, invoice, inspect, compare, scope: m.scope };
}
