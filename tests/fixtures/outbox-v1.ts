import type { Sql } from "postgres";
import { z } from "zod";

// Keep independent of the expanded schema. The worker has one outstanding event in this fixture.
const v1 = z.strictObject({ event: z.uuid(), purchase: z.uuid(), revision: z.literal(1) });
export async function legacy(db: Sql) {
  return z.tuple([v1]).parse(await db`select event, purchase, revision from pilot.outbox`)[0];
}
