import {
  type InboxAction,
  inboxReply,
  type SupportAction,
  supportReply,
} from "@portal/contracts/support";
import { sql } from "drizzle-orm";
import { type DB, refuse, reply } from "./common.ts";

// The staff path already holds the policy, the personal path its own
// membership. The definer rechecks the session and authorizes the ticket.
export async function conversation(db: DB, input: SupportAction | InboxAction, session: string) {
  const [row] = await db.execute(
    sql`select helpdesk.act(${JSON.stringify(input)}::jsonb,${session}) as result`,
  );
  const answer = row?.result;
  if (!answer) return refuse();
  if (typeof answer === "object" && "error" in answer && answer.error === "conflict")
    return refuse("conflict", 409);
  if (input.action === "support") {
    const view = supportReply.parse(answer);
    return view.scope === input.scope ? reply(view) : refuse();
  }
  const view = inboxReply.parse(answer);
  return view.resource === input.resource ? reply(view) : refuse();
}
