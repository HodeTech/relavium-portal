import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import postgres from "postgres";
import { customer } from "../../apps/api/src/access/accounts.ts";
import { portal } from "../../apps/api/src/access/auth.ts";
import { endpoint } from "../../apps/api/src/access/common.ts";
import { vault } from "../../apps/api/src/mail/content.ts";
import { poll } from "../../apps/api/src/mail/inbox.ts";
import { deliverOne, evidenceOne } from "../../apps/api/src/mail/worker.ts";
import { privateDirectory } from "../environment.ts";

// The Portal writer is a separate cluster with only a private Unix socket.
// Use the actual account endpoint and the same restricted roles as the ledger suite.
export async function identityDelivery(t, socket, peer) {
  privateDirectory(socket, process.getuid());
  const connect = (username) => {
    const db = postgres({ host: socket, database: "postgres", username, onnotice() {} });
    t.after(() => db.end());
    return db;
  };
  const pilot = connect("pilot");
  const migrations = new URL("../../packages/database/migrations/", import.meta.url);
  for (const name of readdirSync(migrations).sort())
    await pilot.unsafe(readFileSync(new URL(name, migrations), "utf8")).simple();
  await pilot`update mail.stream set enabled=true where family='identity'`;
  const { client, route, mailbox } = peer;
  const protection = vault(randomBytes(32));
  const api = endpoint(
    {
      database: connect("p_identity"),
      identify: () => null,
      capture: () => assert.fail("Unexpected capture"),
      codeProtection: {
        route,
        vault: protection,
        authoritySecret: randomBytes(32).toString("base64url"),
      },
    },
    portal,
    customer,
  );
  const issue = {
    action: "send",
    email: "worker@example.invalid",
    language: "tr",
    recovery: false,
  };
  const account = (body) =>
    api.request(portal, {
      method: "POST",
      headers: { "content-type": "application/json", origin: portal },
      body: JSON.stringify(body),
    });
  assert.equal((await account(issue)).status, 200);
  const db = connect("p_mail_identity");
  const jobs = await db`select event,sealed,attempts from mail.job where purpose='sign-in'`;
  assert.equal(jobs.length, 1);
  assert.equal(jobs[0].attempts, 0);
  const frozen = JSON.parse(protection.open(jobs[0].event, jobs[0].sealed));
  assert.deepEqual(frozen.classification, { key: "sign-in", version: "1" });
  assert.equal(frozen.content.locale, issue.language);

  let now = Date.now();
  const clock = () => now;
  const worker = { db, client, clock, protection };
  peer.lost.add("/v2/messages");
  assert.equal(await deliverOne(worker), true);
  assert.equal(peer.lost.size, 0);
  assert.equal((await db`select problem from mail.job`)[0].problem, "unconfirmed");
  assert.equal(await peer.deliver(), true);
  assert.equal(mailbox.length, 1);
  const [mail] = mailbox;
  assert.ok(mail.to.address === issue.email && mail.from.address === route.sender.address);
  assert.ok(mail.text === frozen.content.text && mail.subject === frozen.content.subject);
  assert.ok(!mail.replyTo && !mail.visible && !mail.version2.unsubscribe && !mail.html);
  const otp = mail.text.match(/\b\d{6}\b/)?.[0];
  assert.ok(otp && !mail.subject.includes(otp));

  // Let the entire page arrive before lookup joins the receipt to the intent.
  assert.equal(await poll(db, client, clock), true);
  assert.equal(
    (await db`select from mail.event where pending and data->'message'->>'state'='delivered'`)
      .length,
    1,
  );
  now += 6000;
  assert.equal(await deliverOne(worker), true);
  const [job] = await db`select done,attempts,receipt,sealed,message,current_view from mail.job`;
  assert.ok(job.done && !job.sealed && job.attempts === 1);
  assert.equal(job.receipt.recipients[0].state, "queued");
  assert.equal(job.current_view.state, "delivered");
  assert.equal(job.message, job.current_view.id);
  assert.equal((await db`select from mail.event where pending`).length, 0);
  assert.equal(await evidenceOne(worker), true);
  const [proof] = await db`select delivered_at,provider_accepted_at from mail.job`;
  assert.ok(proof.delivered_at && !proof.provider_accepted_at);
  // HodeConnect's sink supplies delivery first. A later acceptance timestamp
  // must still join the finished job without a new revision or a second send.
  const acceptedAt = new Date(proof.delivered_at.getTime() - 3);
  const firstDelivery = new Date(proof.delivered_at.getTime() - 1);
  assert.ok(await peer.confirm(mail, firstDelivery.toISOString(), "delivered"));
  assert.ok(await peer.confirm(mail, acceptedAt.toISOString()));
  now += 6000;
  assert.equal(await evidenceOne(worker), true);
  const [complete] = await db`select current_view,provider_accepted_at,delivered_at from mail.job`;
  assert.deepEqual(complete.current_view, job.current_view);
  assert.deepEqual(complete.provider_accepted_at, acceptedAt);
  assert.deepEqual(complete.delivered_at, firstDelivery);
  assert.equal(await evidenceOne(worker), false);
  assert.equal((await account({ ...issue, action: "verify", otp })).status, 200);
  now += 6000;
  assert.equal(await deliverOne(worker), false);
  assert.equal(await peer.deliver(), false);
  // A correction arriving after both fields are present may have no event.
  const corrected = new Date(firstDelivery.getTime() - 1);
  assert.ok(await peer.confirm(mail, corrected.toISOString(), "delivered"));
  now += 3600000;
  assert.equal(await evidenceOne(worker), true);
  const [later] = await db`select current_view,delivered_at from mail.job`;
  assert.deepEqual(later.current_view, job.current_view);
  assert.deepEqual(later.delivered_at, corrected);
  assert.equal(await evidenceOne(worker), false);
  assert.equal(peer.posts(), 1);
  assert.equal(mailbox.length, 1);
}
