import assert from "node:assert/strict";
import { supportMail } from "../apps/api/src/access/support-mail.ts";
import type { Setup } from "./checkout.ts";
import { queueReply } from "./support-mail.ts";

export async function resumeSupport({ root, connect }: Pick<Setup, "root" | "connect">) {
  const [prior] = await root`select b.proof, e.scope, e.ticket, e.resource, e.author, e.version,
    d.token, helpdesk.delivery_state(e.seq) as state, (
      select old.alias from helpdesk.delivery old join helpdesk.event prior using(seq)
      where prior.ticket=e.ticket and old.captured is not null order by prior.version desc limit 1
    ) as previous_alias
    from helpdesk.mailbox b join helpdesk.event e using(scope) join helpdesk.delivery d using(seq)
    where b.principal='mailfree' and d.captured is null and not d.blocked
    order by e.version desc limit 1`;
  assert(prior?.previous_alias && prior.state === "blocked");
  const client = connect("p_support");
  const inbox = supportMail(client);
  const send = (route: string) =>
    inbox.receive({
      messageId: crypto.randomUUID(),
      sender: prior.proof,
      route,
      kind: "customer-message",
      automatic: false,
      attachments: 0,
      body: "Following up after recovery",
    });
  try {
    assert.equal(await inbox.capture(String(prior.token)), null);
    assert.equal(await send(String(prior.previous_alias)), null);
    const current = await queueReply(
      root,
      String(prior.scope),
      String(prior.resource),
      String(prior.author),
      String(prior.ticket),
      Number(prior.version),
    );
    const answer = await inbox.capture(current);
    assert(answer);
    assert.equal(await send(answer.replyTo), prior.ticket);
  } finally {
    await client.end();
  }
}
