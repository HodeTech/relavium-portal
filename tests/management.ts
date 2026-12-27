import assert from "node:assert/strict";
import { planExercise } from "../apps/api/src/access/plan-exercise.ts";
import {
  baseline,
  type Manage,
  type ManageReply,
  manageReply,
  planTerms,
  termsAt,
} from "../packages/contracts/src/management.ts";
import { fixture, type Setup } from "./checkout.ts";
import { sessionCookie } from "./fixtures/identity.ts";
import { directory } from "./fixtures/staff.ts";

const uuid = () => crypto.randomUUID();
const plus = { kind: "subscription", plan: "Plus", months: 12 } as const;
const pro = { ...plus, plan: "Pro" } as const;
type Run = (
  task: Manage["task"],
  options?: { resource?: string; actor?: "staff" | "owner"; decision?: string; error?: number },
) => Promise<ManageReply | undefined>;
async function planSuite(setup: Setup, run: Run, scope: string) {
  const { root } = setup;
  const [global] = await root`select resource from workforce.catalog_scope`;
  const [created] = global
    ? [global]
    : await root`with maker as (insert into pilot.owners(tenant,account,billing_owner,owner_ref)
  values(gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),'catalog') returning scope),
  entry as (insert into workforce.resource(scope,label) select scope,'Plan exercise' from maker returning id)
  insert into workforce.catalog_scope(resource) select id from entry returning resource`;
  assert(created);
  const resource = String(created.resource);
  const plan = "Plus",
    terms = { ...baseline(plan).terms, monthly: 2400, annual: 24000, week: 40, peak: 17 };
  const effective = Date.now() + 86400000;
  const inspect = async () => {
    const response = await run({ kind: "terms", plan }, { resource });
    assert(response?.kind === "terms");
    return response;
  };
  assert(!planTerms.safeParse({ ...terms, peak: 1 }).success);
  assert(!planTerms.safeParse({ ...terms, week: null }).success);
  await run({ kind: "terms", plan }, { error: 403 });
  await run({ kind: "terms", plan }, { resource, actor: "staff", error: 403 });
  const first = await inspect();
  const draft = { kind: "draft", plan, terms, effective, expected: first.expected } as const;
  await run({ ...draft, effective: 1 }, { resource, error: 409 });
  await run(draft, { resource });
  await run(draft, { resource, error: 409 });
  const proposal = await inspect();
  assert(proposal.affected > 0);
  assert.deepEqual(proposal.draft?.terms, terms);
  assert.equal(termsAt(proposal, effective).number, 0);
  const approve = { kind: "approve", plan, expected: proposal.expected } as const;
  await run(approve, { resource, actor: "staff", error: 403 });
  const decision = uuid();
  const approved = await run(approve, { resource, decision });
  assert(approved?.kind === "recorded");
  assert.deepEqual(await run(approve, { resource, decision }), approved);
  const review = await inspect();
  assert.equal(review.draft, null);
  assert.equal(review.scheduled?.number, approved.number);
  await run({ ...draft, expected: review.expected }, { resource, error: 409 });
  assert.equal(
    (
      await root`select from workforce.plan_notice where scope=${scope} and number=${approved.number}`
    ).length,
    1,
  );
  let now = effective - 1;
  const buyer = planExercise(
    () => review,
    () => now,
  );
  for (const key of ["paid", "webhook", "pending"]) buyer.preview(key, 12);
  buyer.confirm("paid", 0, 20000);
  buyer.confirm("webhook", 0, 20000);
  buyer.observe("paid", 20000);
  assert(!buyer.renewal("paid").confirm);
  now = effective;
  assert.throws(() => buyer.confirm("pending", 0, 20000));
  assert.throws(() => buyer.observe("webhook", 24000));
  assert.equal(buyer.observe("webhook", 20000).revision.terms.peak, 15);
  assert.equal(buyer.observe("webhook", 20000).revision.number, 0);
  assert(buyer.renewal("paid").confirm);
  assert.equal(buyer.renewal("paid").rights.cents, 20000);
  assert.equal(buyer.preview("new", 1).cents, 2400);
  buyer.confirm("new", approved.number, 2400);
  assert.equal(buyer.observe("new", 2400).revision.terms.week, 40);
}
export async function managementSuite(setup: Setup) {
  const { root, connect } = setup,
    lab = await fixture(setup, "managed"),
    db = connect("p_staff");
  const { scope, read, submit } = lab,
    resource = uuid();
  try {
    lab.advance(Math.max(0, Date.now() - lab.clock() - 60000));
    await lab.pay(plus);
    await root`insert into workforce.resource(id,scope,label) values(${resource},${scope},'Managed access')`;
    const desk = directory(db, undefined, false);
    const login = async (actor: string) => {
      desk.verify(actor);
      return sessionCookie(await desk.request({ action: "signin" }), "staff");
    };
    const cookies = { owner: await login("owner"), staff: await login("staff") };
    const [policy] = await root`select revision from workforce.policy`;
    const run: Run = async (
      task,
      { actor = "owner", resource: id = resource, decision = uuid(), error } = {},
    ) => {
      const result = await desk.request(
        {
          action: "manage",
          actor,
          resource: id,
          decisionId: decision,
          revision: policy?.revision,
          reason: "case-review",
          task,
        },
        cookies[actor],
      );
      assert.equal(result.status, error ?? 200, task.kind);
      return error ? undefined : manageReply.parse(await result.json());
    };
    await planSuite(setup, run, scope);
    const sub = async () => {
      const r = await run({ kind: "subscription" });
      assert(r?.kind === "subscription" && r.end);
      return { member: r.member, billing: r.billing, end: r.end };
    };
    const initial = await sub();
    const propose = {
      kind: "propose",
      member: initial.member,
      billing: initial.billing,
      item: pro,
    } as const;
    await run(propose, { actor: "staff", error: 403 });
    await run(propose);
    await run(propose, { error: 409 });
    lab.advance(Math.max(0, Date.now() - lab.clock() + 1));
    const before = await read();
    assert.deepEqual(before.subscription?.proposal, pro);
    assert.equal(before.subscription?.next, null);
    const next = await submit({
      kind: "schedule",
      item: pro,
      end: initial.end,
      total: 50000,
      consent: "renew-usd",
    });
    assert.deepEqual(next.subscription?.next, pro);
    assert(!next.subscription?.proposal);
    const scheduled = await sub();
    await run({ kind: "cancel", member: scheduled.member, billing: scheduled.billing });
    lab.advance(Math.max(0, Date.now() - lab.clock() + 1));
    assert((await read()).subscription?.cancelled);
    const state = await run({ kind: "access" });
    assert(state?.kind === "access" && state.active);
    const suspend = { kind: "suspend", member: state.member } as const;
    await run(suspend, { actor: "staff", error: 403 });
    const decision = uuid(),
      role = uuid();
    await root`insert into workforce.role values(${role},'Hold only','["suspension"]')`;
    await root`insert into workforce.assignment values(${role},'staff',${resource})`;
    const hold = { actor: "staff", decision } as const;
    const [a, b] = await Promise.all([run(suspend, hold), run(suspend, hold)]);
    assert.deepEqual(a, b);
    await assert.rejects(read());
    const after = await run({ kind: "access" });
    assert(after?.kind === "access" && after.held && !after.active);
    await run({ kind: "restore", member: after.member }, { ...hold, error: 409 });
    await root`delete from workforce.assignment where role=${role}`;
    await run(suspend, { ...hold, error: 403 });
    await run({ kind: "restore", member: after.member });
    await assert.rejects(read());
    const restored = await run({ kind: "access" });
    assert(restored?.kind === "access" && restored.active && !restored.held);
    await assert.rejects(root`delete from workforce.management`, { code: "55000" });
    await assert.rejects(db`select prior from workforce.management`, { code: "42501" });
  } finally {
    await lab.close();
    await db.end();
  }
  console.log("Staff suspension, renewal proposals, plan comparison and pinned settlement passed");
}
