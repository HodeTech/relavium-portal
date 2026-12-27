import { type Manage, manageReply } from "@portal/contracts/staff";
import { sql } from "drizzle-orm";
import { type DB, refuse, reply } from "./common.ts";

// Called with the staff session and policy locked. The definer also verifies
// the live permission and resource before returning even a replay receipt.
export async function management(db: DB, input: Manage, session: string, _owner: boolean) {
  const [row] = await db.execute(
    sql`select workforce.manage(${JSON.stringify(input)}::jsonb,${session}) as result`,
  );
  const answer = row?.result;
  if (!answer) return refuse();
  if (typeof answer === "object" && "error" in answer && answer.error === "conflict")
    return refuse("conflict", 409);
  return reply(manageReply.parse(answer));
}
