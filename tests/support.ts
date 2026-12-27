import assert from "node:assert/strict";
import { supportMail } from "../apps/api/src/access/support-mail.ts";
import {
  type InboxAction,
  inboxReply,
  type SupportAction,
  supportReply,
} from "../packages/contracts/src/support.ts";
import { fixture, type Setup } from "./checkout.ts";
import { lab, sessionCookie } from "./fixtures/identity.ts";
import { dispatch, request, settle } from "./fixtures/ledger.ts";
import { directory } from "./fixtures/staff.ts";
import { mailSuite } from "./support-mail.ts";

const uuid = () => crypto.randomUUID();
const privateNote = "Private review pending";
const name = "helpuser";
const caseText = "Can you explain this payment?";
type Task = SupportAction["task"];
type Work = InboxAction["task"];

async function client(portal: ReturnType<typeof lab>, principal: string) {
  const email = `${principal}@example.invalid`;
  const options = { email, language: "en", recovery: false };
  assert.equal((await portal.request({ ...options, action: "send" })).status, 200);
  const otp = portal.messages.at(-1)?.code;
  assert(otp);
  const cookie = sessionCookie(
    await portal.request({ ...options, action: "verify", otp }),
    "customer",
  );
  const read = async () => {
    const view = await portal.request({ action: "view" }, cookie);
    assert.equal(view.status, 200);
    const { scope, revision } = await view.json();
    return { scope: String(scope), revision: Number(revision) };
  };
  const submit = async (task: Task, messageId = uuid()) =>
    portal.request({ action: "support", ...(await read()), messageId, task }, cookie);
  const post = async (task: Task, messageId = uuid(), status = 200) => {
    const response = await submit(task, messageId);
    assert.equal(response.status, status);
    if (status !== 200) return;
    assert.equal(response.headers.get("cache-control"), "no-store");
    const answer = await response.json();
    assert.doesNotMatch(
      JSON.stringify(answer),
      /Private review pending|assignee|author|public_version|@example/,
    );
    return supportReply.parse(answer);
  };
  return { post, read, cookie, submit };
}
async function operators(desk: ReturnType<typeof directory>, resource: string) {
  const sign = async (actor: string) => {
    desk.verify(actor);
    return sessionCookie(await desk.request({ action: "signin" }), "staff");
  };
  const cookies = { owner: await sign("owner"), staff: await sign("staff") };
  const post = async (
    task: Work,
    status = 200,
    actor: "staff" | "owner" = "owner",
    messageId = uuid(),
  ) => {
    const cookie = cookies[actor];
    const { revision } = await (await desk.request({ action: "view" }, cookie)).json();
    const response = await desk.request(
      { action: "inbox", actor, revision, resource, task, reason: "case-review", messageId },
      cookie,
    );
    assert.equal(response.status, status);
    if (status !== 200) return;
    assert.equal(response.headers.get("cache-control"), "no-store");
    return inboxReply.parse(await response.json());
  };
  return post;
}
type User = Awaited<ReturnType<typeof client>>;
type Staff = Awaited<ReturnType<typeof operators>>;

async function assignments(
  setup: Setup,
  resource: string,
  staff: Staff,
  personal: User,
  ticket: string,
  linked: string,
  foreign: string,
) {
  const { root } = setup;
  const task = { kind: "read", ticket } as const;
  const initial = await staff(task);
  assert(initial?.selected);
  const expected = initial.selected.version;
  const refused = uuid();
  await staff(task, 403, "staff", refused);
  const id = uuid();
  await root`insert into workforce.role values(${id},'Inbox only','["support"]')`;
  await root`insert into workforce.assignment values(${id},'staff',${resource})`;
  await staff(task, 409, "staff", refused);
  assert.deepEqual((await staff(task, 200, "staff"))?.orders, []);
  const payment = await staff({ kind: "read", ticket: linked }, 200, "staff");
  assert(payment?.selected);
  assert.deepEqual(payment.orders, []);
  await staff(
    {
      kind: "reply",
      ticket: linked,
      expected: payment.selected.version,
      body: "Options",
      refund: true,
    },
    409,
    "staff",
  );
  await staff({ kind: "read", ticket: foreign }, 403, "staff");
  await staff(
    { kind: "reply", ticket: foreign, expected: 1, body: "Other account", refund: false },
    403,
    "staff",
  );
  const before = await personal.post(task);
  const assigned = await staff({ kind: "assign", ticket, expected, assignee: "staff" });
  assert.equal(assigned?.selected?.assignee, "staff");
  const view = await staff(task, 200, "staff");
  assert(view?.selected);
  const note = {
    kind: "note",
    ticket,
    expected: view.selected.version,
    body: privateNote,
  } as const;
  const internal = await staff(note, 200, "staff");
  assert.equal(internal?.messages.at(-1)?.note, true);
  const customer = await personal.post(task);
  assert.equal(customer?.messages.length, 1);
  assert.deepEqual(before, customer);
  assert.equal(customer?.selected?.version, 1);
  await root`update workforce.role set permissions='["support","payment.read"]' where id=${id}`;
  const choice = await staff(task, 200, "staff");
  assert(choice?.selected && choice.orders[0]);
  const mid = uuid();
  await staff(
    {
      kind: "reply",
      expected: choice.selected.version,
      body: "Options",
      ticket,
      refund: true,
      order: choice.orders[0].id,
    },
    200,
    "staff",
    mid,
  );
  await root`update workforce.role set permissions='["support"]' where id=${id}`;
  const [queued] =
    await root`select token from helpdesk.delivery join helpdesk.event using(seq) where message_id=${mid}`;
  assert(queued);
  const mail = setup.connect("p_support");
  try {
    assert.equal(await supportMail(mail).capture(String(queued.token)), null);
  } finally {
    await mail.end();
  }
  const withdrawn = uuid();
  const response = {
    kind: "reply",
    ticket,
    expected: choice.selected.version + 1,
    body: "Please review",
    refund: false,
  } as const;
  await staff(response, 200, "staff", withdrawn);
  await root`delete from workforce.assignment where role=${id}`;
  await staff(response, 403, "staff", withdrawn);
  const [pending] =
    await root`select token,seq from helpdesk.delivery join helpdesk.event using(seq) where message_id=${withdrawn}`;
  assert(pending);
  const blocked = setup.connect("p_support");
  try {
    assert.equal(await supportMail(blocked).capture(String(pending.token)), null);
    const [state] = await root`select helpdesk.delivery_state(${pending.seq}) as state`;
    assert.equal(state?.state, "blocked");
  } finally {
    await blocked.end();
  }
  await staff(task, 403, "staff");
  await staff(note, 403, "staff");
}
async function records(
  setup: Setup,
  customer: User,
  other: User,
  l: Awaited<ReturnType<typeof fixture>>,
) {
  const { scope, usage, clock } = l;
  const [row] =
    await setup.root`select device from identity.connection where principal=${name} limit 1`;
  assert(row);
  const r = request(String(row.device), "support-usage", 1, clock());
  await usage.repair(scope);
  await usage.record(scope, "reserve", r);
  await usage.record(scope, "send", dispatch(r));
  await usage.record(scope, "capture", settle(r));
  const message = {
    kind: "open",
    topic: "usage",
    usage: r.operation,
    body: "Usage question",
  } as const;
  const records = await customer.post({ kind: "read", pick: true });
  assert.equal(records?.recent?.usage[0]?.reference, r.operation);
  const free = await customer.post(message);
  assert.equal(free?.selected?.usage, r.operation);
  assert(free?.selected);
  await other.post(message, uuid(), 409);
  await other.post({ kind: "read", ticket: free.selected.id }, uuid(), 403);
  const first = {
    kind: "reply",
    ticket: free.selected.id,
    expected: 1,
    body: "Follow-up",
  } as const;
  const messageId = uuid();
  const [a, b] = await Promise.all([
    customer.post(first, messageId),
    customer.post(first, messageId),
  ]);
  assert.equal(a?.messages.length, 2);
  assert.deepEqual(a, b);
  await customer.post(first, uuid(), 409);
  await customer.post({ ...first, body: "Changed" }, messageId, 409);
  return free.selected.id;
}

async function paid(customer: User, other: User, order: string, staff: Staff, free: string) {
  const make = { kind: "open", topic: "subscription", payment: order, body: caseText } as const;
  await other.post(make, uuid(), 409);
  await customer.post({ ...make, usage: "support-usage" }, uuid(), 400);
  await customer.post({ ...make, body: " " }, uuid(), 400);
  await customer.post({ ...make, body: "a".repeat(1201) }, uuid(), 400);
  const opened = await customer.post(make);
  assert.equal(opened?.selected?.payment, order);
  const ticket = opened?.selected?.id;
  assert(ticket);
  const work = { kind: "reply", body: "Please review the payment", refund: true } as const;
  await staff({ ...work, ticket: free, expected: 2 }, 409);
  const privateView = await staff({ kind: "note", ticket, body: privateNote, expected: 1 });
  assert(privateView?.selected);
  const decision = uuid();
  const reply = { ...work, ticket, expected: privateView.selected.version };
  assert.equal(privateView.orders[0]?.id, order);
  assert.equal(privateView.orders[0]?.plan, "Plus");
  assert.equal(privateView.orders[0]?.state, "paid");
  assert.equal(privateView.orders[0]?.cents, 2000);
  const answered = await staff(reply, 200, "owner", decision);
  assert.equal(answered?.selected?.state, "waiting");
  assert.equal(answered.messages.at(-1)?.mail, "pending");
  assert.equal(answered.delivery, "pending");
  assert.equal(answered.messages.at(-1)?.order, order);
  assert.equal((await staff(reply, 200, "owner", decision))?.messages.length, 3);
  await staff({ ...reply, body: "Changed" }, 409, "owner", decision);
  const visible = await customer.post({ kind: "read", ticket });
  assert.equal(visible?.messages.length, 2);
  assert(visible?.messages[1]?.refund);
  assert.equal(visible.selected?.state, "waiting");
  await customer.post({ kind: "reply", ticket, expected: 1, body: "Late" }, uuid(), 409);
  return ticket;
}

async function staffReceipts(
  root: Setup["root"],
  desk: ReturnType<typeof directory>,
  resource: string,
  ticket: string,
) {
  desk.verify("owner");
  const cookie = sessionCookie(await desk.request({ action: "signin" }), "staff");
  const { revision } = await (await desk.request({ action: "view" }, cookie)).json();
  const base = { actor: "owner", resource, reason: "case-review", revision };
  const change = (messageId: string) =>
    desk.request(
      {
        ...base,
        action: "inbox",
        messageId,
        task: { kind: "note", body: privateNote, ticket, expected: 1 },
      },
      cookie,
    );
  const grant = (operation: string) =>
    desk.request({ ...base, action: "exercise", operation, permission: "support" }, cookie);
  const a = uuid(),
    b = uuid();
  assert.equal((await grant(a)).status, 200);
  assert.equal((await change(a)).status, 409);
  const results = await Promise.all([change(b), grant(b)]);
  assert.deepEqual(results.map((x) => x.status).sort(), [200, 409]);
  const c = uuid();
  assert.equal(
    (await desk.request({ ...base, action: "inbox", messageId: c, task: { kind: "read" } }, cookie))
      .status,
    200,
  );
  assert.equal((await grant(c)).status, 409);
  const read = await desk.request(
    { ...base, action: "inbox", messageId: uuid(), task: { kind: "read", ticket } },
    cookie,
  );
  const { selected } = inboxReply.parse(await read.json());
  assert(selected);
  const sent = {
    ...base,
    action: "inbox",
    messageId: uuid(),
    task: {
      kind: "reply",
      ticket,
      expected: selected.version,
      body: "Ödeme ayrıntıları",
      refund: false,
    },
  };
  // Lose the first response, rotate policy, then check the same intent.
  assert.equal((await desk.request(sent, cookie)).status, 200);
  const role = { id: uuid(), label: "Support rehearsal", permissions: ["support"] };
  assert.equal(
    (
      await desk.request(
        { ...base, resource: undefined, action: "save", operation: uuid(), role },
        cookie,
      )
    ).status,
    200,
  );
  const recovered = await desk.request(sent, cookie);
  assert.equal(recovered.status, 200);
  assert.equal(inboxReply.parse(await recovered.json()).delivery, "pending");
  assert.equal(
    (
      await desk.request(
        { ...sent, messageId: uuid(), task: { ...sent.task, expected: selected.version + 1 } },
        cookie,
      )
    ).status,
    409,
  );
  const receipt = await root`select a.outcome,a.prior_version,a.version from helpdesk.audit a
    join helpdesk.event e using(message_id) join helpdesk.delivery d using(seq) where a.message_id=${sent.messageId}`;
  assert.deepEqual(
    [...receipt],
    [{ outcome: "allowed", prior_version: selected.version, version: selected.version + 1 }],
  );
  assert.equal(
    (await root`select from helpdesk.audit where message_id=${sent.messageId}`).length,
    1,
  );
  return role.id;
}

async function competingReplies(
  setup: Setup,
  desk: ReturnType<typeof directory>,
  resource: string,
  role: string,
  customer: User,
) {
  const { root } = setup;
  const actor = "inboxagent";
  await root`insert into workforce.principal(id,name,email,"emailVerified","createdAt","updatedAt")
    values(${actor},${actor},'inboxagent@staff.invalid',true,now(),now())`;
  await root`insert into workforce.assignment values(${role},${actor},${resource})`;
  desk.verify(actor);
  const cookie = sessionCookie(await desk.request({ action: "signin" }), "staff");
  const { revision } = await (await desk.request({ action: "view" }, cookie)).json();
  const thread = await customer.post({ kind: "open", topic: "technical", body: "Check replies" });
  assert(thread?.selected);
  const ticket = thread.selected.id;
  const reply = { kind: "reply", body: "Question", expected: 1, ticket } as const;
  const answer = (expected: number) => ({
    action: "inbox",
    reason: "case-review",
    messageId: uuid(),
    actor,
    revision,
    resource,
    task: { ...reply, body: "Answer", refund: false, expected },
  });
  const pair = await Promise.all([customer.submit(reply), desk.request(answer(1), cookie)]);
  assert.deepEqual(pair.map((r) => r.status).sort(), [200, 409]);
  const last = answer(2);
  assert.equal((await desk.request(last, cookie)).status, 200);
  await root`update workforce.principal set active=false where id=${actor}`;
  assert.equal((await desk.request(last, cookie)).status, 401);
  const [pending] =
    await root`select token from helpdesk.delivery join helpdesk.event using(seq) where message_id=${last.messageId}`;
  assert(pending);
  const capture = setup.connect("p_support");
  try {
    assert.equal(await supportMail(capture).capture(String(pending.token)), null);
    assert.equal((await root`select from helpdesk.event where ticket=${ticket}`).length, 3);
  } finally {
    await capture.end();
  }
}

async function listChanges(user: User, staff: Staff, order: string) {
  const created = await user.post({ kind: "open", topic: "account", body: "Order review" });
  const ticket = created?.selected?.id;
  assert(ticket);
  const task = {
    kind: "reply",
    expected: 1,
    ticket,
    body: "Review in your account",
    refund: true,
  } as const;
  await staff({ ...task, order: uuid() }, 409);
  await staff({ ...task, order });
  const found = await user.post({ kind: "read", ticket });
  assert.equal(found?.messages.at(-1)?.order, order);
  for (let n = 0; n < 10; n++)
    await user.post({ kind: "open", topic: "technical", body: "Paging" });
  const first = await user.post({ kind: "read" });
  assert(first?.more);
  const next = { kind: "read", offset: 10, snapshot: first.snapshot } as const;
  assert.equal((await user.post(next))?.tickets[0]?.id, ticket);
  await user.post({ kind: "reply", ticket, expected: 2, body: "New reply" });
  await user.post(next, uuid(), 409);
}
async function pagination(user: User, staff: Staff, ticket: string) {
  for (let expected = 1; expected <= 20; expected++)
    await user.post({ kind: "reply", ticket, expected, body: "Page" });
  const task = { kind: "read", ticket } as const;
  const latest = await user.post(task);
  assert(latest?.before && !latest.historical);
  await user.post({ kind: "reply", ticket, expected: 21, body: "Concurrent" });
  const old = { ...task, before: latest.before };
  assert((await user.post(old))?.historical);
  assert((await staff(old))?.historical);
  assert.equal((await staff(task))?.messages.at(-1)?.body, "Concurrent");
}
async function expired(
  { root }: Setup,
  l: Awaited<ReturnType<typeof fixture>>,
  desk: string,
  ticket: string,
  order: string,
) {
  const v = (await l.submit({ kind: "return", order })).request;
  assert(v);
  const options = () =>
    root`select * from helpdesk.options(${l.scope},${desk},'owner',${ticket},${v.deadline})`;
  assert.equal((await options()).length, 0);
  await l.submit({
    kind: "file",
    order,
    amount: v.amount,
    sequence: v.sequence,
    consent: "request-return",
  });
  assert.equal((await options()).length, 1);
}
export async function supportSuite(setup: Setup) {
  const { root, connect } = setup;
  const account = connect("p_identity"),
    admin = connect("p_staff");
  const l = await fixture(setup, name, undefined, Date.now());
  const resource = uuid();
  try {
    const { scope } = l;
    await root`insert into workforce.resource(id,scope,label) values(${resource},${scope},'Support example')`;
    const portal = lab(account);
    const customer = await client(portal, name);
    assert.equal((await customer.read()).scope, scope);
    const other = await client(portal, "neighbor");
    const desk = directory(admin, undefined, false);
    const staff = await operators(desk, resource);
    const free = await records(setup, customer, other, l);
    const payment = await l.pay({ kind: "subscription", plan: "Plus", months: 1 });
    const ticket = await paid(customer, other, payment.id, staff, free);
    assert.equal((await l.read()).pendingCase, undefined);
    await listChanges(customer, staff, payment.id);
    await mailSuite(setup, scope, ticket, name);
    const independent = await customer.post({
      kind: "open",
      body: "Where is my plan?",
      topic: "account",
    });
    assert(independent?.selected);
    const foreign = await other.post({ kind: "open", topic: "usage", body: "Another account" });
    assert(foreign?.selected);
    await assignments(
      setup,
      resource,
      staff,
      customer,
      independent.selected.id,
      ticket,
      foreign.selected.id,
    );
    const race = await customer.post({ kind: "open", body: "Distinct actions", topic: "billing" });
    assert(race?.selected);
    const role = await staffReceipts(root, desk, resource, race.selected.id);
    await competingReplies(setup, desk, resource, role, customer);
    const pages = await customer.post({ kind: "open", topic: "feedback", body: "First page" });
    assert(pages?.selected);
    await pagination(customer, staff, pages.selected.id);
    await expired(setup, l, resource, ticket, payment.id);
    assert.equal(
      (
        await root`select from helpdesk.audit where scope=${scope} and to_jsonb(audit)::text like ${`%${privateNote}%`}`
      ).length,
      0,
    );
    for (const db of [account, admin])
      await assert.rejects(db`select * from helpdesk.event`, { code: "42501" });
    await assert.rejects(root`delete from helpdesk.event`, { code: "55000" });
    console.log("Private support ownership, retries, staff notes and assignment checks passed");
  } finally {
    await Promise.all([account.end(), admin.end(), l.close()]);
  }
}
