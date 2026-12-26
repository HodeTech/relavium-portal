import type { Finance } from "@portal/contracts/staff";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import type postgres from "postgres";
import { z } from "zod";
import type { DB } from "../access/common.ts";
import { requireThat, time, units } from "../ledger/model.ts";
import { append, instant, readBook } from "../ledger/store.ts";
import { finish, offer } from "./refunds.ts";
import { type Context, exposure, find, save, type transactions } from "./store.ts";

type Lock = ReturnType<typeof transactions>;
export interface Adjustments {
  correct: postgres.Sql;
  worker: postgres.Sql;
  verified(
    scope: string,
    reference: string,
  ): { lot: string; attempt: string; verifiedOvercharge: string } | undefined;
}
async function record(db: DB, scope: string, input: Finance, now: number) {
  const { actor, decisionId } = input;
  const body = JSON.stringify(input);
  const [prior] = await db.execute(sql`select intent=${body}::jsonb as same from metering.decisions
 where scope=${scope} and actor=${actor} and decision=${decisionId}`);
  if (prior) {
    requireThat(prior.same);
    return false;
  }
  await db.execute(sql`insert into metering.decisions(scope,actor,decision,intent,effective)
 values(${scope},${actor},${decisionId},${body}::jsonb,${now})`);
  return true;
}

async function adjust(scope: string, input: Finance, source: Adjustments, clock?: () => number) {
  const t = input.task;
  requireThat(t.kind === "goodwill" || t.kind === "correction");
  const gift = t.kind === "goodwill";
  return drizzle(gift ? source.worker : source.correct).transaction(async (db) => {
    await db.execute(sql`set local lock_timeout='2s'`);
    const [row] = await db.execute(
      sql`select session_user as actor,metering.authorize(${scope},null,${gift ? "grant" : "correct"}) as allowed`,
    );
    requireThat(row?.allowed);
    const now = clock ? time.parse(clock()) : await instant(db);
    if (await record(db, scope, input, now)) {
      const history = await readBook(db, scope);
      const id = `case-${t.reference}`;
      const evidence = gift ? undefined : source.verified(scope, t.reference);
      requireThat(gift || (evidence && units(evidence.verifiedOvercharge) === units(t.amountUSD)));
      const command = gift
        ? {
            type: "grant",
            lot: id,
            origin: id,
            currency: "USD",
            source: "goodwill",
            validDays: t.validDays ?? 30,
            amountUSD: t.amountUSD,
          }
        : { type: "correct", ...evidence, amountUSD: t.amountUSD, reason: t.reason };
      requireThat(await append(db, scope, history, { actor: String(row.actor) }, id, command, now));
    }
    return { recorded: true };
  });
}

export function staffFinance(locked: Lock, clock?: () => number) {
  return async (scope: string, input: Finance, source?: Adjustments) => {
    const t = input.task;
    if (t.kind !== "refund" && t.kind !== "inspect") {
      requireThat(source);
      return adjust(scope, input, source, clock);
    }
    const pool = await locked(scope, "term", null, async (ctx) => {
      requireThat(!ctx.merchant);
      return (await find(ctx, t.order)).quote.item.kind === "subscription"
        ? ("term" as const)
        : ("purchase" as const);
    });
    return locked(scope, pool, null, async (ctx) => {
      if (!(await record(ctx.db, scope, input, ctx.now)) && t.kind === "refund")
        return { recorded: true };
      const r = await find(ctx, t.order),
        v = offer(ctx, r);
      requireThat(
        v?.state === "pending" ||
          v?.state === "consumed" ||
          (v?.state === "filed" && !v.amount && !v.waiting),
      );
      const { inFlight, dispute } = await exposure(ctx);
      const waiting = v.waiting || dispute || !!inFlight;
      const blocked = waiting || v.state === "consumed" || v.state === "filed";
      if (t.kind === "inspect")
        return {
          order: t.order,
          amount: v.amount,
          expected: ctx.s.revision,
          filed: v.filed,
          blocked,
          waiting,
        };
      const approve = t.reason === "eligible";
      requireThat(
        !waiting &&
          t.amount === v.amount &&
          t.expected === ctx.s.revision &&
          (!approve || !blocked),
      );
      await finish(ctx, r, approve, approve ? "approved" : "denied");
      await save(ctx);
      return { recorded: true };
    });
  };
}

const instruction = z.strictObject({
  scope: z.uuid(),
  order: z.uuid(),
  payment: z.uuid(),
  method: z.uuid(),
  amount: z.int().positive(),
  currency: z.literal("USD"),
});
export type ReturnInstruction = z.infer<typeof instruction>;
const result = z.discriminatedUnion("state", [
  z.strictObject({ instruction, state: z.literal("failed"), reference: z.uuid().toLowerCase() }),
  z.strictObject({
    instruction,
    state: z.literal("posted"),
    reference: z.uuid().toLowerCase(),
    posted: time,
  }),
]);
export interface LocalReturns {
  send(value: ReturnInstruction): void;
  lookup(value: ReturnInstruction): unknown;
}
export function release(locked: Lock) {
  return async (scope: string, id: string, rail: LocalReturns) => {
    const order = z.uuid().toLowerCase().parse(id);
    const { value, send } = await locked(scope, "term", null, async (ctx) => {
      const r = await find(ctx, order),
        c = ctx.s.claims[order];
      requireThat(!ctx.merchant && c && !r.disputed && r.state === "paid");
      if (c.state === "posted") return { value: null, send: false };
      const send = c.state === "approved";
      requireThat(send || c.state === "submitted" || c.state === "failed");
      const value = instruction.parse({
        scope,
        order,
        payment: r.payment,
        method: r.quote.method,
        amount: c.amount,
        currency: "USD",
      });
      if (send) {
        c.state = "submitted";
        c.submitted = ctx.now;
        await save(ctx);
      }
      return { value, send };
    });
    if (!value) return "posted";
    // Durable claim first. Even a lost acknowledgement permits only a lookup.
    if (send) rail.send({ ...value });
    const raw = rail.lookup({ ...value });
    if (!raw) return "pending";
    const out = result.parse(raw);
    requireThat(JSON.stringify(out.instruction) === JSON.stringify(value));
    return locked(scope, "term", null, async (ctx) => {
      const c = ctx.s.claims[order];
      requireThat(c && !(await find(ctx, order)).disputed);
      if (out.state === "posted")
        requireThat(c.submitted && out.posted >= c.submitted && out.posted <= ctx.now);
      if (c.state === "posted") {
        requireThat(
          out.state === "posted" && c.reference === out.reference && c.posted === out.posted,
        );
        return c.state;
      }
      requireThat(
        !Object.values(ctx.s.claims).some(
          (other) => other !== c && other.reference === out.reference,
        ),
      );
      requireThat(!c.reference || c.reference === out.reference);
      if (c.state !== out.state) {
        c.state = out.state;
        c.reference = out.reference;
        if (out.state === "posted") c.posted = out.posted;
        await save(ctx);
      }
      return out.state;
    });
  };
}

const external = z.strictObject({
  order: z.uuid(),
  reference: z.uuid().toLowerCase(),
  payment: z.uuid(),
  kind: z.enum(["mandatory", "provider", "duplicate", "chargeback"]),
  amount: z.int().positive(),
  currency: z.literal("USD"),
});
export async function exception(ctx: Context, raw: unknown) {
  const e = external.parse(raw),
    { db, scope } = ctx;
  const r = await find(ctx, e.order);
  requireThat(!ctx.merchant && r.payment === e.payment && e.amount <= r.quote.total);
  const body = JSON.stringify(e);
  const [prior] = await db.execute(
    sql`select body=${body}::jsonb as same from checkout.exceptions where scope=${scope} and reference=${e.reference} order by same desc limit 1`,
  );
  if (prior?.same) return "duplicate";
  await db.execute(
    sql`insert into checkout.exceptions values(${scope},${e.order},${e.reference},${ctx.now},${body}::jsonb)`,
  );
  await db.execute(
    sql`update checkout.orders set disputed=true where scope=${scope} and id=${e.order}`,
  );
  return prior ? "conflict" : "review";
}
