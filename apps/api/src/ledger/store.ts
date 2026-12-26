import { ref } from "@portal/contracts";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import type postgres from "postgres";
import { z } from "zod";
import type { DB } from "../access/common.ts";
import { apply, checkScope, event, projection, replay } from "./journal.ts";
import { command, requireThat, time } from "./model.ts";

export interface Mirror {
  get(key: string): Promise<string | null>;
  replace(key: string, prior: string, next: string): Promise<boolean>;
  set(key: string, holds: string): Promise<void>;
}
export async function readBook(db: DB, scope: string) {
  const rows = await db.execute<{ sequence: number; body: string; result: string }>(
    sql`select sequence,body,result from metering.journal where scope=${scope} order by sequence`,
  );
  return replay(Array.from(rows), scope);
}
export async function append(
  db: DB,
  scope: string,
  history: ReturnType<typeof replay>,
  { actor, sid }: { actor: string; sid?: string },
  id: string,
  value: unknown,
  now: number,
) {
  const { book, prior } = history;
  const e = event.parse({
    version: "ledger-1",
    rules: "individual-1",
    guards: 2,
    actor,
    id,
    input: value,
    at: now,
  });
  checkScope(e.input, scope);
  const prev = prior.get(e.id);
  if (prev) {
    requireThat(prev.actor === actor && JSON.stringify(prev.input) === JSON.stringify(e.input));
    return false;
  }
  const outcome = apply(book, e);
  const result = JSON.stringify(outcome);
  const body = JSON.stringify(e);
  if (sid !== undefined)
    await db.execute(
      sql`select metering.write_entry(${scope},${sid},${book.seq},${body},${result})`,
    );
  else
    await db.execute(
      sql`insert into metering.journal(scope,sequence,body,result) values(${scope},${book.seq},${body},${result})`,
    );
  return !!outcome && !("duplicateOf" in outcome);
}
// Trusted private producers supply verified funding, route and delivery evidence.
// The browser can only submit a scoped policy change via its authenticated service.
export async function instant(db: DB) {
  const [row] = await db.execute(
    sql`select floor(extract(epoch from clock_timestamp())*1000)::float8 as now`,
  );
  return time.parse(row?.now);
}
export function meter(client: postgres.Sql, cache: Mirror, fixtureClock?: () => number) {
  const clock = (db: DB) => (fixtureClock ? time.parse(fixtureClock()) : instant(db));
  const store = drizzle(client);
  async function locked<T>(
    owner: string,
    device: string | null,
    action: string,
    fn: (db: DB, scope: string, key: string, actor: string) => Promise<T>,
  ) {
    const scope = z.uuid().toLowerCase().parse(owner);
    return await store.transaction(async (db) => {
      await db.execute(sql`set local lock_timeout='2s'`);
      await db.execute(sql`set local statement_timeout='3s'`);
      const [row] = await db.execute(
        sql`select session_user as actor,metering.authorize(${scope},${device},${action}) as permitted`,
      );
      requireThat(row?.permitted, "owner");
      return fn(db, scope, `private:ledger-1:${scope}`, z.string().parse(row.actor));
    });
  }
  return {
    inspectAt: (owner: string, cutoff: number) =>
      locked(owner, null, "inspect", async (db, s) => {
        requireThat(time.parse(cutoff) <= (await clock(db)), "cutoff");
        const rows = await db.execute<{ sequence: number; body: string; result: string }>(
          sql`select sequence,body,result from metering.journal where scope=${s} and (body::jsonb->>'at')::bigint<${cutoff} order by sequence`,
        );
        return replay(Array.from(rows), s).book;
      }),
    inspect: (owner: string) =>
      locked(owner, null, "inspect", async (db, s) => (await readBook(db, s)).book),
    repair: (owner: string, readOnlyRecovery = false) =>
      locked(owner, null, "repair", async (db, s, k, actor) => {
        const history = await readBook(db, s);
        const { book } = history;
        const now = await clock(db);
        // Only a reservation with no committed dispatch is proven unsent.
        for (const { status, request } of book.attempts.values()) {
          if (status !== "reserved" || request.expires > now) continue;
          await append(
            db,
            s,
            history,
            { actor },
            `expired-${crypto.randomUUID()}`,
            {
              type: "cancel",
              operation: request.operation,
              attempt: request.attempt,
            },
            now,
          );
        }
        const holds = projection(book);
        try {
          await cache.set(k, holds);
          requireThat((await cache.get(k)) === holds, "cache");
        } catch (error) {
          // Read-triggered expiry can commit without the mirror. New holds still require it.
          if (!readOnlyRecovery) throw error;
        }
      }),
    async record(owner: string, identity: string, value: unknown) {
      const id = ref.parse(identity),
        c = command.parse(value);
      const submitting = c.type === "reserve" || c.type === "dispatch";
      const device = submitting ? c.device : null;
      return locked(owner, device, c.type, async (db, s, k, actor) => {
        const history = await readBook(db, s);
        const before = projection(history.book);
        const now = await clock(db);
        const old = c.type === "settle" ? history.book.attempts.get(c.attempt) : undefined;
        if (!(await append(db, s, history, { actor: device ?? actor }, id, c, now)))
          return { fresh: false, send: false, settlement: old?.actual };
        const after = projection(history.book);
        if (before !== after) {
          try {
            requireThat(await cache.replace(k, before, after), "cache");
            requireThat((await cache.get(k)) === after, "cache");
          } catch (error) {
            if (submitting) throw error;
            // Durable outcomes can still close exposure. A stale mirror blocks new admissions.
          }
        }
        return { fresh: true, send: c.type === "dispatch", settlement: old?.actual };
      });
    },
  };
}
