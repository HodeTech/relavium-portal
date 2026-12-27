import assert from "node:assert/strict";
import type postgres from "postgres";
import { estimate, terms } from "../packages/contracts/src/campaigns.ts";
import { type CampaignAction, campaignReply, staffView } from "../packages/contracts/src/staff.ts";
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
  await send({ ...draft, resource: uuid(), decisionId: uuid() }, 403);
  await send({ ...draft, revision: revision + 1, decisionId: uuid() }, 409);
  const [created, replay] = await Promise.all([send(draft), send(draft)]);
  assert.deepEqual(created, { kind: "recorded", revision: 1, id });
  assert.deepEqual(created, replay);
  await send({ ...draft, reason: "case-review" }, 409);
  const target = { id, expected: 1 };
  const review = action({ kind: "review", ...target });
  assert.deepEqual(await send(review), {
    kind: "review",
    entry: { id, state: "draft", revision: 1, terms: value },
  });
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
  await send(record);
  await send(record);
  await send(action(expense), 409);
  const report = await send(action({ kind: "report", ids: [id] }));
  assert(report?.kind === "report");
  assert.equal(report.report.expenses, 50000);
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
  await change({ ...grant, enabled: false });
  await send(more, 403, member);
  await send(publishRequest);
  const revised = action({ kind: "draft", id, expected: 2, terms: { ...value, budget: 10000 } });
  await send(revised);
  await send(action({ ...publish, expected: 3 }), 409);
  await send(action({ kind: "close", id, expected: 3 }));
  await send(action({ kind: "draft", id, expected: 4, terms: value }), 409);
  const [audit] =
    await root`select * from campaigns.decision where actor='owner' and decision=${publishRequest.decisionId}`;
  assert(audit?.intent.acknowledge);
  assert(!JSON.stringify(audit.intent).includes(value.code));
  console.log(
    "Campaign desk passed grants, loss acknowledgment, revision, replay, external expense and closure",
  );
}
