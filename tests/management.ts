import assert from "node:assert/strict";
import { planExercise } from "../apps/api/src/access/plan-exercise.ts";
import { checkout } from "../apps/api/src/checkout/service.ts";
import { termCeilings } from "../apps/api/src/ledger/windows.ts";
import { annualSavings, type PlanRelease } from "../packages/contracts/src/checkout.ts";
import {
  baseline,
  type Manage,
  type ManageReply,
  manageReply,
  planNotice,
  planTerms,
  termsAt,
} from "../packages/contracts/src/management.ts";
import { fixture, type Setup, whileBlocked } from "./checkout.ts";
import { sessionCookie } from "./fixtures/identity.ts";
import { directory } from "./fixtures/staff.ts";

const uuid = () => crypto.randomUUID();
const plus = { kind: "subscription", plan: "Plus", months: 12 } as const;
const pro = { ...plus, plan: "Pro" } as const;
type Run = (
  task: Manage["task"],
  options?: { resource?: string; actor?: "staff" | "owner"; decision?: string; error?: number },
) => Promise<ManageReply | undefined>;
async function activationBoundary(setup: Setup, effective: number, samePlan: boolean) {
  const lab = await fixture(
    setup,
    samePlan ? "atpublication" : "otherpublication",
    undefined,
    effective - 1,
  );
  try {
    const q = await lab.preview(samePlan ? plus : pro);
    // Confirm, claim and open the handoff transaction just before activation.
    // Only its last clock check sees the new terms.
    let reads = 0;
    const service = checkout(
      lab.account,
      lab.receipts,
      lab.rail,
      () => lab.rates,
      () => (++reads < 4 ? effective - 1 : effective),
    );
    const result = await service.customer(
      lab.sid,
      lab.action({ kind: "confirm", order: q.id, consent: "pay-usd" }, q.revision),
    );
    assert.equal(lab.rail.sent.has(q.id), !samePlan);
    assert.equal(result.history[0]?.status, samePlan ? "cancelled" : "pending");
  } finally {
    await lab.close();
  }
}
async function checkoutRevisions(setup: Setup, release: PlanRelease, successor: PlanRelease) {
  await activationBoundary(setup, release.effective, true);
  await activationBoundary(setup, release.effective, false);
  const start = release.effective - 1000;
  const lab = await fixture(setup, "editionbuyer", undefined, start);
  const late = await fixture(setup, "editionlate", undefined, start);
  try {
    const initial = await lab.read();
    assert.equal(initial.catalog.Plus.number, 0);
    assert.equal(initial.catalogUntil, release.effective);
    const old = await lab.preview(plus);
    const prior = await late.order(plus);
    assert.equal(old.principal, 20000);
    lab.advance(1000);
    late.advance(1000);
    // A submitted quote retains the former package even if capture is later.
    late.rail.event(prior.id, "paid", late.clock());
    assert.equal(await late.service.poll(late.scope, prior.id), "paid");
    const held = await late.read();
    assert.equal(held.subscription?.active, false);
    assert.equal(held.subscription?.release, undefined);
    assert.equal(held.catalog.Plus.number, release.number);
    const historical = await late.submit({ kind: "document", order: prior.id });
    assert.equal(historical.document?.quote.principal, 20000);
    const available = await lab.read();
    assert.deepEqual(available.catalog.Plus, release);
    assert.deepEqual(annualSavings(release.terms), {
      regular: 28800,
      saved: 4800,
      percent: 100 / 6,
      monthly: 2000,
    });
    assert.equal(annualSavings({ monthly: 2000, annual: 24000 }).saved, 0);
    await assert.rejects(
      lab.submit({ kind: "confirm", order: old.id, consent: "pay-usd" }),
      /stale/,
    );
    await assert.rejects(lab.preview(plus), /stale/);
    const next = await lab.submit({ kind: "preview", item: plus, edition: release.number });
    const q = next.preview;
    assert(q && q.principal === 24000 && q.release?.number === release.number);
    await lab.submit({ kind: "confirm", order: q.id, consent: "pay-usd" });
    lab.rail.event(q.id, "paid", lab.clock());
    assert.equal(await lab.service.poll(lab.scope, q.id), "paid");
    const term = (await lab.usage.inspect(lab.scope)).term;
    assert(term && term.release?.terms.normal === 7);
    assert.deepEqual(termCeilings(term), [12000000, 4800000, 1440000]);
    assert.equal((await lab.read()).subscription?.active, true);
    lab.advance(successor.effective - release.effective);
    const revisited = await lab.read();
    assert.equal(revisited.catalog.Plus.number, successor.number);
    assert.equal(revisited.subscription?.release?.number, release.number);
    assert.equal(revisited.subscription?.active, false);
    assert(revisited.subscription);
    const consent = {
      kind: "schedule",
      item: null,
      end: revisited.subscription.end,
      total: 20000,
      consent: "renew-usd",
    } as const;
    await assert.rejects(lab.submit(consent), /stale/);
    const authorized = await lab.submit({ ...consent, edition: successor.number });
    assert.equal(authorized.subscription?.active, true);
    assert.equal(authorized.subscription?.release?.number, release.number);
  } finally {
    await lab.close();
    await late.close();
  }
}
async function planSuite(
  setup: Setup,
  run: Run,
  scope: string,
  visible: () => Promise<string | undefined>,
) {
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
  const tiny = { ...terms, monthly: 1, annual: 12, week: 1, short: 1 };
  assert(!planTerms.safeParse(tiny).success);
  assert(planTerms.safeParse({ ...tiny, short: 2 }).success);
  await run({ kind: "terms", plan }, { error: 403 });
  await run({ kind: "terms", plan }, { resource, actor: "staff", error: 403 });
  const first = await inspect();
  // The catalog is global. Isolate this timeline from other suites that advance
  // the shared baseline by several years to exercise annual renewals.
  const effective = Date.UTC(new Date(first.asOf).getUTCFullYear() + 15, 0, 1);
  const draft = { kind: "draft", plan, terms, effective, expected: first.expected } as const;
  await run({ ...draft, effective: 1 }, { resource, error: 409 });
  const [owner] = await root`select id, revision from workforce.session cross join workforce.policy
     where "userId"='owner' and "expiresAt">clock_timestamp() limit 1`;
  assert(owner);
  const staff = setup.connect("p_staff");
  try {
    const direct = async (task: Manage["task"], reason: string) => {
      const request = {
        actor: "owner",
        action: "manage",
        resource,
        revision: Number(owner.revision),
        decisionId: uuid(),
        reason,
        task,
      };
      const [response] =
        await staff`select workforce.manage(${staff.json(request)},${String(owner.id)}) as result`;
      return response?.result;
    };
    assert.equal(await direct(draft, "invalid"), null);
    assert.deepEqual(await direct({ ...draft, terms: tiny }, "training"), { error: "conflict" });
    assert.deepEqual(await direct({ ...draft, terms: { ...terms, peak: 1 } }, "training"), {
      error: "conflict",
    });
    assert.equal((await inspect()).draft, null);
  } finally {
    await staff.end();
  }
  const role = uuid();
  assert.equal(await visible(), undefined);
  await root`insert into workforce.role values(${role},'Plan editor','["plan.edit"]')`;
  await root`insert into workforce.assignment values(${role},'staff',${resource})`;
  assert.equal(await visible(), resource);
  const denial = uuid();
  await run(draft, { decision: denial, error: 403 });
  const [refusal] = await root`select outcome from workforce.management where decision=${denial}`;
  assert.equal(refusal?.outcome, "denied");
  await run(draft, { resource, actor: "staff" });
  await run(draft, { resource, error: 409 });
  const before = await inspect();
  const incoming = await fixture(setup, "incoming");
  try {
    const quote = await incoming.preview(plus);
    await whileBlocked(
      root,
      (tx) => tx`lock table checkout.orders in row exclusive mode`,
      () => run({ kind: "approve", plan, expected: before.expected }, { resource, error: 409 }),
      (
        tx,
      ) => tx`insert into checkout.orders(scope,id,sequence,payment,quote,authorized,member_revision)
      values(${incoming.scope},${quote.id},1,${uuid()},${tx.json(quote)},${incoming.clock()},3)`,
    );
  } finally {
    await incoming.close();
  }
  await run({ ...draft, expected: before.expected }, { resource, actor: "staff" });
  const proposal = await inspect();
  assert.equal(proposal.affected, before.affected + 1);
  assert(proposal.affected > 0);
  assert.deepEqual(proposal.draft?.terms, terms);
  assert.equal(termsAt(proposal, effective).number, 0);
  const approve = { kind: "approve", plan, expected: proposal.expected } as const;
  await run(approve, { resource, actor: "staff", error: 403 });
  await root`delete from workforce.assignment where role=${role}`;
  assert.equal(await visible(), undefined);
  await run({ ...draft, expected: proposal.expected }, { resource, actor: "staff", error: 403 });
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
  const odd = {
    ...review,
    scheduled: { ...review.scheduled, terms: { ...baseline(plan).terms, monthly: 2001 } },
  };
  const precise = planExercise(
    () => odd,
    () => effective,
  );
  precise.preview("odd", 1);
  precise.confirm("odd", approved.number, 2001);
  precise.observe("odd", 2001);
  assert.equal(precise.renewal("odd").limits.five, 875437.5);
  const limitsChange = {
    ...review.scheduled,
    terms: { ...baseline(plan).terms, peak: 23, week: null, short: null },
  };
  assert.match(planNotice(limitsChange, "tr"), /yok.*23/);
  assert.match(planNotice(limitsChange, "en"), /none.*23/);
  const copy = planNotice(review.scheduled, notice.language);
  assert.match(copy, /UTC/);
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
  const revised = { monthly: 12000000, weekly: 4800000, five: 1440000, normal: 7, peak: 17 };
  assert.deepEqual(buyer.renewal("new").limits, revised);
  assert.deepEqual(buyer.renewal("webhook").limits, {
    monthly: 10000000,
    weekly: 3500000,
    five: 875000,
    normal: 5,
    peak: 15,
  });
  const halfCent = buyer.preview("tie", 12, { order: "new", used: 2500 });
  assert.equal(halfCent.change?.credit, 2400);
  assert.equal(halfCent.cents, 21600);
  const changedSource = { order: "new", used: 6000000 };
  assert.equal(buyer.preview("failed", 12, changedSource).change?.credit, 1200);
  buyer.confirm("failed", approved.number, 22800);
  assert.throws(() => buyer.renewal("new"));
  buyer.decline("failed");
  assert.throws(() => buyer.observe("failed", 22800));
  buyer.preview("late", 12, changedSource);
  buyer.confirm("late", approved.number, 22800);
  buyer.decline("failed");
  assert.throws(() => buyer.renewal("new"));
  now += 32 * 86400000;
  assert.throws(() => buyer.observe("late", 22800), /Review transfer/);
  assert.throws(() => buyer.renewal("new"));
  buyer.decline("late");
  // Only the disposable database's owner can substitute the plan clock.
  assert(Number.isSafeInteger(effective));
  await root.unsafe(`create or replace function workforce.plan_time() returns bigint language sql
    set search_path=pg_catalog,pg_temp as $$select ${effective}::bigint$$`);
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
  assert(review.current && review.scheduled);
  await checkoutRevisions(setup, review.current, review.scheduled);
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
  async function sync(offset = 0) {
    const [row] =
      await root`select floor(extract(epoch from clock_timestamp())*1000)::float8 as now`;
    lab.advance(Math.max(0, Number(row?.now) - lab.clock() + offset));
  }
  try {
    await sync(-60000);
    await lab.pay(plus);
    await root`insert into workforce.resource(id,scope,label) values(${resource},${scope},'Managed access')`;
    const desk = directory(db);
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
    const [clock] =
      await root`select pg_get_functiondef('workforce.plan_time()'::regprocedure) as definition`;
    assert(clock);
    try {
      await planSuite(
        setup,
        run,
        scope,
        async () =>
          (await (await desk.request({ action: "view" }, cookies.staff)).json()).planResource,
      );
    } finally {
      await root.unsafe(String(clock.definition));
    }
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
    await run({ ...propose, billing: (await sub()).billing }, { error: 409 });
    await sync();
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
    await sync();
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
