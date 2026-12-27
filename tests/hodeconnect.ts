import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { day } from "../apps/api/src/ledger/model.ts";
import { anniversary } from "../apps/api/src/ledger/windows.ts";
import { stamp, vault } from "../apps/api/src/mail/content.ts";
import { poll } from "../apps/api/src/mail/inbox.ts";
import { deliverOne, health, mailJobs } from "../apps/api/src/mail/worker.ts";
import { scheduleMail } from "../apps/worker/src/mail.ts";
import { fixture, type Setup } from "./checkout.ts";
import { sink } from "./fixtures/hodeconnect.ts";
import { lab } from "./fixtures/identity.ts";
import { dispatch, enable, request as reserve, settle } from "./fixtures/ledger.ts";

async function databaseTime(root: Setup["root"]) {
  const [row] = await root`select floor(extract(epoch from clock_timestamp())*1000) as ms`;
  return Number(row?.ms);
}
async function codes({ connect, root }: Setup) {
  const db = connect("p_mail_identity"),
    identity = connect("p_identity");

  let time = await databaseTime(root);
  const clock = () => time;
  const { client, fixture: f, rotate } = sink("identity", clock);
  const protection = vault(randomBytes(32));
  const config = { vault: protection, authoritySecret: randomBytes(32).toString("base64url") };
  const { request, messages } = lab(identity, undefined, config);
  const s = { db, client, clock, protection };
  const jobs = mailJobs(s);
  const issue = {
    action: "send",
    email: "letter@example.invalid",
    language: "tr",
    recovery: false,
  };
  try {
    assert.equal(
      (await request({ ...issue, email: "unknown@example.invalid", recovery: true })).status,
      200,
    );
    assert.equal(messages.length, 0);
    await root`insert into identity.principal values('retiredmail','retiredmail@example.invalid','test',null,true,now(),now())`;
    await root`insert into identity.member(principal,language,active) values('retiredmail','en',false)`;
    for (const recovery of [true, false]) {
      assert.equal(
        (await request({ ...issue, email: "retiredmail@example.invalid", recovery })).status,
        200,
      );
      assert.equal(messages.length, 0);
    }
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
    const one = async () =>
      (await db`select sealed,key,problem,current_view from mail.job order by created limit 1`)[0];
    const j = await one();
    assert.ok(j?.sealed && !j.sealed.includes(issue.email));
    assert.equal((await db`select * from mail.stream`).length, 1);
    assert.throws(() => protection.open("wrong", j.sealed));
    time = await databaseTime(root);
    await assert.rejects(db`select proof from mail.job`, { code: "42501" });
    await assert.rejects(db`update mail.job set lease=gen_random_uuid()`, { code: "42501" });
    f.broad = true;
    await assert.rejects(client.discover("messages.write"), { kind: "configuration" });
    f.broad = false;
    const status = await jobs.health();
    assert.ok(status.validUntil > time && status.stream[0]?.family === jobs.family);
    f.wrongScope = true;
    await assert.rejects(client.discover("messages.write"), { kind: "configuration" });
    f.wrongScope = false;
    f.invalidGrant = true;
    await assert.rejects(client.discover("events.read"), { kind: "configuration" });
    f.invalidGrant = false;
    f.lost = true;
    assert.equal((await Promise.all([jobs.deliver(), jobs.deliver()])).filter(Boolean).length, 1);
    assert.equal((await one())?.problem, "unconfirmed");
    assert.equal(f.receipts.size, 1);
    const m = [...f.messages.values()][0];
    assert.ok(m);
    const raw = f.requests.get(j.key);
    assert.ok(raw);
    const { content, sender, to, expiresAt } = JSON.parse(raw);
    assert.deepEqual(sender, { profile: "accounts", address: "accounts@example.invalid" });
    assert.deepEqual(to, [{ address: issue.email }]);
    assert.equal(expiresAt, m.expiresAt);
    f.malformed = true;
    await assert.rejects(client.status(m.id), { kind: "invalid" });
    f.malformed = false;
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
    assert.equal(await jobs.poll(), true);
    assert.equal((await health(db, time))[0]?.unmatched, 1);
    time += 3000;
    await deliverOne({ ...s, client: rotate() });
    assert.equal((await one())?.current_view?.revision, 3);
    assert.equal((await one())?.sealed, null);
    assert.equal((await health(db, time))[0]?.unmatched, 0);
    assert.equal(f.history.filter((x) => x === "messages").length, 1);
    const expected = { deadline: Date.parse(m.expiresAt), language: "tr" };
    f.lost = false;
    assert.deepEqual(await client.submit(j.key, raw, expected), f.receipts.get(j.key));
    await assert.rejects(client.submit(j.key, `${raw} `, expected), { kind: "conflict" });
    await assert.rejects(db`update mail.job set receipt='{}'::jsonb`, { code: "42501" });
    assert.equal(
      (await lab(identity, undefined, config).request({ ...issue, action: "verify", otp })).status,
      200,
    );
    f.items = [{ ...event, eventId: "evt_ponmlkjihgfedcba", message: m }];
    f.stalled = true;
    assert.equal(await poll(db, client, clock), false);
    const [stuck] = await db`select cursor_token,fault,retry,failures from mail.stream`;
    assert.ok(stuck?.cursor_token && stuck.cursor_token === f.after && stuck.fault === "stalled");
    assert.ok(Number(stuck.retry) >= time + 1000);
    assert.equal(await poll(db, client, clock), false);
    time += 2000;
    assert.equal(await poll(db, client, clock), false);
    assert.equal((await db`select failures from mail.stream`)[0]?.failures, 2);
    time += 3000;
    f.stalled = false;
    assert.equal(await poll(db, client, clock), true);
    assert.equal(stuck.cursor_token, f.after);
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
    const pendingCancel = [...f.messages.values()].at(-1);
    assert.ok(pendingCancel);
    pendingCancel.state = "dispatching";
    pendingCancel.revision++;
    f.tooLate = true;
    time += 5000;
    await deliverOne(s);
    f.tooLate = false;
    const countCancels = () => f.history.filter((h) => h === "submissions/cancel").length;
    const initial = countCancels();
    time += 6000;
    await deliverOne(s);
    assert.equal(countCancels(), initial);
    pendingCancel.state = "retry_wait";
    pendingCancel.revision++;
    time += 6000;
    await deliverOne(s);
    assert.equal(countCancels(), initial + 1);
    assert.equal(pendingCancel.state, "cancelled");
    await assert.rejects(db`update mail.job set stop=false where message=${pendingCancel.id}`, {
      code: "42501",
    });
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
    // An unmatched complaint crosses the cold restore before the original key is recovered.
    assert.equal((await request({ ...issue, email: "restore@example.invalid" })).status, 200);
    time = await databaseTime(root);
    await root`update mail.stream set dispatch_after=0,retry=0 where family='identity'`;
    f.lost = true;
    assert.equal(await deliverOne(s), true);
    const early = [...f.messages.values()].at(-1);
    assert.ok(early);
    f.items = [
      {
        ...event,
        eventId: "evt_restorecomplaint",
        recordedAt: early.updatedAt,
        message: { ...early, state: "complained", revision: 8 },
      },
    ];
    await root`update mail.stream set retry=0 where family='identity'`;
    assert.equal(await poll(db, client, clock), true);
    assert.equal((await health(db, time))[0]?.unmatched, 1);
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
    const reminder = JSON.parse([...f.requests.values()].at(-1) ?? "{}");
    assert.ok(reminder.content.text.includes("50.00 USD"));
    assert.ok(reminder.content.text.includes("February 28, 2026 (UTC)"));
    assert.ok(reminder.content.text.includes("https://portal.invalid/account#subscription"));
    assert.deepEqual(reminder.to, [{ address: "letters@example.invalid" }]);
    assert.equal(reminder.expiresAt, stamp(end - 2 * day));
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
    const controller = new AbortController();
    const host = scheduleMail(mailJobs(s), controller.signal);
    controller.abort();
    await host.drained();
    assert.equal(host.failures(), 0);
    const checks = await host.health();
    assert.ok(checks.validUntil > clock() && host.family === "billing");
    assert.ok(f.history.some((x) => x.startsWith("events")));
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
    assert.equal(await service.reminder(scope), true);
    assert.equal(await service.reminder(scope), false);
    f.lost = false;
    await deliverOne(s);
    const active = [...f.messages.values()].at(-1);
    assert.ok(active && active.state === "queued");
    assert.equal(f.requests.size, 2);
    await root`update identity.member set sharing='verify' where scope=${scope}`;
    await root`update identity.member set sharing='clear' where scope=${scope}`;
    await root`update mail.stream set phase='review' where family='billing'`;
    f.failCancel = true;
    assert.equal(await deliverOne(s), true);
    l.advance(6000);
    f.failCancel = false;
    assert.equal(await deliverOne(s), true);
    assert.equal(active.state, "cancelled");
    assert.equal(f.requests.size, 2);
    await root`update mail.stream set phase='open' where family='billing'`;
  } finally {
    await root`update mail.stream set enabled=false where family='billing'`;
    await Promise.all([l.close(), db.end()]);
  }
}
async function billingOutcomes(setup: Setup, outcome: "renewal" | "paid" | "declined") {
  const { root, connect } = setup;
  const name = `mail${outcome}`;
  const l = await fixture(setup, name);
  const { scope, clock, usage, service, submit } = l;
  const db = connect("p_mail_billing");
  const { fixture: f, client, rotate } = sink("billing", clock);
  const s = { db, client, clock, protection: vault(randomBytes(32)), notice: service.notice };
  try {
    await root`update identity.member set language='tr' where scope=${scope}`;
    let order: string | undefined;
    if (outcome === "renewal") {
      await l.pay({ kind: "subscription", plan: "Plus", months: 12 });
      const end = anniversary(clock(), 12);
      await root`update mail.stream set enabled=true where family='billing'`;
      l.advance(end - 7 * day - clock());
      assert.equal(await service.reminder(scope), true);
      assert.equal(await deliverOne(s), true);
      const reminder = JSON.parse([...f.requests.values()][0] ?? "{}");
      assert.ok(
        reminder.content.text.includes("31 Ocak 2027 (UTC)") &&
          reminder.content.text.includes("200,00 USD"),
      );
      assert.ok(reminder.content.text.includes("#subscription"));
      const current = [...f.messages.values()][0];
      assert.ok(current);
      current.state = "delivered";
      current.revision++;
      l.advance(6000);
      assert.equal(await deliverOne(s), true);
      l.advance(end - clock());
      s.client = rotate();
      order = await service.renew(scope);
    } else {
      await l.pay({ kind: "manual", cents: 1000 });
      await submit({ kind: "recharge", taxBps: 0, rule: { threshold: 900, cap: 500, cents: 500 } });
      await l.plans.record(scope, "enable", enable);
      const [device] =
        await root`select device from identity.connection where principal=${name} limit 1`;
      const r = reserve(String(device?.device), "cross", 500000, clock(), "manual", 2);
      await usage.repair(scope);
      await usage.record(scope, "hold", r);
      await usage.record(scope, "send", dispatch(r));
      await usage.record(scope, "done", settle(r));
      await root`update mail.stream set enabled=true where family='billing'`;
      order = await service.trigger(scope);
    }
    assert.ok(order);
    const state = outcome === "paid" ? "paid" : "declined";
    l.rail.event(order, state, clock());
    assert.equal(await service.poll(scope, order), state);
    f.incomplete = outcome === "paid";
    assert.equal(await deliverOne(s), true);
    if (f.incomplete) {
      const [job] =
        await db`select problem,stop from mail.job where recipient=${scope} and not done`;
      assert.equal(job?.problem, "unconfirmed");
      assert.equal(job?.stop, false);
      l.advance(6000);
      assert.equal(await deliverOne(s), true);
      assert.equal(f.history.filter((x) => x === "submissions/lookup").length, 1);
      assert.equal(f.history.filter((x) => x === "messages").length, 1);
    }
    const envelope = JSON.parse([...f.requests.values()].at(-1) ?? "{}");
    assert.deepEqual(envelope.sender, { profile: "billing", address: "billing@example.invalid" });
    assert.deepEqual(envelope.to, [{ address: `${name}@example.invalid` }]);
    assert.equal(envelope.content.locale, "tr");
    assert.equal(
      envelope.content.subject,
      {
        paid: "Otomatik bakiye yükleme makbuzu",
        declined: "Otomatik bakiye yüklenemedi",
        renewal: "Abonelik yenilenemedi",
      }[outcome],
    );
    assert.ok(envelope.content.text.endsWith(state === "paid" ? `#receipt=${order}` : "#billing"));
    const final = [...f.messages.values()].at(-1);
    assert.ok(final);
    final.state = "delivered";
    final.revision++;
    l.advance(6000);
    assert.equal(await deliverOne(s), true);
    assert.equal((await db`select from mail.job where recipient=${scope} and not done`).length, 0);
  } finally {
    await root`update mail.stream set enabled=false where family='billing'`;
    await Promise.all([db.end(), l.close()]);
  }
}
async function devices(setup: Setup) {
  const { root, connect } = setup;
  const db = connect("p_mail_device");
  const owner = await fixture(setup, "maildevice");
  let now = await databaseTime(root);
  const clock = () => now;
  const { fixture: f, client } = sink("device", clock);
  const s = { db, client, clock, protection: vault(randomBytes(32)) };
  try {
    await root`update mail.stream set enabled=true where family='device'`;
    await root`insert into identity.connection(principal,label,challenge,proof,session_id)
     select 'maildevice','Local CLI',gen_random_uuid(),gen_random_uuid()::text::bytea,id from identity.session where id='maildevice-web'`;
    await root`delete from identity.session where id='maildevice-web'`;
    now = await databaseTime(root);
    const validate = client.validate;
    client.validate = async (body, expected) => {
      await validate(body, expected);
      await root`update identity.member set language='tr' where principal='maildevice'`;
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
    try {
      await Promise.race([started.promise, first.then(() => assert.fail("No device handoff"))]);
      f.expired = true;
      assert.equal(await poll(db, client, clock), false);
      f.expired = false;
      assert.equal(await poll(db, client, clock), false);
      assert.equal(await deliverOne(s), false);
      assert.equal((await db`select from mail.job where lease is not null and scan`).length, 1);
    } finally {
      stalled.resolve();
      await first;
    }
    assert.equal((await db`select from mail.job where message is not null`).length, 1);
    assert.equal(await poll(db, client, clock), true);
    assert.equal(await poll(db, client, clock), true);
    await root`update mail.stream set phase='open' where family='device'`;
    assert.equal(f.requests.size, 1);
    assert.ok([...f.requests.values()][0]?.includes("cihazı bağlandı"));
    assert.equal(await deliverOne(s), false);
    const m = [...f.messages.values()][0];
    assert.ok(m);
    m.state = "delivered";
    m.revision++;
    now += 6000;
    assert.equal(await deliverOne(s), true);
    const handoff = Promise.withResolvers<void>(),
      ack = Promise.withResolvers<void>();
    f.before = () => {
      handoff.resolve();
      return ack.promise;
    };
    const second = deliverOne(s);
    try {
      await Promise.race([
        handoff.promise,
        second.then(() => assert.fail("No disconnect handoff")),
      ]);
      now += 46000;
      assert.equal(await deliverOne(s), true);
      assert.equal((await db`select from mail.job where message is not null`).length, 2);
    } finally {
      ack.resolve();
      await second;
    }
    assert.ok([...f.requests.values()][1]?.includes("bağlantısı kesildi"));
    assert.equal(f.requests.size, 2);
    await root`update identity.member set active=false where principal='maildevice'`;
    now += 6000;
    await deliverOne(s);
    for (let i = 0; i < 4; i++) if (!(await deliverOne(s))) break;
    assert.equal([...f.messages.values()].at(-1)?.state, "cancelled");
    assert.equal(f.requests.size, 2);
  } finally {
    await root`update mail.stream set enabled=false where family='device'`;
    await Promise.all([owner.close(), db.end()]);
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
  const now = await databaseTime(root);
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
    assert.equal((await health(db, now))[0]?.unmatched, 1);
    const [lost] =
      await db`select key,deadline,language from mail.job where attempts>0 and receipt is null`;
    const [complaint] = await db`select data from mail.event where pending`;
    assert.ok(lost && complaint);
    const early = complaint.data.message;
    const receipt = {
      ...j.receipt,
      id: "sub_abcdefghijklmnopqrstuvwx",
      acceptedAt: early.acceptedAt,
      expiresAt: stamp(Number(lost.deadline)),
      recipients: [{ ...j.receipt.recipients[0], messageId: early.id }],
    };
    f.receipts.set(lost.key, receipt);
    f.messages.set(early.id, { ...early, state: "queued", revision: 1 });
    assert.equal((await db`select from mail.job where scan`).length, 3);
    for (let i = 0; i < 4; i++) assert.equal(await poll(db, client, clock), true);
    assert.equal((await health(db, now))[0]?.unmatched, 0);
    assert.equal((await db`select from mail.review where reason='complained'`).length, 1);
    assert.equal(
      (await db`select current_view from mail.job where key=${lost.key}`)[0]?.current_view.state,
      "queued",
    );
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
  for (const outcome of ["paid", "declined", "renewal"] as const)
    await billingOutcomes(setup, outcome);
  await devices(setup);
  console.log("HodeConnect v2 outbox, authority, retry, receipt and event checks passed");
}
