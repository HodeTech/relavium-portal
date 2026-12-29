import { type Finance, type FinanceStatus, financeReply } from "@portal/contracts/staff";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import type postgres from "postgres";
import { z } from "zod";
import type { DB } from "../access/common.ts";
import { current, requireThat, time, units } from "../ledger/model.ts";
import { append, instant, readBook } from "../ledger/store.ts";
import { finish, offer } from "./refunds.ts";
import { type Context, exposure, find, save, type transactions } from "./store.ts";

type Lock = ReturnType<typeof transactions>;
export type StaffInstruction = Finance & { staffSession: string };
export interface Adjustments {
  correct: postgres.Sql;
  worker: postgres.Sql;
  verified(
    scope: string,
    reference: string,
  ): { lot: string; attempt: string; verifiedOvercharge: string } | undefined;
  // Independent issuer evidence identifies the exact signal with no cash effect.
  dismissed?(scope: string, evidence: string): unknown;
}
// No checkout maintenance or writer is entered by a receipt lookup.
export function readDecision(account: postgres.Sql) {
  return async (scope: string, input: FinanceStatus) => {
    const [match] = await account`select exists(
      select from metering.decisions
      where scope=${scope} and actor=${input.actor} and decision=${input.decisionId}
      and intent->>'resource'=${input.resource} and intent#>>'{task,kind}'=${input.kind}
    ) as recorded`;
    return z.boolean().parse(match?.recorded);
  };
}
function intent({ staffSession: _, ...input }: StaffInstruction) {
  return JSON.stringify(input);
}
const recorded = Object.freeze({ recorded: true });
async function replay(db: DB, scope: string, input: StaffInstruction) {
  const [prior] =
    await db.execute(sql`select response,intent=${intent(input)}::jsonb as same from metering.decisions
 where scope=${scope} and actor=${input.actor} and decision=${input.decisionId}`);
  if (!prior) return;
  requireThat(prior.same);
  return input.task.kind === "inspect" ? financeReply.parse(prior.response) : recorded;
}
async function record(
  db: DB,
  scope: string,
  input: StaffInstruction,
  now: number,
  response: unknown = recorded,
) {
  const [row] = await db.execute(sql`select metering.record_decision(${scope},${input.staffSession},
 ${intent(input)}::jsonb,${now},${JSON.stringify(response)}::jsonb) as recorded`);
  requireThat(row?.recorded);
}
async function adjust(
  scope: string,
  input: StaffInstruction,
  source: Adjustments,
  clock?: () => number,
) {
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
    const prior = await replay(db, scope, input);
    if (!prior) {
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
      await record(db, scope, input, now);
    }
    return recorded;
  });
}

async function dismiss(ctx: Context, input: StaffInstruction, source?: Adjustments) {
  const t = input.task;
  requireThat(t.kind === "dismiss" && source?.dismissed);
  const proof = external.safeParse(source.dismissed(ctx.scope, t.evidence));
  requireThat(
    proof.success && proof.data.order === t.order && proof.data.reference === t.reference,
  );
  const signals =
    await ctx.db.execute(sql`select body=${JSON.stringify(proof.data)}::jsonb as same from checkout.exceptions
    where scope=${ctx.scope} and reference=${t.reference} and observed<=${ctx.now}`);
  requireThat(signals.length === 1 && signals[0]?.same);
  await record(ctx.db, ctx.scope, input, ctx.now, { signal: proof.data });
  return recorded;
}
export function staffFinance(locked: Lock, clock?: () => number) {
  return async (scope: string, input: StaffInstruction, source?: Adjustments) => {
    const t = input.task;
    if (t.kind === "goodwill" || t.kind === "correction") {
      requireThat(source);
      return adjust(scope, input, source, clock);
    }
    const pool =
      t.kind !== "refund"
        ? "term"
        : await locked(
            scope,
            "term",
            null,
            async (ctx) => {
              requireThat(!ctx.merchant);
              return !ctx.member.active ||
                (await find(ctx, t.order)).quote.item.kind === "subscription"
                ? ("term" as const)
                : ("purchase" as const);
            },
            "inbox",
          );
    return locked(
      scope,
      pool,
      null,
      async (ctx) => {
        requireThat(!ctx.merchant);
        const prior = await replay(ctx.db, scope, input);
        if (prior) return prior;
        if (t.kind === "dismiss") return dismiss(ctx, input, source);
        const r = await find(ctx, t.order),
          v = offer(ctx, r);
        if (
          t.kind === "inspect" &&
          t.includeClosed &&
          v &&
          ["withdrawn", "denied", "approved", "submitted", "failed", "posted"].includes(v.state)
        ) {
          const response = financeReply.parse({ order: t.order, closed: v.state });
          await record(ctx.db, scope, input, ctx.now, response);
          return response;
        }
        requireThat(
          v?.state === "pending" ||
            v?.state === "consumed" ||
            (v?.state === "filed" && !v.amount && !v.waiting),
        );
        const { inFlight, dispute } = await exposure(ctx);
        const waiting = v.waiting || dispute || !!inFlight;
        const blocked = waiting || v.state === "consumed" || v.state === "filed";
        if (t.kind === "inspect") {
          const book = ctx.history.book;
          const subscription = v.item.kind === "subscription";
          const plan = current(book).plan;
          const response = financeReply.parse({
            order: t.order,
            amount: v.amount,
            expected: ctx.s.revision,
            filed: v.filed,
            blocked,
            waiting,
            plan,
            subscription,
            restoredPlan: subscription ? (book.paused?.term.plan ?? plan) : plan,
          });
          await record(ctx.db, scope, input, ctx.now, response);
          return response;
        }
        const approve = t.reason === "eligible";
        requireThat(
          !waiting &&
            t.amount === v.amount &&
            // Compare the inspected revision before this transaction's own maintenance.
            // Amount, exposure and eligibility above include all current changes.
            t.expected === ctx.lockedRevision &&
            (!approve || !blocked),
        );
        // The journal requires this same-transaction decision for inactive members.
        // A failed close rolls the decision and settings back together.
        await record(ctx.db, scope, input, ctx.now);
        await finish(ctx, r, approve, approve ? "approved" : "denied");
        await save(ctx);
        return recorded;
      },
      t.kind === "refund" ? "refund" : "inbox",
    );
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
    const { value, send } = await locked(
      scope,
      "term",
      null,
      async (ctx) => {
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
      },
      "inbox",
    );
    if (!value) return "posted";
    // Durable claim first. Even a lost acknowledgement permits only a lookup.
    if (send) rail.send({ ...value });
    const raw = rail.lookup({ ...value });
    if (!raw) return "pending";
    const out = result.parse(raw);
    requireThat(
      Object.entries(value).every(([k, v]) => out.instruction[k as keyof ReturnInstruction] === v),
    );
    return locked(
      scope,
      "term",
      null,
      async (ctx) => {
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
      },
      "inbox",
    );
  };
}

const external = z.strictObject({
  order: z.uuid().toLowerCase(),
  reference: z.uuid().toLowerCase(),
  payment: z.uuid().toLowerCase(),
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
  return prior ? "conflict" : "review";
}
