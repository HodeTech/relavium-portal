import assert from "node:assert/strict";
import { randomUUID, X509Certificate } from "node:crypto";
import { once } from "node:events";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { pathToFileURL } from "node:url";
import * as copy from "../../apps/api/src/mail/content.ts";
import { rest } from "../../apps/api/src/mail/rest.ts";
import { laboratory } from "../../apps/api/src/mail/transport.ts";
import { routes } from "./hodeconnect.ts";
import { identityDelivery } from "./hodeconnect-job.mjs";

// The producer launcher supplies only disposable, role-specific PostgreSQL URLs.
const load = (path) => import(pathToFileURL(join(process.cwd(), "dist", path)));
const rights = ["messages.write", "messages.read", "messages.cancel", "events.read"];
function database(url, role) {
  const db = new URL(url);
  assert.ok(
    db.protocol === "postgres:" &&
      db.hostname === "127.0.0.1" &&
      db.port &&
      db.username === role &&
      db.pathname === "/postgres" &&
      !db.search &&
      !db.hash,
  );
  const { Pool } = createRequire(join(process.cwd(), "package.json"))("pg");
  const pool = new Pool({ connectionString: db.href });
  after(() => pool.end());
  return pool;
}

async function application(route, apiStore, senderStore) {
  const { digest, registry, randomToken, scope } = await load("src/access/registry.js");
  const { server } = await load("src/api/http.js");
  const { certificates } = await load("scripts/explorer/certificates.js");
  const { dispatch } = await load("src/delivery/worker.js");
  const { Sink } = await load("src/delivery/sink.js");
  const dir = mkdtempSync(join(tmpdir(), "portal-mtls-"));
  after(() => rmSync(dir, { recursive: true, force: true }));
  certificates(dir);
  const file = (name) => readFileSync(join(dir, name));
  const tls = { ca: file("ca.pem"), cert: file("client.pem"), key: file("client-key.pem") };
  const validUntil = Date.now() + 1200000;
  const tokens = Object.fromEntries(rights.map((right) => [right, randomToken()]));
  const restricted = randomToken();
  const { sender, family } = route;
  const reply = "unused@example.invalid";
  const credential = (right, token) => ({
    apiVersion: 2,
    sha256: digest(token),
    scopes: [right],
    expiresAt: new Date(validUntil).toISOString(),
  });
  const [app] = registry([
    {
      organization: "hodetech",
      project: "relavium",
      app: `portal-${family}`,
      environment: "development",
      enabled: true,
      route: { type: "sink", oneClickOrigins: ["https://unused.invalid"] },
      from: { alerts: sender.address },
      support: reply,
      messaging: {
        revision: 1,
        managed: true,
        copies: false,
        schedule: false,
        // Identity must work without a default lifetime. Portal always sends its own deadline.
        ...(family === "identity" ? {} : { validitySeconds: 300 }),
        classifications: Object.values(route.classifications),
        defaultProfile: "alternate",
        senders: [
          { ...sender, profile: "alternate", transport: "alerts" },
          { ...sender, transport: "alerts", reply: { unused: reply } },
        ],
      },
      workload: new X509Certificate(tls.cert).fingerprint256.replaceAll(":", "").toLowerCase(),
      credentials: [
        ...rights.map((right) => credential(right, tokens[right])),
        { ...credential("messages.write", restricted), profiles: ["alternate"] },
      ],
    },
  ]);
  assert.equal(scope(app), route.scope);
  await senderStore.ready(app);
  const api = server([app], apiStore, undefined, dir);
  after(async () => {
    if (!api.listening) return;
    const closed = once(api, "close");
    api.close();
    api.closeAllConnections();
    await closed;
  });
  api.listen(0, "127.0.0.1");
  await once(api, "listening");
  const port = api.address().port;
  const send = laboratory({ ...tls, port, scope: route.scope });
  const lost = new Set();
  let posts = 0;
  async function exchange(req) {
    const path = new URL(req.url).pathname;
    if (path === "/v2/messages") posts++;
    const response = await send(req);
    // Interrupt only after the actual producer has durably committed success.
    if (response.ok && lost.delete(path)) {
      await response.body.cancel();
      throw new Error("Simulated lost response");
    }
    return response;
  }
  function connect(writer = tokens["messages.write"], target = route, transport = exchange) {
    const peers = Object.fromEntries(
      rights.map((right) => [
        right,
        {
          token: right === "messages.write" ? writer : tokens[right],
          validUntil,
          exchange: transport,
        },
      ]),
    );
    return rest(target, peers, Date.now);
  }
  const mailbox = [];
  class Mailbox extends Sink {
    async sendOnce(mail, ...args) {
      const result = await super.sendOnce(mail, ...args);
      mailbox.push({ ...mail, receiptId: result.receiptId });
      return result;
    }
  }
  const sink = new Mailbox();
  return {
    app,
    route,
    port,
    client: connect(),
    limited: connect(restricted),
    misdirected: (target, destination = port) =>
      connect(undefined, target, laboratory({ ...tls, port: destination, scope: target.scope })),
    confirm: (mail, occurredAt, kind = "accepted") =>
      senderStore.feedback(app, {
        kind,
        occurredAt,
        receiptId: mail.receiptId,
        attemptId: mail.attemptId,
        destination: mail.to.address,
        eventKey: randomUUID(),
      }),
    mailbox,
    lost,
    posts: () => posts,
    deliver: () => dispatch(senderStore, app, sink),
  };
}

function samples(route, language, deadline) {
  const to = "reader@example.invalid";
  if (route.family === "identity")
    return ["sign-in", "recovery"].map((purpose) =>
      copy.codeText({ purpose, language, to, code: "012345", validMinutes: 5 }, deadline, route),
    );
  if (route.family === "device")
    return [true, false].map((connected) =>
      copy.deviceText(
        { email: to, label: "Local CLI", device: randomUUID() },
        connected,
        language,
        deadline,
        route,
      ),
    );
  return ["receipt", "recharge-paid", "recharge-failed", "renewal-failed", "renewal-reminder"].map(
    (purpose) => {
      const paid = purpose === "receipt" || purpose === "recharge-paid";
      const page = purpose === "renewal-reminder" ? "subscription" : "billing";
      const fragment = paid ? `receipt=${randomUUID()}` : page;
      const link = `https://portal.invalid/account#${fragment}`;
      return copy.billingText(
        to,
        {
          purpose,
          language,
          link,
          renewal: { plan: "Max", date: deadline + 86400000, totalUSD: 20001 },
        },
        deadline,
        route,
      );
    },
  );
}

async function familyChecks({ client, route, limited }, expected) {
  const { sender } = route;
  for (const right of rights) await client.discover(right);
  await assert.rejects(limited.discover("messages.write"), { kind: "configuration" });
  const examples = {
    en: samples(route, "en", expected.deadline),
    tr: samples(route, "tr", expected.deadline),
  };
  for (const [language, messages] of Object.entries(examples)) {
    for (const example of messages) {
      const envelope = JSON.parse(example);
      const { content } = envelope;
      assert.deepEqual(Object.keys(envelope).sort(), [
        "classification",
        "content",
        "expiresAt",
        "sender",
        "to",
      ]);
      assert.ok(envelope.to.length === 1 && envelope.to[0].address === "reader@example.invalid");
      assert.ok(
        envelope.sender.profile === sender.profile && envelope.sender.address === sender.address,
      );
      assert.equal(envelope.expiresAt, copy.stamp(expected.deadline));
      assert.equal(content.locale, language);
      if (route.family === "identity")
        assert.ok(content.text.includes("012345") && !content.subject.includes("012345"));
      await client.validate(example, { language, deadline: expected.deadline });
    }
  }
  const [body, changed] = examples.tr;
  const legacy = JSON.parse(body);
  delete legacy.classification;
  await client.validate(JSON.stringify(legacy), expected);
  const key = randomUUID();
  await assert.rejects(client.lookup(key, expected), { kind: "missing" });
  const receipt = await client.submit(key, body, expected);
  assert.equal(receipt.selection.senderProfile, sender.profile);
  assert.deepEqual(await client.submit(key, body, expected), receipt);
  await assert.rejects(client.submit(key, changed, expected), { kind: "conflict" });
  assert.deepEqual(await client.lookup(key, expected), receipt);
  const id = receipt.recipients[0].messageId;
  assert.equal((await client.status(id)).state, "queued");
  assert.deepEqual(await client.delivery(id), {
    id,
    state: "queued",
    cancellationRequested: false,
  });
  assert.equal((await client.cancel(key)).results[0].id, id);
  assert.equal((await client.status(id)).state, "cancelled");
  const events = await client.events();
  assert.ok(events.items.some((e) => e.message.id === id && e.message.state === "cancelled"));
  assert.equal((await client.events(events.nextCursor)).items.length, 0);
  const denied = randomUUID();
  assert.deepEqual(await client.cancel(denied), { cancelled: true });
  await assert.rejects(client.submit(denied, body, expected), { kind: "blocked" });
}

// Invoked only inside the synthetic producer harness. No producer role enters the Portal worker.
export async function pair(lab, socket) {
  const { Vault } = await load("src/access/vault.js");
  const { Store } = await load("src/storage/store.js");
  const { control } = await load("src/access/control.js");
  const { applyRules } = await load("src/staff/usage.js");
  const vault = new Vault(Buffer.from(lab.HC_MASTER, "base64url"));
  const pool = database(lab.HC_DB, "hodeconnect");
  const admin = database(lab.HC_CONTROL_DB, "hm_operator");
  const api = new Store(database(lab.HC_API_DB, "hm_api"), vault);
  const store = new Store(pool, vault);
  const identity = await application(routes.identity, api, store);
  const device = await application(routes.device, api, store);
  const billing = await application(routes.billing, api, store);
  test("Identity worker reconciles one mailbox delivery after a lost 202 and early events", async (t) => {
    await identityDelivery(t, socket, identity);
    assert.equal(identity.mailbox.length, 1);
  });
  test("Discovery refuses the wrong scope and an unrelated mTLS peer", async () => {
    await assert.rejects(identity.misdirected(device.route).discover("messages.write"), {
      kind: "configuration",
    });
    await assert.rejects(
      identity.misdirected(identity.route, device.port).discover("messages.read"),
      {
        kind: "unconfirmed",
      },
    );
  });
  const expectation = () => ({ language: "tr", deadline: Date.now() + 120000 });
  for (const peer of [identity, device, billing]) {
    test(`Portal → HodeConnect REST v2 · ${peer.route.family}`, async () => {
      await familyChecks(peer, expectation());
    });
  }

  test("A shared key is independent across scopes through a pause and a lost cancellation", async () => {
    const expected = expectation();
    const prior = identity.mailbox.length;
    const key = randomUUID();
    const [body] = samples(identity.route, "tr", expected.deadline);
    const [notice] = samples(device.route, "tr", expected.deadline);
    const before = (await device.client.events()).nextCursor;
    const [a, b] = await Promise.all([
      identity.client.submit(key, body, expected),
      device.client.submit(key, notice, expected),
    ]);
    assert.notEqual(a.id, b.id);
    const id = a.recipients[0].messageId;
    const other = b.recipients[0].messageId;
    await assert.rejects(device.client.status(id), { kind: "missing" });
    await assert.rejects(device.client.delivery(id), { kind: "missing" });
    await control(admin, [identity.app], ["pause", identity.route.scope, "0", "LAB-150"]);
    await assert.rejects(identity.client.validate(body, expected), { kind: "retry", wait: 30000 });
    await assert.rejects(identity.client.submit(randomUUID(), body, expected), {
      kind: "retry",
      wait: 30000,
    });
    assert.deepEqual(await identity.client.lookup(key, expected), a);
    identity.lost.add("/v2/submissions/cancel");
    await assert.rejects(identity.client.cancel(key), { kind: "unconfirmed" });
    assert.equal(identity.lost.size, 0);
    const cancelled = await identity.client.cancel(key);
    assert.equal(cancelled.results[0].id, id);
    assert.equal(cancelled.results[0].state, "cancelled");
    const next = randomUUID();
    await device.client.submit(next, notice, expected);
    await device.client.cancel(next);
    assert.equal(await device.deliver(), true);
    assert.equal(await device.deliver(), false);
    assert.equal(device.mailbox.length, 1);
    assert.equal((await device.client.delivery(other)).state, "delivered");
    await control(admin, [identity.app], ["resume", identity.route.scope, "1", "LAB-151"]);
    assert.equal(await identity.deliver(), false);
    assert.equal(identity.mailbox.length, prior);

    const later = (days) => new Store(pool, vault, () => Date.now() + days * 86400000);
    assert.ok((await later(8).sweep(device.app)).events > 0);
    await assert.rejects(device.client.events(before), { kind: "expired" });
    assert.equal((await device.client.status(other)).state, "delivered");
    assert.deepEqual(await device.client.lookup(key, expected), b);
    assert.equal((await device.client.events()).items.length, 0);
    assert.ok((await later(33).sweep(device.app)).messages > 0);
    await assert.rejects(device.client.lookup(key, expected), { kind: "missing" });
    assert.equal(device.mailbox.length, 1);
  });

  test("Quota revisions, cancellation during dispatch and late proof at unchanged status revision", async () => {
    const expected = expectation();
    const { app, client, route } = billing;
    const [body] = samples(route, "tr", expected.deadline);
    const rule = {
      id: "limit",
      measure: "accepted",
      direct: true,
      period: { seconds: 3600 },
      limit: 1,
    };
    for (const [revision, mode] of ["warn", "enforce", "off"].entries()) {
      await applyRules(
        admin,
        route.scope,
        "review",
        revision,
        mode === "off" ? [] : [{ ...rule, mode }],
      );
      const caps = await client.discover("messages.write");
      assert.deepEqual(caps.quota, { revision: revision + 1, mode });
      if (mode === "warn") {
        const warning = await client.submit(randomUUID(), body, expected);
        const cancelled = await client.cancelMessage(warning.recipients[0].messageId);
        assert.equal(cancelled.state, "cancelled");
      } else if (mode === "enforce") {
        await assert.rejects(
          client.submit(randomUUID(), body, expected),
          (e) => e.kind === "retry" && e.wait > 0,
        );
      }
    }
    const accepted = await client.submit(randomUUID(), body, expected);
    const id = accepted.recipients[0].messageId;
    const job = await store.claim(app);
    assert.ok(job);
    await assert.rejects(client.cancelMessage(id), { kind: "late" });
    assert.deepEqual(await client.delivery(id), {
      id,
      state: "dispatching",
      cancellationRequested: true,
    });
    const receiptId = randomUUID();
    await store.settle(app, job, { outcome: "accepted", receiptId });
    const proof = (kind, occurredAt) =>
      store.feedback(app, {
        kind,
        occurredAt,
        receiptId,
        destination: job.to.address,
        attemptId: job.attemptId,
        eventKey: randomUUID(),
      });
    const deliveredAt = new Date().toISOString();
    const providerAcceptedAt = new Date(Date.parse(deliveredAt) - 10).toISOString();
    assert.ok(await proof("delivered", deliveredAt));
    const status = await client.status(id);
    assert.deepEqual(await client.delivery(id), {
      id,
      state: "delivered",
      cancellationRequested: true,
      deliveredAt,
    });
    assert.ok(await proof("accepted", providerAcceptedAt));
    assert.deepEqual(await client.status(id), status);
    assert.deepEqual(await client.delivery(id), {
      id,
      state: "delivered",
      cancellationRequested: true,
      providerAcceptedAt,
      deliveredAt,
    });
    assert.equal(await billing.deliver(), false);
  });
}
