import assert from "node:assert/strict";
import type postgres from "postgres";
import { estimate, terms } from "../packages/contracts/src/campaigns.ts";
import { prices } from "../packages/contracts/src/limits.ts";
import { type CampaignAction, campaignReply, staffView } from "../packages/contracts/src/staff.ts";
import { whileBlocked } from "./checkout.ts";
import { sessionCookie } from "./fixtures/identity.ts";
import { directory } from "./fixtures/staff.ts";

const uuid = () => crypto.randomUUID();

export async function campaignDeskSuite(root: postgres.Sql, staff: postgres.Sql) {
  const { verify, request } = directory(staff);
  async function login(person: string) {
    verify(person);
    return sessionCookie(await request({ action: "signin" }), "staff");
  }
  const owner = await login("owner");
  const member = await login("staff");
  const view = async (cookie = owner) =>
    staffView.parse(await (await request({ action: "view" }, cookie)).json());
  const first = await view();
  assert(first.campaignResource);
  const resource = first.campaignResource;
  assert.equal((await view(member)).campaignResource, undefined);
  const reason = "training";
  let revision = first.revision;
  function action(
    task: CampaignAction["task"],
    actor = "owner",
    decisionId: string = uuid(),
  ): CampaignAction {
    return { action: "campaign", actor, resource, reason, revision, decisionId, task };
  }
  async function send(command: CampaignAction, expected = 200, cookie = owner) {
    const response = await request(command, cookie);
    assert.equal(response.status, expected, command.task.kind);
    if (expected === 200) {
      const result = campaignReply.parse(await response.json());
      assert.equal(result.decisionId, command.decisionId);
      return result.result;
    }
  }
  const id = uuid();
  const value = terms.parse({
    code: "MARCH50",
    format: "shared",
    distribution: "portal",
    audience: { kind: "former" },
    benefit: { kind: "discount", plan: "Plus", cents: 1000 },
    starts: Date.UTC(2026, 0, 1),
    ends: Date.UTC(2040, 0, 1),
    count: 12,
    budget: 5000,
    perAccount: 1,
    combine: false,
  });
  assert.deepEqual(estimate(value), {
    price: 2000,
    net: 1000,
    ceiling: 1000,
    fee: 50,
    contribution: -50,
  });
  const draft = action({ kind: "draft", id, expected: 0, terms: value });
  await send(draft, 403, member);
  await send(action({ kind: "draft", id, expected: 2147483647, terms: value }), 400);
  for (const ids of [[], [id, id], Array.from({ length: 21 }, uuid), ["invalid"]])
    await send(action({ kind: "report", ids }), 400);
  // A writer can lose its session while queued behind an existing reservation.
  // Use a separate sign-in and recheck the identical operation under a live session.
  const queued = uuid();
  const waiting = action({
    kind: "draft",
    id: queued,
    expected: 0,
    terms: { ...value, code: "WAITING" },
  });
  async function expireDuring(
    waiting: CampaignAction,
    lock: (tx: postgres.TransactionSql) => Promise<unknown>,
    retryStatus = 200,
  ) {
    const expiring = await login("owner");
    const [session] =
      await root`update workforce.session set "expiresAt"=clock_timestamp()+interval '1.4 seconds' where id=(
    select id from workforce.session where "userId"='owner' order by "createdAt" desc limit 1) returning id`;
    assert(session);
    await whileBlocked(
      root,
      lock,
      () => send(waiting, 401, expiring),
      (
        tx,
      ) => tx`select pg_sleep(greatest(0,extract(epoch from ("expiresAt"-clock_timestamp())))+0.02)
      from workforce.session where id=${session.id}`,
    );
    assert.equal(
      (await root`select from campaigns.decision where decision=${waiting.decisionId}`).length,
      0,
    );
    if (waiting.task.kind === "draft" && waiting.task.expected === 0) {
      assert.equal(
        (await root`select from campaigns.revision where id=${waiting.task.id}`).length,
        0,
      );
    }
    await send(waiting, retryStatus);
  }
  await expireDuring(waiting, (tx) => tx`select campaigns.lock(${queued})`);
  // SHARE permits the initial receipt lookup. Block the final INSERT after
  // writing the revision, then verify rollback and a single clean retry.
  const blockJournal = (tx: postgres.TransactionSql) =>
    tx`lock table campaigns.decision in share mode`;
  await expireDuring(
    action({
      kind: "draft",
      id: uuid(),
      expected: 0,
      terms: { ...value, code: "JOURNAL" },
    }),
    blockJournal,
  );
  await expireDuring({ ...draft, resource: uuid(), decisionId: uuid() }, blockJournal, 403);
  for (const read of [
    action({ kind: "review", id: queued, expected: 1 }),
    action({ kind: "report", ids: [queued] }),
  ]) {
    await expireDuring(
      read,
      (tx) => tx`select pg_advisory_xact_lock(hashtextextended('owner/'||${read.decisionId},9002))`,
    );
  }
  await send({ ...draft, resource: uuid(), decisionId: uuid() }, 403);
  await send({ ...draft, revision: revision + 1, decisionId: uuid() }, 409);
  const [created, replay] = await Promise.all([send(draft), send(draft)]);
  assert.deepEqual(created, { kind: "recorded", revision: 1, id });
  assert.deepEqual(created, replay);
  // Different campaign IDs share the staff writer lock on workforce.policy.
  const accountId = uuid();
  const race = [uuid(), uuid()].map((id) =>
    action({
      kind: "draft",
      id,
      expected: 0,
      terms: { ...value, code: "SAMECODE", audience: { kind: "named", accounts: [accountId] } },
    }),
  );
  const outcomes = await Promise.all(race.map((command) => request(command, owner)));
  assert.deepEqual(
    outcomes.map((r) => r.status).sort((a, b) => a - b),
    [200, 409],
  );
  const decisions =
    await root`select intent,result from campaigns.decision where decision in ${root(race.map((r) => r.decisionId))}`;
  assert.equal(decisions.length, 2);
  for (const row of decisions) {
    assert(!JSON.stringify(row).includes(accountId));
    assert(!JSON.stringify(row).includes("SAMECODE"));
    assert.match(row.intent.digest, /^[a-f0-9]{64}$/);
  }
  await send({ ...draft, reason: "case-review" }, 409);
  const target = { id, expected: 1 };
  const review = action({ kind: "review", ...target });
  assert.deepEqual(await send(review), {
    kind: "review",
    entry: { id, state: "draft", revision: 1, terms: value, monthlyPrices: prices },
  });
  await send(review, 409);
  const publish = {
    kind: "publish",
    ...target,
    review: review.decisionId,
    contribution: -50,
    acknowledge: true,
  } as const;
  await send(action({ ...publish, review: uuid() }), 409);
  await send(action({ ...publish, contribution: 0 }), 409);
  await send(action({ ...publish, acknowledge: false }), 409);
  assert.equal(
    (await root`select from campaigns.revision where id=${id} and state='live'`).length,
    0,
  );
  const publishRequest = action(publish);
  await send(publishRequest);
  await send(action(publish), 409);
  await send(action({ kind: "draft", id: uuid(), expected: 0, terms: value }), 409);
  await send(action({ kind: "draft", id, expected: 2, terms: { ...value, code: "OTHER" } }), 409);
  const expense = {
    kind: "expense",
    id,
    expected: 2,
    cents: 50000,
    category: "partner",
    reference: uuid(),
  } as const;
  const record = action(expense);
  await send(action({ ...expense, id: uuid() }), 409);
  await send(record);
  await send(record);
  await send(action(expense), 409);
  const report = await send(action({ kind: "report", ids: [id] }));
  assert(report?.kind === "report");
  assert.deepEqual(report.ids, [id]);
  assert.equal(report.report.expenses, 50000);
  // A legal group of expenses can exceed the safe signed contribution range.
  await root`insert into campaigns.expense(id,campaign,kind,cents,actor)
    select gen_random_uuid(),${queued},'partner',2147483647,'owner' from generate_series(1,18)`;
  const large = action({ kind: "report", ids: [queued] });
  await send(large, 422);
  const [cap] =
    await root`select result from campaigns.decision where decision=${large.decisionId}`;
  assert.deepEqual(cap?.result, { kind: "cap" });
  assert.equal(report.report.remaining, 5000);
  assert.equal(report.report.remainingCount, 12);
  assert.equal(report.report.afterParts, -500 * 24000000);
  assert.equal(report.report.rateBps, null);
  const exercise = {
    action: "exercise",
    operation: publishRequest.decisionId,
    actor: "owner",
    resource,
    revision,
    reason,
    permission: "campaign.publish",
  };
  assert.equal((await request(exercise, owner)).status, 409);
  assert.equal((await request({ ...exercise, operation: uuid() }, owner)).status, 200);
  const disabled = directory(staff, undefined, false);
  disabled.verify("owner");
  const offline = sessionCookie(await disabled.request({ action: "signin" }), "staff");
  const closed = await disabled.request({ action: "view" }, offline);
  assert.equal(staffView.parse(await closed.json()).campaignResource, undefined);
  assert.equal((await disabled.request(action({ kind: "list" }), offline)).status, 403);
  assert.equal((await disabled.request({ ...exercise, operation: uuid() }, offline)).status, 403);
  const finance = (decisionId: string) =>
    request(
      {
        action: "finance",
        actor: "owner",
        revision,
        resource,
        decisionId,
        why: reason,
        task: { kind: "inspect", order: uuid() },
      },
      owner,
    );
  assert.equal((await finance(publishRequest.decisionId)).status, 409);
  await send(publishRequest);
  const refused = uuid();
  assert.equal((await finance(refused)).status, 403);
  await send(action({ kind: "list" }, "owner", refused), 409);
  const operation = uuid();
  assert.equal((await request({ ...exercise, operation }, owner)).status, 200);
  await send(action({ kind: "list" }, "owner", operation), 409);
  const role = uuid();
  const grant = { action: "assign", staff: "staff", role, resource, actor: "owner", reason };
  async function change(input: object) {
    const result = await request(
      { ...input, revision, actor: "owner", operation: uuid(), reason },
      owner,
    );
    assert.equal(result.status, 200);
    revision = (await view()).revision;
  }
  await change({
    action: "save",
    role: { id: role, label: "Promotion costs", permissions: ["campaign.expense"] },
  });
  await change({ ...grant, enabled: true });
  assert.equal((await view(member)).campaignResource, resource);
  const list = await send(action({ kind: "list" }, "staff"), 200, member);
  assert(list?.kind === "list");
  assert.deepEqual(
    list.items.find((item) => item.id === id),
    { id, state: "live", revision: 2 },
  );
  await send(action({ kind: "review", id, expected: 2 }, "staff"), 403, member);
  await send(action({ kind: "report", ids: [id] }, "staff"), 403, member);
  await send(action({ kind: "close", id, expected: 2 }, "staff"), 403, member);
  const more = action({ ...expense, reference: uuid() }, "staff");
  await send(more, 200, member);
  const setAccess = async (...permissions: string[]) =>
    change({ action: "save", role: { id: role, label: "Promotion costs", permissions } });
  await setAccess("report");
  const summary = await send(action({ kind: "report", ids: [id] }, "staff"), 200, member);
  assert(summary?.kind === "report" && !JSON.stringify(summary).includes(value.code));
  await send(action({ kind: "review", id, expected: 2 }, "staff"), 403, member);
  await send(action({ ...expense, reference: uuid() }, "staff"), 403, member);
  await setAccess("campaign.edit");
  const refusedEdit = action({ kind: "draft", id, expected: 2, terms: value }, "staff");
  await send(refusedEdit, 403, member);
  const [denied] =
    await root`select result from campaigns.decision where actor='staff' and decision=${refusedEdit.decisionId}`;
  assert.deepEqual(denied?.result, { kind: "denied" });
  await send(refusedEdit, 409, member);
  await send(action({ kind: "list" }, "staff", refusedEdit.decisionId), 409, member);
  await send(action({ kind: "close", id, expected: 2 }, "staff"), 403, member);
  await setAccess("campaign.publish");
  await send(action({ kind: "draft", id, expected: 2, terms: value }, "staff"), 403, member);
  await send(action({ kind: "review", id, expected: 2 }, "staff"), 200, member);
  await send(publishRequest);
  await setAccess("campaign.edit", "campaign.publish");
  const revised = action(
    { kind: "draft", id, expected: 2, terms: { ...value, budget: 10000 } },
    "staff",
  );
  await send(revised, 200, member);
  await send(revised, 200, member);
  await setAccess("campaign.edit");
  await send(revised, 403, member);
  await change({ ...grant, enabled: false });
  await send(more, 403, member);
  const delta = await send(action({ kind: "review", id, expected: 3 }));
  assert(delta?.kind === "review");
  assert.equal(delta.entry.state, "draft");
  assert.deepEqual(delta.entry.previous, value);
  await send(action({ ...publish, expected: 3 }), 409);
  await send(action({ kind: "close", id, expected: 3 }));
  await send(action({ kind: "draft", id, expected: 4, terms: value }), 409);
  await assert.rejects(
    staff`insert into campaigns.revision(id,revision,terms,state)
    select id,5,terms,'live' from campaigns.revision where id=${id} and revision=4`,
    { code: "23514" },
  );
  await assert.rejects(
    staff`insert into campaigns.revision(id,revision,terms,state)
    values(${uuid()},2,${JSON.stringify(value)}::jsonb,'draft')`,
    { code: "23514" },
  );
  await assert.rejects(
    staff`insert into campaigns.revision(id,revision,terms,state)
    values(${uuid()},1,${JSON.stringify({ ...value, code: "SHAPE", ends: "invalid" })}::jsonb,'draft')`,
    { code: "23514" },
  );
  const malformed = {
    ...value,
    code: "OTHERDAYS",
    benefit: { ...value.benefit, alternatives: [{ plan: "Pro", cents: 200, days: 4 }] },
  };
  await assert.rejects(
    staff`insert into campaigns.revision(id,revision,terms,state)
    values(${uuid()},1,${JSON.stringify(malformed)}::jsonb,'draft')`,
    { code: "23514" },
  );
  await assert.rejects(
    staff`insert into campaigns.expense(id,campaign,kind,cents,actor)
    values(${uuid()},${uuid()},'partner',500,'owner')`,
    { code: "23503" },
  );
  const [audit] =
    await root`select * from campaigns.decision where actor='owner' and decision=${publishRequest.decisionId}`;
  assert(audit?.intent.acknowledge);
  assert(!JSON.stringify(audit.intent).includes(value.code));
  console.log(
    "Campaign desk passed grants, loss acknowledgment, revision, replay, external expense and closure",
  );
}
