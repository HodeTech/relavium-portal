import {
  baselineCatalog,
  type PlanCatalog,
  planCatalog,
  planRelease,
} from "@portal/contracts/checkout";
import { sql } from "drizzle-orm";
import { z } from "zod";
import type { DB } from "../access/common.ts";

const snapshot = z.strictObject({
  active: z.array(planRelease),
  next: z.int().positive().nullable(),
});

// Acquire before metering.authorize. Publication also needs member references
// for its notices, so it must finish before we take the first member lock.
export async function lockCatalog(db: DB) {
  await db.execute(sql`select checkout.lock_plan_catalog()`);
}

// Only the matched checkout transaction supplies this instant. A missing
// migration or malformed response must never fall back to earlier prices.
export async function readCatalog(
  db: DB,
  now: number,
): Promise<{ catalog: PlanCatalog; next: number | null }> {
  const [row] = await db.execute(sql`select checkout.plan_catalog(${now}) as snapshot`);
  const { active, next } = snapshot.parse(row?.snapshot);
  const catalog = baselineCatalog();
  for (const release of active) {
    if (release.number <= 0 || release.effective > now || catalog[release.plan].number !== 0)
      throw new Error("Invalid plan release");
    catalog[release.plan] = release;
  }
  if (next !== null && next <= now) throw new Error("Invalid plan activation");
  return { catalog: planCatalog.parse(catalog), next };
}
