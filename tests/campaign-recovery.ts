import assert from "node:assert/strict";
import type postgres from "postgres";
import { campaignHolders } from "../apps/api/src/checkout/service.ts";
import { debit } from "../apps/api/src/ledger/activity.ts";
import { day } from "../apps/api/src/ledger/model.ts";
import { meter } from "../apps/api/src/ledger/store.ts";
import { scheduleSubscriptions, serviceDue } from "../apps/worker/src/subscriptions.ts";
import { type Terms, terms } from "../packages/contracts/src/campaigns.ts";
import { prices } from "../packages/contracts/src/checkout.ts";
import { baseline } from "../packages/contracts/src/management.ts";
import { type CampaignAction, campaignReply, staffView } from "../packages/contracts/src/staff.ts";
import { fixture, type Setup, whileBlocked } from "./checkout.ts";
import { campaign, credit, discount } from "./fixtures/campaigns.ts";
import { sessionCookie } from "./fixtures/identity.ts";
import { dispatch, enable, grant, purchase, request, settle } from "./fixtures/ledger.ts";
import { directory } from "./fixtures/staff.ts";

type Lab = Awaited<ReturnType<typeof fixture>>;
const uuid = () => crypto.randomUUID();
const plus = { kind: "subscription", months: 1, plan: "Plus" } as const;
async function review(l: Lab, code: string) {
  const { preview } = await l.submit({ kind: "preview", item: plus, codes: [code] });
  assert(preview);
  return preview;
}
function confirm(l: Lab, order: string) {
  return l.submit({ kind: "confirm", order, consent: "pay-usd" });
}
async function redeem(l: Lab, code: string) {
  const { grantPreview: expected } = await l.submit({ kind: "checkGrant", code });
  assert(expected);
  return l.submit({ kind: "redeem", code, expected });
}
async function missingClaim(root: postgres.Sql, l: Lab, code = "SWEEP") {
  const order = await review(l, code);
  await root`create function campaigns.stop_claim() returns trigger language plpgsql as $$begin raise exception 'stop claim'; end$$`;
  await root`create trigger stop_claim before update of claimed on checkout.orders for each row execute function campaigns.stop_claim()`;
  try {
    await assert.rejects(confirm(l, order.id), /update checkout.orders set claimed/);
  } finally {
    await root`drop function campaigns.stop_claim() cascade`;
  }
  assert.equal(l.rail.sent.size, 0);
  return order;
}

async function sweep(setup: Setup) {
  const { root } = setup;
  const a = await fixture(setup, "losthold"),
    b = await fixture(setup, "nextbuyer"),
    c = await fixture(setup, "inactivepaid"),
    d = await fixture(setup, "contestedhold");
  const id = await campaign(root, "SWEEP", { benefit: discount, count: 1, budget: 400 });
  const run = async (l: Lab) => {
    const controller = new AbortController();
    const host = scheduleSubscriptions(new Map(), controller.signal, {
      scopes: () => campaignHolders(root),
      resolve: (scope) => (scope === l.scope ? l.service : undefined),
    });
    try {
      await host.drained();
      assert.equal(host.failures(), 0);
    } finally {
      controller.abort();
    }
  };
  try {
    const consent = await b.submit({ kind: "optIn", enabled: true });
    assert.equal(
      (await b.account`select from campaigns.consent where scope=${b.scope} and enabled`).length,
      1,
    );
    assert.equal((await a.account`select from campaigns.consent where scope=${b.scope}`).length, 0);
    await assert.rejects(
      a.account`insert into campaigns.consent values(${b.scope},${consent.revision - 1},false,${a.clock()})`,
      { code: "42501" },
    );
    const q = await review(a, "SWEEP");
    await assert.rejects(
      whileBlocked(
        root,
        (tx) => tx`select campaigns.lock(${id})`,
        () => confirm(a, q.id),
        async () => {
          a.rates.taxBps = 2000;
        },
      ),
      /stale/,
    );
    assert.equal((await root`select from campaigns.redemption where campaign=${id}`).length, 0);
    assert.equal(a.rail.sent.size, 0);
    a.rates.taxBps = 0;
    const original = await missingClaim(root, a);
    await assert.rejects(review(b, "SWEEP"), /ineligible/);
    await run(a);
    assert.deepEqual(await campaignHolders(root), [a.scope]);
    a.advance(original.expires - a.clock());
    await run(a);
    assert.deepEqual(await campaignHolders(root), []);
    const second = await missingClaim(root, a);
    await root`update identity.member set active=false where scope=${a.scope}`;
    a.advance(second.expires - a.clock());
    const result = await serviceDue(a.scope, a.service);
    assert.deepEqual(result.failures, []);
    assert.deepEqual(await campaignHolders(root), []);
    await assert.rejects(a.read());
    const claimed = await review(b, "SWEEP");
    await confirm(b, claimed.id);
    b.rail.event(claimed.id, "unknown", b.clock());
    await root`update identity.member set active=false where scope=${b.scope}`;
    b.advance(day);
    await run(b);
    assert.deepEqual(await campaignHolders(root), [b.scope]);
    assert.equal(
      (await root`select state from checkout.orders where id=${claimed.id}`)[0]?.state,
      "review",
    );
    b.rail.event(claimed.id, "declined", b.clock(), 2);
    await run(b);
    assert.deepEqual(await campaignHolders(root), []);
    assert.equal(
      (await root`select from campaigns.redemption where campaign=${id} and state='released'`)
        .length,
      3,
    );
    assert.equal(b.rail.sent.size, 1);
    const paid = await review(c, "SWEEP");
    await confirm(c, paid.id);
    c.rail.event(paid.id, "paid", c.clock());
    await root`update identity.member set active=false where scope=${c.scope}`;
    await run(c);
    assert.deepEqual(await campaignHolders(root), [c.scope]);
    assert.equal(
      (await root`select deferred from checkout.orders where id=${paid.id}`)[0]?.deferred,
      true,
    );
    await root`update identity.member set active=true where scope=${c.scope}`;
    await run(c);
    assert.deepEqual(await campaignHolders(root), []);
    assert.equal((await c.usage.inspect(c.scope)).term?.plan, "Plus");
    assert.equal(c.rail.sent.size, 1);
    await campaign(root, "SIGNAL", { benefit: discount, count: 1, budget: 400 });
    const contested = await missingClaim(root, d, "SIGNAL");
    const [pending] =
      await root`select payment from checkout.orders where scope=${d.scope} and id=${contested.id}`;
    assert(pending);
    const signal = {
      order: contested.id,
      payment: pending.payment,
      kind: "provider",
      amount: 100,
      currency: "USD",
      reference: uuid(),
    };
    assert.equal(await d.service.external(d.scope, signal), "review");
    d.advance(contested.expires - d.clock());
    await run(d);
    assert.deepEqual(await campaignHolders(root), [d.scope]);
    assert.equal(d.rail.sent.size, 0);
  } finally {
    await Promise.all([a.close(), b.close(), c.close(), d.close()]);
  }
}

async function fences(setup: Setup) {
  const { root } = setup;
  const l = await fixture(setup, "creditbound");
  try {
    const id = await campaign(root, "ONCE3");
    const original = await l.submit({ kind: "checkGrant", code: "ONCE3" });
    const expected = original.grantPreview;
    assert(expected);
    const action = l.action({ kind: "redeem", code: "ONCE3", expected }, original.revision);
    const routed = await fixture(setup, "nocampaign", "saved");
    try {
      const code = "ONCE3";
      await assert.rejects(review(routed, code), /ineligible/);
      await assert.rejects(routed.submit({ kind: "checkGrant", code }), /ineligible/);
      await assert.rejects(routed.submit({ kind: "redeem", code, expected }), /ineligible/);
      await assert.rejects(
        routed.submit({ kind: "creditStatus", operation: uuid() }),
        /ineligible/,
      );
      await assert.rejects(routed.submit({ kind: "optIn", enabled: true }), /ineligible/);
      assert.equal(await routed.service.captureCampaign(routed.scope, id), false);
      assert.equal(routed.merchant.creates, 0);
      await assert.rejects(
        l.account`select campaigns.capture_offer(${routed.scope},${id},${l.clock()},'Free')`,
        { code: "42501" },
      );
      await assert.rejects(
        l.account`select campaigns.reserve(${routed.scope},${uuid()},${l.clock()},'Free',${JSON.stringify([expected])}::text::jsonb,true,0)`,
        { code: "42501" },
      );
    } finally {
      await routed.close();
    }
    await root`create function campaigns.direct_fault() returns trigger language plpgsql as $$begin raise exception 'grant interrupted'; end$$`;
    await root`create trigger direct_fault before insert on metering.journal for each row
     when (new.body::jsonb#>>'{input,source}'='promotion') execute function campaigns.direct_fault()`;
    try {
      await assert.rejects(l.service.customer(l.sid, action), /metering.journal/);
    } finally {
      await root`drop function campaigns.direct_fault() cascade`;
    }
    assert.equal((await root`select from campaigns.redemption where campaign=${id}`).length, 0);
    assert.equal((await l.read()).revision, original.revision);
    assert.equal((await l.usage.inspect(l.scope)).lots.size, 0);
    for (let i = 0; i < 2; i++)
      assert.equal((await l.service.customer(l.sid, action)).receipt, original.revision + 1);
    assert.equal((await l.usage.inspect(l.scope)).lots.size, 1);
    const check = (operation: string) => l.submit({ kind: "creditStatus", operation });
    const absent = uuid();
    await check(absent);
    const unknown = uuid();
    await root`update identity.member set sharing='verify' where scope=${l.scope}`;
    assert.equal((await check(action.operation)).creditStatus?.state, "added");
    assert.equal((await check(absent)).creditStatus?.state, "refused");
    await assert.rejects(check(unknown), /owner/);
    await root`update identity.member set sharing='clear' where scope=${l.scope}`;
    for (let i = 1; i < 30; i++) await check(uuid());
    await assert.rejects(check(unknown), /ineligible/);
    assert.equal((await check(absent)).creditStatus?.state, "refused");
    assert.equal((await check(action.operation)).creditStatus?.state, "added");
    assert.equal((await root`select from checkout.refusals where scope=${l.scope}`).length, 30);
    l.advance(60000);
    assert.equal((await check(unknown)).creditStatus?.state, "refused");
    const code = "BOUND5";
    const actual = await campaign(root, code);
    const { grantPreview } = await l.submit({ kind: "checkGrant", code });
    assert(grantPreview);
    await root.begin(async (tx) => {
      await tx`select campaigns.lock(${id})`;
      await assert.rejects(l.submit({ kind: "redeem", code, expected }), /ineligible/);
    });
    const outdated = { ...grantPreview, revision: grantPreview.revision + 1 };
    for (let i = 1; i < 30; i++)
      await assert.rejects(l.submit({ kind: "redeem", code, expected: outdated }), /stale/);
    await assert.rejects(l.submit({ kind: "redeem", code, expected: grantPreview }), /ineligible/);
    assert.equal((await root`select from campaigns.redemption where campaign=${actual}`).length, 0);
    assert.equal(
      (
        await root`select from checkout.refusals where scope=${l.scope} and intent->>'kind'='redeem'`
      ).length,
      30,
    );
    assert.equal((await check(action.operation)).creditStatus?.state, "added");
    l.advance(60000);
    await redeem(l, code);
  } finally {
    await l.close();
  }
}

async function repricing(
  setup: Setup,
  resource: string,
  send: (task: CampaignAction["task"], status?: number) => Promise<string>,
) {
  const { root } = setup;
  const effective = Date.UTC(2070, 0, 1);
  const prior = effective - 1000;
  const ends = effective + day;
  const [clock] =
    await root`select pg_get_functiondef('workforce.plan_time()'::regprocedure) as definition`;
  assert(clock);
  const l = await fixture(setup, "repriced", undefined, prior);
  const held = await fixture(setup, "priceheld", undefined, prior);
  const offer = terms.parse({
    code: "REVIEWPRICE",
    format: "shared",
    distribution: "portal",
    audience: { kind: "all" },
    starts: prior,
    ends,
    count: 10,
    budget: 10000,
    perAccount: 1,
    combine: false,
    benefit: {
      kind: "discount",
      plan: "One",
      cents: 400,
      alternatives: [{ plan: "Pro", cents: 500 }],
    },
  });
  const id = uuid(),
    target = { id, expected: 1 };
  const old = await campaign(root, "PRICEOLD", { benefit: offer.benefit, starts: prior, ends });
  const grant = await campaign(root, "PRICEGRANT", { starts: prior, ends });
  const item = { ...plus, plan: "One" } as const;
  async function activate(plan: "One" | "Pro", monthly: number) {
    const release = {
      plan,
      effective,
      terms: { ...baseline(plan).terms, monthly, annual: monthly * 10 },
    };
    const [row] =
      await root`insert into workforce.management(actor,decision,resource,intent,outcome,release)
      values('owner',gen_random_uuid(),${resource},'{"task":{"kind":"approve"}}','allowed',${root.json(release)}) returning number`;
    assert(row);
    return Number(row.number);
  }
  try {
    const q = (await held.submit({ kind: "preview", item, codes: ["PRICEOLD"] })).preview;
    assert(q && q.principal === 600);
    await confirm(held, q.id);
    await send({ kind: "draft", id, expected: 0, terms: offer });
    const review = () => send({ kind: "review", ...target });
    const publish = {
      kind: "publish",
      ...target,
      review: await review(),
      contribution: 50,
      acknowledge: false,
    } as const;
    const edition = await activate("One", 899);
    // Advance the trusted staff clock only in the isolated database.
    await root.unsafe(`create or replace function workforce.plan_time() returns bigint language sql volatile
      set search_path=pg_catalog,pg_temp as $$select ${effective}::bigint$$`);
    l.advance(1000);
    held.advance(1000);
    held.rail.event(q.id, "paid", held.clock());
    assert.equal(await held.service.poll(held.scope, q.id), "paid");
    const offers = (await l.read()).campaigns?.offers;
    assert.deepEqual(
      offers?.filter((x) => x.id === old).map((x) => x.plan),
      ["Pro"],
    );
    assert(offers?.some((x) => x.id === grant));
    const preview = (code: string) => l.submit({ kind: "preview", item, edition, codes: [code] });
    await assert.rejects(preview("PRICEOLD"), /ineligible/);
    await send(publish, 409);
    const loss = { ...publish, review: await review(), contribution: -0.5 };
    await send(loss, 409);
    await activate("Pro", 4999);
    // A non-worst alternative changed. Matching the same loss is insufficient.
    await send({ ...loss, acknowledge: true }, 409);
    await send({ ...loss, review: await review(), acknowledge: true });
    const fresh = (await preview(offer.code)).preview;
    assert(fresh && fresh.principal === 499);
    await confirm(l, fresh.id);

    // A raised monthly price can support discounts above the old list price.
    const raised = await fixture(setup, "raisedprice", undefined, effective);
    try {
      const campaignId = uuid();
      const draft = (cents: number) => ({
        id: campaignId,
        kind: "draft" as const,
        expected: 0,
        terms: terms.parse({
          ...offer,
          code: "RAISEDONE",
          benefit: { kind: "discount", plan: "One", cents },
        }),
      });
      await send(draft(1200), 409);
      const raisedEdition = await activate("One", 2000);
      await send(draft(2000), 409);
      await send(draft(1200));
      const request = { id: campaignId, expected: 1 };
      const acceptance = {
        kind: "publish" as const,
        ...request,
        review: await send({ kind: "review", ...request }),
        contribution: -250,
      };
      await send({ ...acceptance, acknowledge: false }, 409);
      await send({ ...acceptance, acknowledge: true });
      const { preview: order } = await raised.submit({
        kind: "preview",
        item,
        edition: raisedEdition,
        codes: ["RAISEDONE"],
      });
      assert(order && order.principal === 800 && order.benefits?.[0]?.cents === 1200);
      await confirm(raised, order.id);
      await activate("One", 1000);
      raised.rail.event(order.id, "paid", raised.clock());
      assert.equal(await raised.service.poll(raised.scope, order.id), "paid");
      const history = await raised.submit({ kind: "document", order: order.id });
      assert.equal(history.document?.quote.principal, 800);
      await send({ kind: "review", id: campaignId, expected: 2 });
      await send({ kind: "close", id: campaignId, expected: 2 });
    } finally {
      await raised.close();
    }
  } finally {
    await root.unsafe(String(clock.definition));
    await Promise.all([l.close(), held.close()]);
  }
}

async function desk(setup: Setup) {
  const { root } = setup;
  const client = setup.connect("p_staff"),
    l = await fixture(setup, "oldpromise");
  const office = directory(client);
  try {
    office.verify("owner");
    const cookie = sessionCookie(await office.request({ action: "signin" }), "staff");
    const { revision, campaignResource } = staffView.parse(
      await (await office.request({ action: "view" }, cookie)).json(),
    );
    assert(campaignResource);
    const id = uuid();
    const input = terms.parse({
      code: "KEEP3",
      format: "shared",
      distribution: "portal",
      audience: { kind: "all" },
      starts: l.clock(),
      ends: Date.UTC(2035, 0, 1),
      count: 4,
      budget: 2000,
      perAccount: 3,
      combine: false,
      benefit: credit,
    });
    async function send(task: CampaignAction["task"], status = 200) {
      const cmd: CampaignAction = {
        action: "campaign",
        actor: "owner",
        resource: String(campaignResource),
        revision,
        reason: "training",
        decisionId: uuid(),
        task,
      };
      const response = await office.request(cmd, cookie);
      assert.equal(response.status, status, task.kind);
      if (status === 200) campaignReply.parse(await response.json());
      return cmd.decisionId;
    }
    await repricing(setup, campaignResource, send);
    await assert.rejects(
      client`insert into campaigns.revision(id,revision,state,terms) values(${id},1,'live',${JSON.stringify(input)}::text::jsonb)`,
      { code: "23514" },
    );
    await send({ kind: "draft", id, terms: input, expected: 0 });
    const reviewed = await send({ kind: "review", id, expected: 1 });
    await send({
      kind: "publish",
      id,
      expected: 1,
      review: reviewed,
      acknowledge: false,
      contribution: null,
    });
    for (let i = 0; i < 2; i++) await redeem(l, input.code);
    const [{ terms: prior }] =
      (await root`select terms from campaigns.revision where id=${id} and revision=2`) as [
        { terms: Terms },
      ];
    for (const delta of [
      { budget: 999 },
      { count: 1 },
      { perAccount: 1 },
      { format: "personal" },
      { benefit: discount },
      { code: "OTHER3" },
    ]) {
      const next = terms.parse({ ...prior, ...delta });
      await send({ kind: "draft", id, terms: next, expected: 2 }, 409);
      await assert.rejects(
        client`insert into campaigns.revision(id,revision,state,terms) values(${id},3,'draft',${JSON.stringify(next)}::text::jsonb)`,
        { code: "23514" },
      );
    }
    const live = async () => (await l.read()).campaigns?.offers.some((x) => x.id === id);
    assert(await live());
    const before = await l.usage.inspect(l.scope);
    const next = {
      ...input,
      benefit: { ...credit, cents: 400, days: 7 },
      budget: 1000,
      count: 2,
      perAccount: 2,
    };
    await send({ kind: "draft", id, terms: next, expected: 2 });
    assert.equal(await live(), false);
    const after = await l.usage.inspect(l.scope);
    assert.deepEqual(before.term, after.term);
    assert.deepEqual(before.lots, after.lots);
    assert.equal(after.lots.size, 2);
    assert.equal((await l.preview({ ...plus, months: 12 })).principal, 20000);
    for (const [plan, price] of Object.entries(prices)) {
      for (const cents of [price - 1, price, 999999, 1000000]) {
        const term = { ...input, benefit: { kind: "discount", plan, cents } };
        const [row] =
          await client`select campaigns.valid_offer(${JSON.stringify(term)}::text::jsonb) as valid`;
        assert.equal(row?.valid, terms.safeParse(term).success);
      }
    }
  } finally {
    await Promise.all([client.end(), l.close()]);
  }
}

async function funded(setup: Setup) {
  for (const source of ["promotion", "goodwill", "purchased"] as const) {
    const name = `usage${source}`;
    const l = await fixture(setup, name);
    const worker = setup.connect(`${name}_worker`);
    try {
      const funds = meter(l.receipts, setup.cache, l.clock);
      const awards = meter(worker, setup.cache, l.clock);
      const [device] =
        await setup.root`select device from identity.connection where principal=${name} limit 1`;
      assert(device);
      await funds.record(l.scope, "payment", purchase("cash", "12.000000", l.clock()));
      const cash = source === "purchased";
      if (cash) await l.plans.record(l.scope, "enable", enable);
      else {
        await awards.record(
          l.scope,
          "promo",
          grant("promo", "promotion", source === "promotion" ? 2 : 10),
        );
        await awards.record(
          l.scope,
          "care",
          grant("care", "goodwill", source === "promotion" ? 10 : 2),
        );
      }
      await l.usage.repair(l.scope);
      for (const [key, amount] of [
        ["first", 18750],
        ["extra", 5000000],
      ] as const) {
        const req = request(
          String(device.device),
          key,
          amount,
          l.clock(),
          "eligible",
          cash ? 2 : 1,
        );
        await l.usage.record(l.scope, `hold-${key}`, req);
        await l.usage.record(l.scope, `send-${key}`, dispatch(req));
        await l.usage.record(l.scope, `bill-${key}`, settle(req));
      }
      const book = await l.usage.inspect(l.scope);
      const attempt = book.attempts.get("extra-first");
      assert(attempt);
      assert.deepEqual(debit(book, attempt), {
        promotion: 0,
        goodwill: 0,
        purchased: 0,
        corrected: 0,
        [source]: 120000000,
      });
      assert.equal(book.lots.get("cash")?.spent, cash ? 120000000 : 0);
    } finally {
      await Promise.all([worker.end(), l.close()]);
    }
  }
}
export async function campaignFollowup(setup: Setup) {
  await sweep(setup);
  await fences(setup);
  await desk(setup);
  await funded(setup);
}
