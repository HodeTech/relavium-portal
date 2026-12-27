import assert from "node:assert/strict";
import { SupportMailRetry, supportMail } from "../apps/api/src/access/support-mail.ts";
import type { Setup } from "./checkout.ts";

const uuid = () => crypto.randomUUID();
type Channel = Awaited<ReturnType<typeof channel>>;
type Sink = ReturnType<typeof supportMail>;

async function channel(root: Setup["root"], scope: string, principal: string) {
  const [box] = await root`select proof,alias from helpdesk.mailbox
    where scope=${scope} and principal=${principal}`;
  assert(box);
  return { sender: String(box.proof), route: String(box.alias) };
}
function reply(box: Channel) {
  return {
    ...box,
    messageId: uuid(),
    kind: "customer-message",
    automatic: false,
    attachments: 0,
    body: "Synthetic follow-up",
  };
}

async function rejects(root: Setup["root"], inbox: Sink, box: Channel) {
  const input = { ...reply(box), topic: "account" };
  for (const change of [
    { sender: uuid() },
    { route: uuid() },
    { from: "sample@example.invalid" },
    { ticket: uuid() },
    { payment: uuid() },
    { kind: "delivery-receipt" },
    { automatic: true },
    { attachments: 1 },
    { body: "x".repeat(1201) },
    { body: "a\u0000b" },
    { body: " " },
    { topic: "unrecognized" },
  ]) {
    const messageId = uuid();
    assert.equal(await inbox.receive({ ...input, ...change, messageId }), null);
    assert.equal(await inbox.receive({ ...input, messageId }), null);
    assert.equal(
      (await root`select from helpdesk.quarantine where message=${messageId}`).length,
      1,
    );
    assert.equal((await root`select from helpdesk.event where message_id=${messageId}`).length, 0);
  }
}

// Seed the same public staff mutation as the authenticated inbox tests,
// under the member lock. No staff session is available to the mail login.
export async function queueReply(
  root: Setup["root"],
  scope: string,
  resource: string,
  agent: string,
  ticket: string,
  expected: number,
) {
  const messageId = uuid();
  const item = {
    resource,
    messageId,
    task: { kind: "reply", ticket, body: "Örnek yanıt", refund: false, expected },
  };
  await root.begin(async (tx) => {
    await tx`select from workforce.policy for share`;
    await tx`select from identity.member where scope=${scope} for update`;
    await tx`select helpdesk.append(${scope},${agent},'staff',${tx.json(item)}::jsonb)`;
  });
  const [row] = await root`select token from helpdesk.delivery join helpdesk.event using(seq)
     where message_id=${messageId}`;
  assert(row);
  return String(row.token);
}

async function freeCustomer(setup: Setup, inbox: Sink, other: Channel, agent: string) {
  const { root } = setup;
  const principal = "mailfree";
  const scope = await setup.seed(principal);
  const box = await channel(root, scope, principal);
  const question = { ...reply(box), topic: "technical" };
  const [ticket, duplicate] = await Promise.all([inbox.receive(question), inbox.receive(question)]);
  assert(ticket && duplicate === ticket);
  assert.equal(await inbox.receive({ ...question, body: "Changed" }), null);
  assert.equal(await inbox.receive({ ...question, ...other }), null);
  assert.equal((await root`select from helpdesk.event where ticket=${ticket}`).length, 1);
  const [desk] = await root`insert into workforce.resource(scope,label)
    values(${scope},'Inbox exercise') returning id`;
  assert(desk);
  const [queue] =
    await root`select count(*)::int as routes from jsonb_array_elements(helpdesk.queue(
    (select id from workforce.session where "userId"=${agent} and "expiresAt">now() limit 1))) item
     join workforce.resource r on r.id=(item->>'resource')::uuid where r.scope=${scope} and item->>'open'='1'`;
  assert.equal(queue?.routes, 1);
  await root`update identity.member set language='tr' where scope=${scope}`;
  const enqueue = (expected: number) =>
    queueReply(root, scope, String(desk.id), agent, ticket, expected);
  const answer = await inbox.capture(await enqueue(1));
  assert(answer?.language === "tr" && answer.subject.includes("destek"));
  assert(!answer.text.includes("#refund="));
  assert.equal(await inbox.receive({ ...reply(other), route: answer.replyTo }), null);
  const follow = { ...reply(box), route: answer.replyTo };
  assert.equal(await inbox.receive(follow), ticket);
  const pending = await enqueue(3);
  await root`update identity.member set active=false where scope=${scope}`;
  assert.equal(await inbox.receive(follow), null);
  await root`update identity.member set active=true where scope=${scope}`;
  assert.equal(await inbox.capture(pending), null);
  assert.equal(await inbox.receive(follow), null);
  assert.equal(await inbox.receive({ ...reply(box), topic: "account" }), null);
  const renewed = await channel(root, scope, principal);
  assert.equal(await inbox.receive({ ...reply(renewed), route: answer.replyTo }), null);
  const changed = await enqueue(4);
  await root`update identity.principal set email='mailfree-new@example.invalid' where id=${principal}`;
  assert.equal(await inbox.capture(changed), null);
  assert.equal(await inbox.receive({ ...reply(renewed), topic: "account" }), null);
  const beforeRecovery = await channel(root, scope, principal);
  const awaiting = await enqueue(5);
  await root`update identity.member set recoveries=recoveries+1 where scope=${scope}`;
  assert.equal(await inbox.capture(awaiting), null);
  assert.equal(await inbox.receive({ ...reply(beforeRecovery), topic: "account" }), null);
  // Leave both a captured alias and a distinct pending delivery on the current
  // binding. The cold restore must invalidate both without retiring support.
  const clean = await enqueue(6);
  assert(await inbox.capture(clean));
  const queued = await enqueue(7);
  const [states] = await root`select
    helpdesk.delivery_state((select seq from helpdesk.delivery where token=${clean})) as sent,
    helpdesk.delivery_state((select seq from helpdesk.delivery where token=${queued})) as waiting,
    helpdesk.delivery_state((select seq from helpdesk.delivery where token=${awaiting})) as denied,
    helpdesk.delivery_state(-1) as missing`;
  assert(
    states?.sent === "captured" &&
      states.waiting === "pending" &&
      states.denied === "blocked" &&
      states.missing === "blocked",
  );
}

export async function mailSuite(setup: Setup, scope: string, ticket: string, principal: string) {
  const { root } = setup;
  const client = setup.connect("p_support");
  const inbox = supportMail(client);
  try {
    await assert.rejects(client`select * from helpdesk.mailbox`, { code: "42501" });
    await assert.rejects(client`select * from helpdesk.event`, { code: "42501" });
    await assert.rejects(client`select helpdesk.append(${scope},${principal},'email','{}')`, {
      code: "42501",
    });
    const box = await channel(root, scope, principal);
    await rejects(root, inbox, box);
    const waiting = { ...reply(box), topic: "account" };
    await root.begin(async (tx) => {
      await tx`select from identity.member where scope=${scope} for update`;
      await assert.rejects(inbox.receive(waiting), SupportMailRetry);
    });
    const recovered = await inbox.receive(waiting);
    assert(recovered);
    assert.equal(await inbox.receive(waiting), recovered);
    // Exercise the capture role directly, independently of the API validator.
    for (const content of ["\t\n\u00a0", "a\u202eb", "a\u0001b", "a\u{e0001}b", "🎫".repeat(601)]) {
      const id = uuid();
      const [row] =
        await client`select helpdesk.receive_mail(${id},${box.sender},${box.route},'account',${content}) as ticket`;
      assert.equal(row?.ticket, null);
      assert.equal((await root`select from helpdesk.quarantine where message=${id}`).length, 1);
    }
    assert(await inbox.receive({ ...reply(box), topic: "account", body: "額".repeat(1200) }));
    const [row] = await root`select d.token,d.alias,e.author,e.body,e.refund_order
      from helpdesk.event e join helpdesk.delivery d using(seq) join helpdesk.ticket t on t.id=e.ticket
      where t.id=${ticket} and t.scope=${scope} and e.refund order by e.seq desc limit 1`;
    assert(row);
    const notes =
      await root`select body from helpdesk.event where ticket=${ticket} and kind='note'`;
    assert(notes.length);
    assert.equal(
      (
        await root`select from helpdesk.delivery join helpdesk.event using(seq)
      where ticket=${ticket} and kind='note'`
      ).length,
      0,
    );
    assert.equal(await inbox.receive({ ...reply(box), route: row.alias }), null);
    const results = await Promise.all([
      inbox.capture(String(row.token)),
      inbox.capture(String(row.token)),
    ]);
    const answer = results.find(Boolean);
    assert(answer && results.includes(null));
    assert(answer.text.includes(String(row.body)));
    assert(answer.text.includes(`https://portal.invalid/account#refund=${row.refund_order}`));
    assert(notes.every((n) => !answer.text.includes(String(n.body))));
    assert.equal(await inbox.receive(answer), null);
    assert.equal(await inbox.receive({ ...reply(box), route: answer.replyTo }), ticket);
    const [last] =
      await root`select source,state from helpdesk.event where ticket=${ticket} order by version desc limit 1`;
    assert(last?.source === "email" && last.state === "open");
    await freeCustomer(setup, inbox, box, String(row.author));
  } finally {
    await client.end();
  }
}
