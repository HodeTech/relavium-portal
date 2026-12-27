import assert from "node:assert/strict";
import { planExercise, planNotice } from "../apps/api/src/access/plan-exercise.ts";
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
    terms = {
      ...baseline(plan).terms,
      monthly: 2400,
      annual: 24000,
      week: 40,
      short: 30,
      normal: 7,
      peak: 17,
    };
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
  const effective = first.asOf + 3000;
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
  let review = await inspect();
  assert.equal(review.draft, null);
  assert.equal(review.scheduled?.number, approved.number);
  await run({ ...draft, expected: review.expected }, { resource, error: 409 });
  const [notice] =
    await root`select language from workforce.plan_notice where scope=${scope} and number=${approved.number}`;
  assert(notice && review.scheduled);
  const limitsChange = {
    ...review.scheduled,
    terms: { ...baseline(plan).terms, peak: 23, week: null, short: null },
  };
  assert.match(planNotice(limitsChange, "tr"), /yok.*23/);
  assert.match(planNotice(limitsChange, "en"), /none.*23/);
  const copy = planNotice(review.scheduled, notice.language);
  assert(copy.includes(new Date(effective).toISOString()));
  assert.match(copy, /USD.*24/);
  assert.match(planNotice(review.scheduled, "en"), /requires your confirmation/);
  assert.match(planNotice(review.scheduled, "tr"), /onayınız gerekir/);
  let now = effective - 1;
  const buyer = planExercise(
    () => review,
    () => now,
  );
  buyer.preview("paid", 12);
  buyer.confirm("paid", 0, 20000);
  buyer.observe("paid", 20000);
  assert(!buyer.renewal("paid").confirm);
  for (const order of ["monthly", "prior"]) {
    buyer.preview(order, 1);
    buyer.confirm(order, 0, 2000);
    buyer.observe(order, 2000);
  }
  const from = { order: "monthly", used: 5000000 };
  const pending = buyer.preview("pending", 12, from);
  assert.equal(pending.change?.basis.value, 2000);
  assert.equal(pending.change?.credit, 1000);
  assert.equal(pending.cents, 19000);
  const prior = { ...from, order: "prior" };
  buyer.preview("webhook", 12, prior);
  buyer.confirm("webhook", 0, 19000);
  assert.throws(() => buyer.preview("twice", 12, prior));
  now = effective;
  assert.throws(() => buyer.confirm("pending", 0, 19000));
  assert.throws(() => buyer.observe("webhook", 23000));
  const pinned = buyer.observe("webhook", 19000);
  assert.equal(pinned.revision.number, 0);
  assert.equal(pinned.change?.credit, 1000);
  assert.deepEqual(buyer.observe("webhook", 19000), pinned);
  assert.throws(() => buyer.preview("duplicate", 12, prior));
  assert(buyer.renewal("paid").confirm);
  assert.equal(buyer.renewal("paid").rights.cents, 20000);
  assert.equal(buyer.renewal("paid").cents, 24000);
  assert.equal(buyer.preview("requote", 12, from).cents, 23000);
  buyer.confirm("requote", approved.number, 23000);
  assert.equal(buyer.observe("requote", 23000).change?.basis.value, 2000);
  assert.equal(buyer.preview("new", 1).cents, 2400);
  buyer.confirm("new", approved.number, 2400);
  buyer.observe("new", 2400);
  const revised = { monthly: 10000000, weekly: 4000000, five: 1200000, normal: 7, peak: 17 };
  assert.deepEqual(buyer.renewal("new").limits, revised);
  assert.deepEqual(buyer.renewal("webhook").limits, {
    monthly: 10000000,
    weekly: 3500000,
    five: 875000,
    normal: 5,
    peak: 15,
  });
  // The SQL approval guard uses database time. Wait only for the first
  // activation, then exercise the correction boundary with the lab clock.
  await root`select pg_sleep(greatest(0, ${effective}::bigint / 1000.0 - extract(epoch from clock_timestamp())))`;
  const active = await inspect();
  assert.equal(active.current?.number, approved.number);
  const later = active.asOf + 86400000;
  await run(
    { ...draft, effective: later, terms: baseline(plan).terms, expected: active.expected },
    { resource },
  );
  const correction = await inspect();
  const restored = await run({ ...approve, expected: correction.expected }, { resource });
  assert(restored?.kind === "recorded" && restored.number > approved.number);
  review = await inspect();
  assert.equal(review.scheduled?.number, restored.number);
  assert.deepEqual(review.current?.terms, terms);
  now = later - 1;
  assert.equal(buyer.preview("obsolete", 12).cents, 24000);
  now = later;
  assert.throws(() => buyer.confirm("obsolete", approved.number, 24000));
  assert.equal(buyer.preview("corrected", 12).cents, 20000);
  buyer.confirm("corrected", restored.number, 20000);
  buyer.observe("corrected", 20000);
  assert.deepEqual(buyer.renewal("corrected").limits, buyer.renewal("paid").limits);
  assert.deepEqual(buyer.renewal("new").limits, revised);
  assert.equal(buyer.renewal("new").rights.cents, 2400);
  assert.equal(buyer.renewal("new").cents, 2000);
  assert(buyer.renewal("new").confirm);
  assert.deepEqual(buyer.observe("webhook", 19000), pinned);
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
    assert(before.profile);
    await submit({ kind: "profile", profile: before.profile });
    assert.deepEqual((await read()).subscription?.proposal, pro);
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
    const exercise = (operation: string) =>
      desk.request(
        {
          action: "exercise",
          actor: "staff",
          permission: "suspension",
          revision: policy?.revision,
          reason: "case-review",
          resource,
          operation,
        },
        cookies.staff,
      );
    const old = uuid();
    assert.equal((await exercise(old)).status, 200);
    await run(suspend, { actor: "staff", decision: old, error: 409 });
    const hold = { actor: "staff", decision } as const;
    const [a, b] = await Promise.all([run(suspend, hold), run(suspend, hold)]);
    assert.deepEqual(a, b);
    assert.equal((await exercise(decision)).status, 409);
    await assert.rejects(read());
    const after = await run({ kind: "access" });
    assert(after?.kind === "access" && after.held && !after.active);
    await run({ kind: "restore", member: after.member }, { ...hold, error: 409 });
    await root`update workforce.policy set revision=revision+1`;
    assert.deepEqual(await run(suspend, hold), a);
    const staleId = uuid();
    await run({ kind: "restore", member: after.member }, { decision: staleId, error: 409 });
    assert(policy);
    policy.revision++;
    await run({ kind: "restore", member: after.member }, { decision: staleId, error: 409 });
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
