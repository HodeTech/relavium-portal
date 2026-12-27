import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { day } from "../apps/api/src/ledger/model.ts";
import { anniversary } from "../apps/api/src/ledger/windows.ts";
import { vault } from "../apps/api/src/mail/content.ts";
import { poll } from "../apps/api/src/mail/inbox.ts";
import { deliverOne, health } from "../apps/api/src/mail/worker.ts";
import { fixture, type Setup } from "./checkout.ts";
import { sink } from "./fixtures/hodeconnect.ts";
import { lab } from "./fixtures/identity.ts";

async function codes({ connect, root }: Setup) {
  const db = connect("p_mail_identity"),
    identity = connect("p_identity");

  let time = Date.now() + 1000;
  const clock = () => time;
  const { client, fixture: f, rotate } = sink("identity", clock);
  const protection = vault(randomBytes(32));
  const config = { vault: protection, authoritySecret: randomBytes(32).toString("base64url") };
  const { request, messages } = lab(identity, undefined, config);
  const s = { db, client, clock, protection };
  const issue = {
    action: "send",
    email: "letter@example.invalid",
    language: "tr",
    recovery: false,
  };
  try {
    await root`update mail.stream set enabled=true where family='identity'`;
    assert.equal((await lab(identity).request(issue)).status, 503);
    assert.equal((await root`select from identity.challenge where email=${issue.email}`).length, 0);

    const unknown = { ...issue, recovery: true };
    assert.equal((await request(unknown)).status, 200);
    assert.equal((await request(unknown)).status, 429);
    assert.equal((await db`select from mail.job`).length, 0);
    assert.equal(
      (
        await root`select invalidated from identity.challenge where email=${issue.email} and recovery`
      )[0]?.invalidated,
      true,
    );
    assert.equal((await request(issue)).status, 200);
    assert.equal((await request(issue)).status, 429);
    assert.equal(messages.length, 0);
    await assert.rejects(identity`select * from mail.job`, { code: "42501" });
    await assert.rejects(db`select * from identity.principal`, { code: "42501" });
    const one = async () => (await db`select * from mail.job order by created limit 1`)[0];
    const j = await one();
    assert.ok(j?.sealed && !j.sealed.includes(issue.email));
    assert.equal((await db`select * from mail.stream`).length, 1);
    assert.throws(() => protection.open("wrong", j.sealed));
    assert.ok((await client.validUntil()) > time);
    f.wrongScope = true;
    await assert.rejects(client.discover("messages.write"), { kind: "configuration" });
    f.wrongScope = false;
    f.invalidGrant = true;
    await assert.rejects(client.discover("events.read"), { kind: "configuration" });
    f.invalidGrant = false;
    f.lost = true;
    assert.equal((await Promise.all([deliverOne(s), deliverOne(s)])).filter(Boolean).length, 1);
    assert.equal((await one())?.problem, "unconfirmed");
    assert.equal(f.receipts.size, 1);
    const m = [...f.messages.values()][0];
    assert.ok(m);
    const raw = f.requests.get(j.key);
    assert.ok(raw);
    const content = JSON.parse(raw).content;
    assert.ok(content.locale === "tr" && content.text.includes("5 dakika"));
    const otp = content.text.match(/\d{6}/)?.[0];
    assert.ok(otp);
    const delivered = { ...m, state: "delivered" as const, revision: 3 };
    const event = {
      eventId: "evt_abcdefghijklmnop",
      kind: "feedback" as const,
      recordedAt: m.updatedAt,
      message: delivered,
    };
    f.items = [event, event];
    assert.equal(await poll(db, client, clock), true);
    assert.equal((await health(db, time))[0]?.unmatched, 1);
    time += 3000;
    await deliverOne({ ...s, client: rotate() });
    assert.equal((await one())?.current_view?.revision, 3);
    assert.equal((await one())?.sealed, null);
    assert.equal((await health(db, time))[0]?.unmatched, 0);
    assert.equal(f.history.filter((x) => x === "messages").length, 1);
    assert.equal(
      (await lab(identity, undefined, config).request({ ...issue, action: "verify", otp })).status,
      200,
    );
    f.items = [{ ...event, eventId: "evt_ponmlkjihgfedcba", message: m }];
    await poll(db, client, clock);
    assert.equal((await one())?.current_view?.state, "delivered");
    f.items = [];
    const results = await Promise.all([poll(db, client, clock), poll(db, client, clock)]);
    assert.equal(results.filter(Boolean).length, 1);
    assert.equal(await poll(db, client, clock), false);
    time += 6000;
    f.expired = true;
    assert.equal(await poll(db, client, clock), false);
    f.expired = false;
    assert.equal(await deliverOne(s), false);
    assert.equal(await poll(db, client, clock), true);
    assert.equal((await one())?.current_view?.revision, 3);
    assert.equal(await poll(db, client, clock), true);
    assert.equal((await health(db, time))[0]?.phase, "review");
    await assert.rejects(db`update mail.stream set phase='open'`, { code: "42501" });
    await root`update mail.stream set phase='open' where family='identity'`;
    await root`update identity.challenge set sent=sent-interval '31 seconds' where recovery and email=${issue.email}`;
    assert.equal((await request({ ...issue, recovery: true })).status, 200);
    f.lost = false;
    f.throttle = 429;
    await deliverOne(s);
    time += 89000;
    assert.equal(await deliverOne(s), false);
    time += 2000;
    f.throttle = 503;
    await deliverOne(s);
    assert.equal(f.receipts.size, 1);
    time += 91000;
    await root`update mail.stream set enabled=false where family='identity'`;
    await deliverOne(s);
    assert.equal(f.history.at(-1), "submissions/lookup");
    await root`update mail.stream set enabled=true where family='identity'`;
    time += 6000;
    f.throttle = 0;
    await deliverOne(s);
    assert.equal(f.receipts.size, 2);
    assert.equal(f.requests.size, 2);
    await root`update identity.challenge set invalidated=true where recovery and email=${issue.email}`;
    f.failCancel = true;
    await deliverOne(s);
    f.failCancel = false;
    time += 5000;
    await deliverOne(s);
    assert.equal([...f.messages.values()].at(-1)?.state, "cancelled");
    const locked = { ...issue, email: "attempts@example.invalid" };
    assert.equal((await request(locked)).status, 200);
    const [pending] = await db`select event,sealed from mail.job where sealed is not null`;
    assert.ok(pending);
    const wrong = protection.open(pending.event, pending.sealed).includes("000000")
      ? "111111"
      : "000000";
    for (let i = 0; i < 3; i++)
      assert.equal((await request({ ...locked, action: "verify", otp: wrong })).status, 400);
    assert.equal((await db`select from mail.job where sealed is not null`).length, 0);
    await deliverOne(s);
    assert.equal((await request({ ...issue, email: "expire@example.invalid" })).status, 200);
    time += 300000;
    await deliverOne(s);
    assert.equal(f.requests.size, 2);
    assert.equal((await db`select from mail.job where sealed is not null`).length, 0);
    assert.equal((await request({ ...issue, email: "restore@example.invalid" })).status, 200);
  } finally {
    await root`update mail.stream set enabled=false where family='identity'`;
    await Promise.all([db.end(), identity.end()]);
  }
}
async function commerce(setup: Setup) {
  const { connect, root } = setup;
  const db = connect("p_mail_billing");
  const l = await fixture(setup, "letters");
  const { clock, service, scope } = l;
  const { client, fixture: f } = sink("billing", clock);
  const s = { db, client, clock, protection: vault(randomBytes(32)), notice: service.notice };
  try {
    await root`update mail.stream set enabled=true where family='billing'`;
    const q = await l.pay({ kind: "subscription", plan: "Pro", months: 1 });
    assert.equal(await service.deliver(scope), 0);
    const end = anniversary(clock(), 1);
    await root`update identity.member set sharing='verify' where scope=${scope}`;
    await deliverOne(s);
    assert.equal(f.requests.size, 0);
    assert.equal((await db`select done from mail.job`)[0]?.done, false);
    await root`update identity.member set sharing='clear' where scope=${scope}`;
    l.advance(6000);
    await deliverOne(s);
    assert.equal(f.requests.size, 1);
    assert.ok([...f.requests.values()][0]?.includes(`#receipt=${q.id}`));
    const first = [...f.messages.values()][0];
    assert.ok(first);
    first.state = "delivered";
    first.revision++;
    l.advance(6000);
    await deliverOne(s);

    l.advance(end - 3 * day - clock());
    assert.equal(await service.reminder(scope), true);
    assert.equal(await service.reminder(scope), false);
    await deliverOne(s);
    assert.equal(f.requests.size, 2);
    assert.ok([...f.requests.values()].at(-1)?.includes("50.00 USD"));
    assert.equal(l.rail.notices.size, 0);
    await root`update mail.stream set dispatch_after=${clock() + 90000} where family='billing'`;
    await l.submit({
      kind: "schedule",
      item: { kind: "subscription", plan: "Plus", months: 1 },
      end,
      consent: "renew-usd",
      total: 2000,
    });
    l.advance(6000);
    await deliverOne(s);
    assert.equal([...f.messages.values()].at(-1)?.state, "cancelled");
  } finally {
    await root`update mail.stream set enabled=false where family='billing'`;
    await Promise.all([l.close(), db.end()]);
  }
}
async function resumed(setup: Setup) {
  const { connect, root } = setup;
  const db = connect("p_mail_billing");
  const l = await fixture(setup, "resumed");
  const { clock, service, scope } = l;
  try {
    await l.pay({ kind: "subscription", plan: "Plus", months: 1 });
    const end = anniversary(clock(), 1);
    l.advance(end - 3 * day - clock());
    await root`update mail.stream set enabled=true,dispatch_after=0 where family='billing'`;
    assert.equal(await service.reminder(scope), true);
    const { client, fixture: f } = sink("billing", clock);
    const s = { db, client, clock, protection: vault(randomBytes(32)), notice: service.notice };
    f.lost = true;
    await deliverOne(s);
    assert.equal(
      (await db`select problem from mail.job where recipient=${scope}`)[0]?.problem,
      "unconfirmed",
    );
    await l.submit({ kind: "cancel", end });
    await l.submit({ kind: "resume", end, consent: "renew-usd", total: 2000 });
    f.failCancel = true;
    await deliverOne(s);
    const [pending] = await db`select stop,sealed,message from mail.job where recipient=${scope}`;
    assert.ok(pending?.stop && !pending.sealed && !pending.message);
    f.failCancel = false;
    l.advance(6000);
    await deliverOne(s);
    assert.equal([...f.messages.values()][0]?.state, "cancelled");
    assert.equal(f.history.filter((x) => x === "messages").length, 1);
    assert.equal(
      (await db`select current_view from mail.job where recipient=${scope}`)[0]?.current_view.state,
      "cancelled",
    );
  } finally {
    await root`update mail.stream set enabled=false where family='billing'`;
    await Promise.all([l.close(), db.end()]);
  }
}
async function devices(setup: Setup) {
  const { root, connect } = setup;
  const db = connect("p_mail_device");
  let now = Date.now() + 3000;
  const clock = () => now;
  const { fixture: f, client } = sink("device", clock);
  const s = { db, client, clock, protection: vault(randomBytes(32)) };
  try {
    await root`update mail.stream set enabled=true where family='device'`;
    await root`insert into identity.connection(principal,label,challenge,proof,session_id)
     select 'letters','Local CLI',gen_random_uuid(),gen_random_uuid()::text::bytea,id from identity.session where id='letters-web'`;
    await root`delete from identity.session where id='letters-web'`;
    const validate = client.validate;
    client.validate = async (body, expected) => {
      await validate(body, expected);
      await root`update identity.member set language='tr' where principal='letters'`;
    };
    assert.equal(await deliverOne(s), true);
    assert.equal(f.requests.size, 0);
    client.validate = validate;
    now += 6000;
    assert.equal((await db`select from mail.job`).length, 2);
    const stalled = Promise.withResolvers<void>(),
      started = Promise.withResolvers<void>();
    f.before = () => {
      started.resolve();
      return stalled.promise;
    };
    const first = deliverOne(s);
    await Promise.race([started.promise, first.then(() => assert.fail("No device handoff"))]);
    now += 46000;
    assert.equal(await deliverOne(s), true);
    assert.equal((await db`select from mail.job where message is not null`).length, 1);
    stalled.resolve();
    await first;
    assert.equal(f.requests.size, 1);
    assert.ok([...f.requests.values()][0]?.includes("cihazı bağlandı"));
    assert.equal(await deliverOne(s), false);
    const m = [...f.messages.values()][0];
    assert.ok(m);
    m.state = "delivered";
    m.revision++;
    now += 6000;
    assert.equal(await deliverOne(s), true);
    assert.equal(await deliverOne(s), true);
    assert.ok([...f.requests.values()][1]?.includes("bağlantısı kesildi"));
    assert.equal(f.requests.size, 2);
    await root`update identity.member set active=false where principal='letters'`;
    now += 6000;
    await deliverOne(s);
    for (let i = 0; i < 4; i++) if (!(await deliverOne(s))) break;
    assert.equal([...f.messages.values()].at(-1)?.state, "cancelled");
    assert.equal(f.requests.size, 2);
  } finally {
    await root`update mail.stream set enabled=false where family='device'`;
    await db.end();
  }
}
export async function afterMailRestore({ connect, root }: Pick<Setup, "connect" | "root">) {
  const streams = await root`select family from mail.stream where phase='scan' and generation>1
    and fault='restore' and cursor_token is null and last_page is null and retry=0 order by family`;
  assert.deepEqual(
    streams.map((row) => row.family),
    ["billing", "device", "identity"],
  );
  const stale = await root`select from mail.job where lease is not null or until_ms<>0
    or current_view is not null or scan<>(message is not null or attempts>0)
    or (family='identity' and (not stop or sealed is not null))`;
  assert.equal(stale.length, 0);
  const db = connect("p_mail_identity");
  const now = Date.now() + 1000;
  const clock = () => now;
  const { client, fixture: f } = sink("identity", clock);
  try {
    assert.equal((await db`select from mail.job where sealed is not null`).length, 0);
    const [j] =
      await db`select receipt from mail.job where purpose='sign-in' and message is not null`;
    assert.ok(j);
    const id = j.receipt.recipients[0].messageId;
    f.messages.set(id, {
      id,
      revision: 1,
      state: "queued",
      acceptedAt: j.receipt.acceptedAt,
      updatedAt: j.receipt.acceptedAt,
      expiresAt: j.receipt.expiresAt,
    });
    assert.equal((await db`select from mail.job where scan`).length, 2);
    for (let i = 0; i < 3; i++) assert.equal(await poll(db, client, clock), true);
    assert.equal((await db`select from mail.review where reason='missing'`).length, 1);
    assert.equal(
      (await db`select current_view from mail.job where message=${id}`)[0]?.current_view.revision,
      1,
    );
    const [stream] = await root`select phase,generation from mail.stream where family='identity'`;
    assert.equal(stream?.phase, "review");
    assert.ok(stream.generation > 1);
    assert.equal(f.requests.size, 0);
  } finally {
    await db.end();
  }
}
export async function mailSuite(setup: Setup) {
  await codes(setup);
  await commerce(setup);
  await resumed(setup);
  await devices(setup);
  console.log("HodeConnect v2 outbox, authority, retry, receipt and event checks passed");
}
