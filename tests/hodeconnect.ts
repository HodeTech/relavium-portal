import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { day } from "../apps/api/src/ledger/model.ts";
import { anniversary } from "../apps/api/src/ledger/windows.ts";
import { stamp, vault } from "../apps/api/src/mail/content.ts";
import { poll } from "../apps/api/src/mail/inbox.ts";
import { MailFault } from "../apps/api/src/mail/rest.ts";
import { deliverOne, health, mailJobs } from "../apps/api/src/mail/worker.ts";
import { scheduleMail } from "../apps/worker/src/mail.ts";
import { mailRows } from "../packages/contracts/src/mail.ts";
import { fixture, type Setup } from "./checkout.ts";
import { sink } from "./fixtures/hodeconnect.ts";
import { lab } from "./fixtures/identity.ts";
import { dispatch, enable, request as reserve, settle } from "./fixtures/ledger.ts";
import { restChecks } from "./hodeconnect-rest.ts";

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
  const config = {
    route: client.route,
    vault: protection,
    authoritySecret: randomBytes(32).toString("base64url"),
  };
  const { request, messages } = lab(identity, undefined, config);
  const s = { db, client, clock, protection };
  const jobs = mailJobs(s);
  const issue = {
    action: "send",
    email: "letter@example.invalid",
    language: "tr",
    recovery: false,
  };
  async function exhaustedCode() {
    const locked = { ...issue, email: "attempts@example.invalid" };
    assert.equal((await request(locked)).status, 200);
    const [pending] = await db`select event,sealed from mail.job where sealed is not null`;
    assert.ok(pending);
    const wrong = protection.open(pending.event, pending.sealed).includes("000000")
      ? "111111"
      : "000000";
    for (let i = 0; i < 3; i++) {
      assert.equal((await request({ ...locked, action: "verify", otp: wrong })).status, 400);
      assert.equal((await db`select from mail.job where sealed is not null`).length, i < 2 ? 1 : 0);
    }
    assert.equal((await db`select from mail.job where sealed is not null`).length, 0);
  }
  async function quotaWindow() {
    // A quota window can last a month. Even an operator review must not
    // release the next intent before the scope's advertised retry floor.
    f.lost = false;
    f.throttle = 429;
    f.wait = 172800;
    for (const email of ["window1@example.invalid", "window2@example.invalid"]) {
      assert.equal((await request({ ...issue, email, language: "en" })).status, 200);
    }
    time = await databaseTime(root);
    const sends = () => f.history.filter((path) => path === "messages").length;
    const prior = sends();
    assert.equal(await jobs.deliver(), true);
    const [delay] = await db`select dispatch_after from mail.stream`;
    assert(Number(delay?.dispatch_after) >= time + 172800000);
    await jobs.deliver();
    assert.equal(sends(), prior + 1);
    // The producer can still establish a key barrier while writes are paused.
    const [throttled] = await root`update mail.job set stop=true,sealed=null,due=0
      where family='identity' and problem='retry' and message is null returning key`;
    assert.ok(throttled);
    assert.equal(await jobs.cancel(), true);
    assert.equal((await db`select done from mail.job where key=${throttled.key}`)[0]?.done, true);
  }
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
    await assert.rejects(db`update mail.stream set scope='other'`, { code: "428C9" });
    const moved = sink("identity", clock, {
      ...client.route,
      environment: "staging",
      scope: "hodetech/relavium/portal-identity/staging",
      sender: { ...client.route.sender, address: "accounts@example.org" },
    });
    assert.equal(await deliverOne({ ...s, client: moved.client }), false);
    assert.equal(await poll(db, moved.client, clock), false);
    assert.equal(moved.fixture.history.length, 0);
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
    const [checkpoint] = await db`select cursor_token from mail.stream`;
    assert(checkpoint?.cursor_token);
    assert.equal((await health(db, time))[0]?.unmatched, 1);
    time += 3000;
    // Discovery uses today's grants. The original submission keeps its policy.
    f.capabilities["messages.read"] = { policyRevision: 2 };
    await deliverOne({ ...s, client: rotate(2) });
    delete f.capabilities["messages.read"];
    const [timing] = await health(db, time);
    assert(
      timing && Number(timing.longest_acknowledgement_ms) > Number(timing.longest_acceptance_ms),
    );
    assert.equal((await one())?.current_view?.revision, 3);
    assert.equal((await one())?.sealed, null);
    assert.equal((await health(db, time))[0]?.unmatched, 0);
    assert.equal(f.history.filter((x) => x === "messages").length, 1);
    assert.deepEqual((await db`select classification from mail.job`)[0]?.classification, {
      key: "sign-in",
      version: "1",
    });
    const proof = {
      id: m.id,
      state: "delivered" as const,
      cancellationRequested: false,
      deliveredAt: new Date(time - 500).toISOString(),
    };
    f.deliveries.set(m.id, proof);
    assert.equal(await jobs.evidence(), true);
    assert.equal(await jobs.evidence(), false);
    const [partial] = await db`select provider_accepted_at,delivered_at from mail.job`;
    assert.equal(partial?.provider_accepted_at, null);
    assert.equal(partial?.delivered_at.toISOString(), proof.deliveredAt);
    time += 6000;
    assert.equal(await jobs.evidence(), true);
    const [scheduled] = await db`select evidence_due from mail.job where message=${m.id}`;
    assert.equal(Number(scheduled?.evidence_due), Date.parse(m.updatedAt) + 3600000);
    const providerAcceptedAt = new Date(time - 7000).toISOString();
    const earlierDelivery = new Date(time - 6800).toISOString();
    f.deliveries.set(m.id, { ...proof, deliveredAt: earlierDelivery, providerAcceptedAt });
    await root`update mail.job set evidence_due=0 where message=${m.id}`;
    assert.equal(await jobs.evidence(), true);
    const [complete] =
      await db`select provider_accepted_at,delivered_at,current_view from mail.job`;
    assert.equal(complete?.current_view.revision, 3);
    assert.equal(complete?.provider_accepted_at.toISOString(), providerAcceptedAt);
    assert.equal(complete?.delivered_at.toISOString(), earlierDelivery);
    assert.equal((await jobs.health()).stream[0]?.delivered, 1);
    const expected = { deadline: Date.parse(m.expiresAt), language: "tr" };
    f.lost = false;
    assert.deepEqual(await client.submit(j.key, raw, expected), f.receipts.get(j.key));
    await assert.rejects(client.submit(j.key, `${raw} `, expected), { kind: "conflict" });
    await assert.rejects(db`update mail.job set receipt='{}'::jsonb`, { code: "42501" });
    assert.equal(
      (await lab(identity, undefined, config).request({ ...issue, action: "verify", otp })).status,
      200,
    );
    f.items = Array.from({ length: 50 }, () => ({
      ...event,
      eventId: "evt_ponmlkjihgfedcba",
      message: m,
    }));
    f.stalled = true;
    assert.equal(await poll(db, client, clock), false);
    const [stuck] = await db`select cursor_token,fault,retry,failures from mail.stream`;
    assert.equal(stuck?.cursor_token, checkpoint.cursor_token);
    assert.equal(stuck?.fault, "stalled");
    assert.ok(Number(stuck.retry) >= time + 1000);
    assert.equal(await poll(db, client, clock), false);
    time += 2000;
    assert.equal(await poll(db, client, clock), false);
    assert.equal((await db`select failures from mail.stream`)[0]?.failures, 2);
    time += 3000;
    f.stalled = false;
    assert.equal(await poll(db, client, clock), true);
    assert.equal(checkpoint.cursor_token, f.after);
    assert.notEqual(
      (await db`select cursor_token from mail.stream`)[0]?.cursor_token,
      checkpoint.cursor_token,
    );
    assert.equal((await one())?.current_view?.state, "delivered");
    f.items = [];
    const pages = f.history.filter((h) => h === "events").length;
    const results = await Promise.all([poll(db, client, clock), poll(db, client, clock)]);
    assert.equal(results.filter(Boolean).length, 1);
    assert.equal(f.history.filter((h) => h === "events").length, pages + 1);
    assert.equal(await poll(db, client, clock), false);
    time += 8 * day;
    const beforeGap = f.history.length;
    f.expired = true;
    assert.equal(await poll(db, client, clock), false);
    f.expired = false;
    assert.equal(await deliverOne(s), false);
    assert.equal(await poll(db, client, clock), true);
    assert.equal((await one())?.current_view?.revision, 3);
    assert.equal(await poll(db, client, clock), true);
    assert.equal((await health(db, time))[0]?.phase, "review");
    assert.equal(f.after, undefined);
    assert.deepEqual(
      f.history.slice(beforeGap).filter((h) => h !== "capabilities"),
      ["events", `messages/${m.id}`, "events"],
    );
    time = await databaseTime(root);
    await assert.rejects(db`update mail.stream set phase='open'`, { code: "42501" });
    await root`update mail.stream set phase='open',retry=0,fault=null where family='identity'`;
    // A conflict after the first record must roll back projection, effect and cursor.
    const [beforePage] = await db`select cursor_token from mail.stream`;
    f.items = [
      {
        ...event,
        eventId: "evt_midpagecomplaint",
        message: { ...delivered, state: "complained", revision: 4 },
      },
      {
        ...event,
        eventId: "evt_conflictrevision",
        message: { ...delivered, state: "bounced", revision: 4 },
      },
    ];
    assert.equal(await jobs.poll(), false);
    assert.equal(
      (await db`select cursor_token from mail.stream`)[0]?.cursor_token,
      beforePage?.cursor_token,
    );
    assert.equal((await db`select from mail.event where id='evt_midpagecomplaint'`).length, 0);
    assert.equal((await db`select from mail.review where reason='complained'`).length, 0);
    assert.equal((await one())?.current_view?.state, "delivered");
    await root`update mail.stream set phase='open',retry=0,fault=null where family='identity'`;
    await root`update identity.challenge set sent=sent-interval '31 seconds' where recovery and email=${issue.email}`;
    assert.equal((await request({ ...issue, recovery: true })).status, 200);
    time = await databaseTime(root);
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
    // The 409 is a stop request, not a final result. A failed proof lookup
    // keeps it pending without creating another submission.
    f.deliveries.set(pendingCancel.id, {
      id: pendingCancel.id,
      state: "dispatching",
      cancellationRequested: true,
    });
    f.failDelivery = true;
    assert.equal(await jobs.evidence(), true);
    assert.equal(await jobs.evidence(), false);
    f.failDelivery = false;
    const countCancels = () => f.history.filter((h) => h === "submissions/cancel").length;
    const initial = countCancels();
    time += 6000;
    await deliverOne(s);
    assert.equal(await jobs.evidence(), true);
    const [transit] =
      await db`select stop,done,cancellation_requested from mail.job where message=${pendingCancel.id}`;
    assert.ok(transit?.stop && transit.cancellation_requested && !transit.done);
    assert.equal(countCancels(), initial);
    // A newer event reopens cancellation while an older passive status
    // response is still on its way. Do not reinstate the passive backoff.
    const statusBeforeRetry = client.status;
    let polled = false;
    client.status = async (id) => {
      const prior = await statusBeforeRetry(id);
      pendingCancel.state = "retry_wait";
      pendingCancel.revision++;
      f.items = [{ ...event, eventId: "evt_passivereopen001", message: pendingCancel }];
      await root`update mail.stream set retry=0 where family='identity'`;
      polled = await jobs.poll();
      return prior;
    };
    time += 6000;
    try {
      assert.equal(await deliverOne(s), true);
    } finally {
      client.status = statusBeforeRetry;
    }
    assert.equal(polled, true);
    const [passive] = await db`select problem from mail.job where message=${pendingCancel.id}`;
    assert.equal(passive?.problem, null);
    // A delayed cancellation refusal must preserve the next retry event too.
    const delayedCancel = client.cancel;
    polled = false;
    client.cancel = async () => {
      pendingCancel.revision++;
      f.items = [{ ...event, eventId: "evt_activereopen0001", message: pendingCancel }];
      polled = await jobs.poll();
      throw new MailFault("late");
    };
    try {
      assert.equal(await jobs.cancel(), true);
    } finally {
      client.cancel = delayedCancel;
    }
    assert.equal(polled, true);
    const [reopened] =
      await db`select late,due,problem from mail.job where message=${pendingCancel.id}`;
    assert.ok(
      reopened && !reopened.late && Number(reopened.due) === 0 && reopened.problem === "late",
    );
    assert.equal(await jobs.cancel(), true);
    assert.equal(countCancels(), initial + 1);
    assert.equal(pendingCancel.state, "cancelled");
    await assert.rejects(db`update mail.job set stop=false where message=${pendingCancel.id}`, {
      code: "42501",
    });
    f.deliveries.set(pendingCancel.id, {
      id: pendingCancel.id,
      state: "unknown",
      cancellationRequested: true,
    });
    f.failStatus = true;
    assert.equal(await jobs.evidence(), true);
    f.failStatus = false;
    const [stale] =
      await db`select evidence_pending,done,cancellation_requested from mail.job where message=${pendingCancel.id}`;
    assert.ok(stale?.evidence_pending && stale.done && stale.cancellation_requested);
    await assertMailCounts({ root, connect }, true);
    // The next status retry would fall outside the fixture's 32-day retention.
    f.deliveries.delete(pendingCancel.id);
    f.failStatus = true;
    await root`update mail.job set evidence_due=0 where message=${pendingCancel.id}`;
    const horizon = Date.parse(pendingCancel.updatedAt) + 32 * day;
    assert.equal(await mailJobs({ ...s, clock: () => horizon - 1 }).evidence(), true);
    f.failStatus = false;
    const [lastCheck] =
      await db`select evidence_pending,evidence_due from mail.job where message=${pendingCancel.id}`;
    assert.equal(lastCheck?.evidence_pending, true);
    assert.equal(lastCheck?.evidence_due, null);
    pendingCancel.revision++;
    pendingCancel.state = "unknown";
    f.items = [{ ...event, eventId: "evt_contradiction001", message: pendingCancel }];
    await root`update mail.stream set retry=0 where family='identity'`;
    assert.equal(await jobs.poll(), true);
    const [uncertain] =
      await db`select stop,done,current_view from mail.job where message=${pendingCancel.id}`;
    assert.ok(uncertain?.stop && !uncertain.done && uncertain.current_view.state === "unknown");
    assert.equal(await jobs.evidence(), true);
    await assert.rejects(
      db`insert into mail.review_completion(family,event,reason) select family,event,reason from mail.review`,
      { code: "42501" },
    );
    await root`insert into mail.review_completion(family,event,reason)
      select family,event,reason from mail.review where family='identity' and reason='unknown'`;
    assert.equal((await health(db, time))[0]?.pending_reviews, 1);
    time += 6000;
    assert.equal(await deliverOne(s), true);
    assert.equal(countCancels(), initial + 1);
    // Operator parks this unresolved transfer without allowing a new send.
    await root`update mail.job set due=${Number.MAX_SAFE_INTEGER} where message=${pendingCancel.id}`;
    await exhaustedCode();
    await deliverOne(s);
    assert.equal((await request({ ...issue, email: "expire@example.invalid" })).status, 200);
    await root`update mail.job set due=${Number.MAX_SAFE_INTEGER} where family='identity' and attempts=0 and not done`;
    time += 300000;
    assert.equal(await deliverOne(s), true);
    assert.equal((await db`select from mail.job where attempts=0 and not done`).length, 0);
    assert.equal(f.requests.size, 2);
    assert.equal((await db`select from mail.job where sealed is not null`).length, 0);
    // An already sealed code retains its old, unclassified representation.
    const oldIssuer = lab(identity, undefined, {
      ...config,
      route: { ...client.route, classifications: {} },
    });
    const old = { ...issue, email: "older@example.invalid" };
    assert.equal((await oldIssuer.request(old)).status, 200);
    time = await databaseTime(root);
    await root`update mail.stream set dispatch_after=0 where family='identity'`;
    assert.equal(await jobs.deliver(), true);
    assert.equal(JSON.parse([...f.requests.values()].at(-1) ?? "{}").classification, undefined);
    const renewed = { ...issue, email: "renewed@example.invalid" };
    assert.equal((await request(renewed)).status, 200);
    time = await databaseTime(root);
    f.capabilities["messages.write"] = { classifications: [{ key: "recovery", version: "1" }] };
    assert.equal(await jobs.deliver(), true);
    assert.equal(f.requests.size, 3);
    const [held] = await db`select event,sealed,stop from mail.job where problem='configuration'`;
    assert.ok(held?.sealed && !held.stop);
    delete f.capabilities["messages.write"];
    await root`update mail.job set due=0 where event=${held.event}`;
    assert.equal(await jobs.deliver(), true);
    const replaced = [...f.messages.values()].at(-1);
    assert.ok(replaced);
    // Hold a status request for the old code open. A different replacement
    // in the same family can still be cancelled under the original key.
    const reading = Promise.withResolvers<void>(),
      resume = Promise.withResolvers<void>();
    const statusRequest = client.status;
    client.status = async (id) => {
      reading.resolve();
      await resume.promise;
      return statusRequest(id);
    };
    time += 6000;
    const delayed = jobs.deliver();
    try {
      await Promise.race([
        reading.promise,
        delayed.then(() => assert.fail("Expected status read")),
      ]);
      await root`update identity.challenge set invalidated=true where email=${old.email}`;
      await root`update identity.challenge set sent=sent-interval '31 seconds' where email=${renewed.email}`;
      assert.equal((await request(renewed)).status, 200);
      const cancelNow = client.cancel;
      client.cancel = async () => {
        throw new MailFault("retry", 12000);
      };
      try {
        assert.equal(await jobs.cancel(), true);
      } finally {
        client.cancel = cancelNow;
      }
      replaced.state = "retry_wait";
      replaced.revision++;
      f.items = [{ ...event, eventId: "evt_cancelfloor00001", message: replaced }];
      await root`update mail.stream set retry=0 where family='identity'`;
      assert.equal(await jobs.poll(), true);
      assert.equal(await jobs.cancel(), false);
      assert.equal(await jobs.deliver(), false);
      // Keep the concurrent status lease live through this retry.
      time += 13000;
      const discover = client.discover;
      const discoveries: string[] = [];
      client.discover = async (right) => {
        discoveries.push(right);
        throw new MailFault("retry", 6000);
      };
      try {
        assert.equal(await jobs.cancel(), true);
      } finally {
        client.discover = discover;
      }
      assert.deepEqual(discoveries, ["messages.cancel"]);
      assert.equal(
        (await db`select problem from mail.job where event=${held.event}`)[0]?.problem,
        "retry",
      );
      replaced.revision++;
      f.items = [{ ...event, eventId: "evt_discoveryfloor01", message: replaced }];
      await root`update mail.stream set retry=0 where family='identity'`;
      assert.equal(await jobs.poll(), true);
      assert.equal(await jobs.cancel(), false);
      time += 7000;
      f.lostCancel = true;
      assert.equal(await jobs.cancel(), true);
      assert.equal(replaced.state, "cancelled");
      assert.equal((await db`select done from mail.job where event=${held.event}`)[0]?.done, false);
      f.lostCancel = false;
      time += 6000;
      assert.equal(await jobs.cancel(), true);
      assert.equal((await db`select done from mail.job where event=${held.event}`)[0]?.done, true);
      f.failStatus = true;
    } finally {
      resume.resolve();
      await delayed;
      client.status = statusRequest;
      f.failStatus = false;
    }
    assert.equal(f.requests.size, 4);
    await root`update identity.challenge set invalidated=true where email in (${old.email},${renewed.email})`;
    assert.equal(await jobs.cancel(), true);
    assert.equal(await jobs.cancel(), true);
    assert.equal(f.requests.size, 4);
    // An unavailable event reader holds new writes on only its own scope.
    const deviceDB = connect("p_mail_device");
    try {
      const earlier = () => time - day;
      const device = sink("device", earlier);
      f.failEvents = true;
      await root`update mail.stream set retry=0 where family='identity'`;
      assert.deepEqual(await Promise.all([jobs.poll(), poll(deviceDB, device.client, earlier)]), [
        false,
        true,
      ]);
      assert.equal((await health(deviceDB, earlier()))[0]?.fault, null);
      assert.equal((await health(db, time))[0]?.fault, "unconfirmed");
      assert.equal((await deviceDB`select from mail.review_completion`).length, 0);
      f.failEvents = false;
      f.items = [];
      time += 2000;
      assert.equal(await jobs.poll(), true);
    } finally {
      await deviceDB.end();
    }
    // Reset the previous simulated cancellation throttle before rewinding the clock.
    await root`update mail.stream set dispatch_after=0 where family='identity'`;
    // The producer may already have forgotten a lost acceptance. Neither
    // replay nor creation of a fresh cancellation barrier can resolve it.
    assert.equal((await request({ ...issue, email: "horizon@example.invalid" })).status, 200);
    time = await databaseTime(root);
    f.lost = true;
    assert.equal(await jobs.deliver(), true);
    const [aged] =
      await db`select key from mail.job where problem='unconfirmed' and receipt is null`;
    assert.ok(aged && f.receipts.delete(aged.key));
    const cancels = countCancels();
    time += 33 * day;
    assert.equal(await jobs.deliver(), true);
    assert.equal(f.history.at(-1), "submissions/lookup");
    const [unresolved] =
      await db`select stop,done,problem,sealed from mail.job where key=${aged.key}`;
    assert.ok(
      unresolved?.stop &&
        !unresolved.done &&
        !unresolved.sealed &&
        unresolved.problem === "missing",
    );
    assert.equal(countCancels(), cancels);
    assert.equal(f.requests.size, 5);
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
    await quotaWindow();

    // An older proof may improve timestamps without replacing a newer complaint.
    await root`update mail.job set evidence_due=case when message=${m.id} then 0 end where family='identity'`;
    const delivery = client.delivery;
    const reads: string[] = [];
    polled = false;
    client.delivery = async (id) => {
      reads.push(id);
      const original = await delivery(id);
      f.items = [
        {
          ...event,
          eventId: "evt_latecomplaint001",
          message: { ...delivered, state: "complained", revision: 4 },
        },
      ];
      await root`update mail.stream set retry=0 where family='identity'`;
      polled = await jobs.poll();
      return original;
    };
    try {
      assert.equal(await jobs.evidence(), true);
    } finally {
      client.delivery = delivery;
    }
    assert.deepEqual(reads, [m.id]);
    assert.equal(polled, true);
    const [newest] =
      await db`select current_view,evidence_pending,evidence_due,evidence_fault from mail.job where message=${m.id}`;
    assert.ok(newest && newest.current_view.state === "complained" && !newest.evidence_pending);
    assert.equal(newest.evidence_fault, null);
    assert.equal(String(newest.evidence_due), "0");
    f.messages.set(m.id, { ...delivered, state: "complained", revision: 4 });
    assert.equal(await jobs.evidence(), true);
    const [conflict] =
      await db`select evidence_pending,evidence_fault from mail.job join mail.review using(family,event)
      where message=${m.id} and reason='conflict'`;
    assert.ok(conflict?.evidence_pending && !conflict.evidence_fault);
    f.deliveries.delete(m.id);
    time += 6000;
    assert.equal(await jobs.evidence(), true);
    assert.equal(
      (await db`select evidence_pending from mail.job where message=${m.id}`)[0]?.evidence_pending,
      false,
    );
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
    for (const during of ["before", "after", "cleared", "language"]) {
      await root`update identity.member set sharing='clear' where scope=${scope}`;
      l.advance(6000);
      let reads = 0;
      let changedLanguage = false;
      await deliverOne({
        ...s,
        notice: async (scope, key) => {
          if (++reads !== 2) return service.notice(scope, key);
          if (during === "language") {
            const prior = await service.notice(scope, key);
            if (!prior) return prior;
            changedLanguage = true;
            return {
              ...prior,
              language: prior.language === "en" ? ("tr" as const) : ("en" as const),
            };
          }
          const prior = during === "after" ? await service.notice(scope, key) : undefined;
          await root`update identity.member set sharing='verify' where scope=${scope}`;
          const result = prior ?? (await service.notice(scope, key));
          if (during === "cleared")
            await root`update identity.member set sharing='clear' where scope=${scope}`;
          return result;
        },
      });
      assert.equal(reads, 2);
      assert.equal(changedLanguage, during === "language");
      assert.equal(f.requests.size, 0);
      const [held] = await db`select done,problem from mail.job`;
      assert.ok(held && !held.done && held.problem === null);
    }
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
async function checkCancellation(
  { root, connect }: Setup,
  scope: string,
  f: ReturnType<typeof sink>["fixture"],
  evidence: () => Promise<boolean>,
) {
  const [message] = f.messages.values();
  assert(message && message.state === "cancelled");
  const id = message.id;
  const check = async () => {
    await root`update mail.job set evidence_due=0 where message=${id}`;
    assert.equal(await evidence(), true);
  };
  f.deliveries.set(id, { id, state: "unknown", cancellationRequested: true });
  await check();
  const [conflict] =
    await root`select evidence_pending,evidence_fault from mail.job join mail.review using(family,event)
    where message=${id} and reason='conflict'`;
  assert.ok(conflict?.evidence_pending && !conflict.evidence_fault);
  f.failStatus = true;
  // A subsequent proof agrees with the stale view, but status is still offline.
  f.deliveries.delete(id);
  await check();
  const account = connect("p_identity");
  const staff = connect("p_staff");
  try {
    await root`insert into workforce.session values('proof-owner','owner','proof-fixture',now()+interval '1 hour',now(),now())`;
    const [personal] = await account`select mail.summary('resumed-web',${scope}) as items`;
    const [all] = await staff`select mail.summary('proof-owner',null) as items`;
    for (const row of [personal, all])
      assert(
        mailRows
          .parse(row?.items)
          .some((r) => r.family === "billing" && r.cancelling && r.state === "unknown"),
      );
    f.failStatus = false;
    await check();
    const [updated] = await account`select mail.summary('resumed-web',${scope}) as items`;
    assert.deepEqual(mailRows.parse(updated?.items), [
      { family: "billing", state: "cancelled", count: 1, cancelling: false },
    ]);
  } finally {
    await root`delete from workforce.session where id='proof-owner'`;
    await Promise.all([account.end(), staff.end()]);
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
    await checkCancellation(setup, scope, f, mailJobs(s).evidence);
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
    assert.equal(
      (await db`select problem from mail.job where purpose='device-connected'`)[0]?.problem,
      null,
    );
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
async function assertMailCounts(
  { root, connect }: Pick<Setup, "connect" | "root">,
  pending: boolean,
) {
  const staff = connect("p_staff");
  try {
    await root`insert into workforce.session values('proof-owner','owner','proof-fixture',now()+interval '1 hour',now(),now())`;
    const [result] = await staff`select mail.summary('proof-owner',null) as items`;
    const rows = mailRows.parse(result?.items).filter((row) => row.family === "identity");
    assert(rows.some((row) => row.state === "unknown" && (!pending || row.cancelling)));
    if (!pending)
      assert(!rows.some((row) => row.state === "delivered" || row.state === "provider"));
  } finally {
    await root`delete from workforce.session where id='proof-owner'`;
    await staff.end();
  }
}
async function concurrentConflict(
  root: Setup["root"],
  worker: Parameters<typeof deliverOne>[0],
  id: string,
) {
  const { db, clock, client } = worker;
  const prior = await client.status(id);
  // Simulate an operator retry. A newer queue event contradicts the
  // retained delivery proof while the cancellation response is in flight.
  await root`update mail.job set due=case when message=${id} then 0 else ${Number.MAX_SAFE_INTEGER}::bigint end,
    problem=case when message=${id} then null else problem end where family='identity'`;
  const reader = {
    ...client,
    events: async () => ({
      nextCursor: "next_conflict_cursor",
      items: [
        {
          eventId: "evt_conflictduringstop",
          kind: "dispatch" as const,
          recordedAt: prior.updatedAt,
          message: { ...prior, revision: prior.revision + 1, state: "retry_wait" as const },
        },
      ],
    }),
  };
  let applied = false;
  const delayed = {
    ...client,
    cancel: async () => {
      applied = await poll(db, reader, clock);
      throw new MailFault("late");
    },
  };
  assert.equal(await deliverOne({ ...worker, client: delayed }, true), true);
  assert.equal(applied, true);
  const [job] = await db`select due,problem,lease,current_view from mail.job where message=${id}`;
  assert.ok(job);
  assert.equal(job.current_view.state, "retry_wait");
  assert.equal(job.lease, null);
  assert.equal(job.problem, "conflict");
  assert.equal(Number(job.due), Number.MAX_SAFE_INTEGER);
  assert.equal(await deliverOne(worker, true), false);
}
export async function afterMailRestore({ connect, root }: Pick<Setup, "connect" | "root">) {
  const streams = await root`select family from mail.stream where phase='scan' and generation>1
    and fault='restore' and cursor_token is null and last_page is null
    and case when family='device' then retry>extract(epoch from now())*1000 else retry=0 end
    and reader is null and reader_until=0 and cardinality(recent_cursors)=0
    and evidence_reader is null and evidence_until=0 and feed_lag_ms is null order by family`;
  assert.deepEqual(
    streams.map((row) => row.family),
    ["billing", "device", "identity"],
  );
  const stale = await root`select from mail.job where lease is not null or until_ms<>0
    or current_view is not null or scan<>(message is not null or attempts>0)
    or (family='identity' and (not stop or sealed is not null))`;
  assert.equal(stale.length, 0);
  const db = connect("p_mail_identity");
  let now = (await databaseTime(root)) + 60000;
  const clock = () => now;
  const { client, fixture: f } = sink("identity", clock);
  try {
    assert.equal((await db`select from mail.job where sealed is not null`).length, 0);
    const [j] =
      await db`select receipt from mail.job where purpose='sign-in' and delivered_at is not null`;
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
      await db`select key,deadline,language,attempts from mail.job j where attempts>0 and receipt is null and language='tr'
        and not exists(select from mail.review r where r.family=j.family and r.event=j.event)`;
    const [complaint] = await db`select data from mail.event where pending`;
    assert.ok(lost && complaint);
    assert.equal(lost.attempts, 1);
    // Even an early custodian reopen cannot turn a missing receipt into
    // pre-acceptance cancellation. The key still needs reconciliation.
    await root`update mail.stream set phase='open' where family='identity'`;
    await root`update mail.job set due=${Number.MAX_SAFE_INTEGER} where family='identity' and key<>${lost.key}`;
    const worker = { db, clock, client, protection: vault(randomBytes(32)) };
    const lookup = client.lookup;
    client.lookup = async () => {
      throw new MailFault("retry", 12000);
    };
    try {
      assert.equal(await deliverOne(worker, true), true);
    } finally {
      client.lookup = lookup;
    }
    await root`update mail.job set due=0 where key=${lost.key}`;
    assert.equal(await deliverOne(worker, true), false);
    now += 13000;
    assert.equal(await deliverOne(worker, true), true);
    const [unconfirmed] =
      await db`select done,problem from mail.job join mail.review using(family,event)
      where key=${lost.key} and reason='unconfirmed'`;
    assert.ok(unconfirmed && !unconfirmed.done && unconfirmed.problem === "unconfirmed");
    assert(!f.history.includes("submissions/cancel"));
    await root`update mail.stream set phase='scan' where family='identity'`;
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
    const [resolved] =
      await db`select message,receipt from mail.job join mail.review_completion using(family,event)
      where reason='unknown'`;
    assert.ok(resolved);
    const unknown = {
      id: resolved.message,
      state: "unknown" as const,
      revision: 5,
      acceptedAt: resolved.receipt.acceptedAt,
      expiresAt: resolved.receipt.expiresAt,
      updatedAt: resolved.receipt.acceptedAt,
    };
    f.messages.set(resolved.message, unknown);
    const [barrier] =
      await db`select key from mail.job where done and cancel_started and message is null`;
    assert.ok(barrier);
    client.lookup = async (key, expected) =>
      key === barrier.key ? { cancelled: true } : lookup(key, expected);
    const tracked = (await db`select from mail.job where scan`).length;
    assert.equal(tracked, 7);
    for (let i = 0; i < tracked; i++) assert.equal(await poll(db, client, clock), true);
    client.lookup = lookup;
    const [held] =
      await db`select done,stop,due,problem from mail.job join mail.review using(family,event)
      where key=${barrier.key} and reason='unconfirmed'`;
    assert.ok(held?.stop && !held.done);
    assert.equal(held.problem, "unconfirmed");
    assert.equal(Number(held.due), Number.MAX_SAFE_INTEGER);
    // Status has the same revision as the overlap event. The internal
    // completion still applies to the business effect in this generation.
    const overlap = { ...complaint.data, eventId: "evt_replayedunknown1", message: unknown };
    f.items = [overlap, overlap];
    assert.equal(await poll(db, client, clock), true);
    f.items = [];
    assert.equal(await poll(db, client, clock), true);
    assert.equal((await health(db, now))[0]?.unmatched, 0);
    assert.equal((await db`select from mail.review where reason='complained'`).length, 2);
    const [recovered] = await db`select current_view,attempts from mail.job where key=${lost.key}`;
    assert.ok(recovered);
    assert.equal(recovered.current_view.state, "queued");
    assert.equal(recovered.attempts, 1);
    assert(!f.history.includes("messages"));
    assert.equal((await db`select from mail.review where reason='missing'`).length, 3);
    assert.equal((await db`select from mail.review where reason='unknown'`).length, 1);
    assert.equal((await db`select from mail.review_completion where reason='unknown'`).length, 1);
    assert.equal((await db`select from mail.review where reason='late'`).length, 1);
    const [reviews] = await health(db, now);
    assert.equal(reviews?.pending_reviews, reviews?.reviews - 1);
    const [parked] = await db`select current_view,due,problem from mail.job where message=${id}`;
    assert.ok(parked);
    assert.equal(parked.current_view.revision, 1);
    assert.equal(parked.problem, "conflict");
    assert.equal(Number(parked.due), Number.MAX_SAFE_INTEGER);
    await assertMailCounts({ root, connect }, false);
    assert.equal(
      (
        await db`select from mail.review r join mail.job j using(family,event)
      where r.reason='conflict' and j.message=${id}`
      ).length,
      1,
    );
    const [stream] =
      await root`select phase,generation,dispatch_after from mail.stream where family='identity'`;
    assert(Number(stream?.dispatch_after) > now + day);
    assert.equal(stream?.phase, "review");
    assert.ok(stream.generation > 1);
    assert.equal(f.requests.size, 0);
    // Hold a real page request across a second fence. Its old lease must
    // not advance the replacement generation or publish its cursor.
    await root`update mail.stream set phase='overlap',retry=0 where family='identity'`;
    await concurrentConflict(root, worker, id);
    const events = client.events;
    let fenced = false;
    client.events = async (after) => {
      const page = await events(after);
      await root.unsafe(readFileSync("packages/database/restore-access.sql", "utf8")).simple();
      fenced = true;
      return page;
    };
    assert.equal(await poll(db, client, clock), false);
    assert.equal(fenced, true);
    const [replacement] = await db`select phase,cursor_token,generation from mail.stream`;
    assert.ok(replacement);
    assert.equal(replacement.generation, stream.generation + 1);
    assert.equal(replacement.phase, "scan");
    assert.equal(replacement.cursor_token, null);
    assert.equal(
      (await root`select from mail.stream where family='device' and retry>${now}`).length,
      1,
    );
  } finally {
    await db.end();
  }
}
export async function mailSuite(setup: Setup) {
  await restChecks();
  await codes(setup);
  await commerce(setup);
  await resumed(setup);
  for (const outcome of ["paid", "declined", "renewal"] as const)
    await billingOutcomes(setup, outcome);
  await devices(setup);
  // A backup may include live readers, or only a stale cursor and lag sample.
  const future = (await databaseTime(setup.root)) + day;
  await setup.root`update mail.stream set reader=gen_random_uuid(),reader_until=${future} where family='identity'`;
  await setup.root`update mail.stream set evidence_reader=gen_random_uuid(),evidence_until=${future} where family='billing'`;
  await setup.root`update mail.stream set recent_cursors='{previous}',feed_lag_ms=1200,fault='retry',retry=${future} where family='device'`;
  console.log("HodeConnect v2 outbox, authority, retry, receipt and event checks passed");
}
