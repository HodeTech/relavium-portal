import assert from "node:assert/strict";
import { randomUUID, X509Certificate } from "node:crypto";
import { once } from "node:events";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { request } from "node:https";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";

// Invoked only inside the synthetic producer harness, with a fresh database and local CA.
export async function pair({ rest, copy }, lab) {
  const db = new URL(lab.HC_DB);
  assert.equal(db.protocol, "postgres:");
  assert.equal(db.hostname, "127.0.0.1");
  assert.ok(
    db.port &&
      db.username === "hodeconnect" &&
      db.pathname === "/postgres" &&
      !db.search &&
      !db.hash,
  );
  const load = (path) => import(pathToFileURL(join(process.cwd(), "dist", path)));
  const { Pool } = createRequire(join(process.cwd(), "package.json"))("pg");
  const { digest, registry, randomToken } = await load("src/access/registry.js");
  const { Vault } = await load("src/access/vault.js");
  const { Store } = await load("src/storage/store.js");
  const { server } = await load("src/api/http.js");
  const { certificates } = await load("scripts/explorer/certificates.js");
  for (const [family, sender] of Object.entries(copy.profiles)) {
    await test(`Portal → HodeConnect REST v2 · ${family}`, async (t) => {
      const dir = mkdtempSync(join(tmpdir(), "portal-mtls-"));
      let api, pool;
      t.after(async () => {
        try {
          if (api?.listening) {
            const closed = once(api, "close");
            api.close();
            api.closeAllConnections();
            await closed;
          }
        } finally {
          try {
            await pool?.end();
          } finally {
            rmSync(dir, { recursive: true, force: true });
          }
        }
      });
      certificates(dir);
      const file = (name) => readFileSync(join(dir, name));
      const tls = { ca: file("ca.pem"), cert: file("client.pem"), key: file("client-key.pem") };
      const validUntil = Date.now() + 1200000;
      const rights = ["messages.write", "messages.read", "messages.cancel", "events.read"];
      const tokens = Object.fromEntries(rights.map((right) => [right, randomToken()]));
      const [app] = registry([
        {
          organization: "hodetech",
          project: "relavium",
          app: `portal-${family}`,
          environment: "development",
          enabled: true,
          route: { type: "sink" },
          from: { alerts: sender.address },
          messaging: {
            revision: 1,
            managed: false,
            copies: false,
            schedule: false,
            validitySeconds: 300,
            senders: [{ ...sender, transport: "alerts" }],
          },
          workload: new X509Certificate(tls.cert).fingerprint256.replaceAll(":", "").toLowerCase(),
          credentials: rights.map((right) => ({
            apiVersion: 2,
            sha256: digest(tokens[right]),
            scopes: [right],
            expiresAt: new Date(validUntil).toISOString(),
          })),
        },
      ]);
      pool = new Pool({ connectionString: db.href });
      const store = new Store(pool, new Vault(Buffer.from(lab.HC_MASTER, "base64url")));
      await store.ready(app);
      api = server([app], store, undefined, dir);
      api.listen(0, "127.0.0.1");
      await once(api, "listening");
      async function exchange(req) {
        const url = new URL(req.url);
        assert.equal(url.origin, "https://hodeconnect.invalid");
        const bytes = req.body ? await req.text() : undefined;
        return new Promise((resolve, reject) => {
          const client = request(
            {
              hostname: "127.0.0.1",
              port: api.address().port,
              ...tls,
              minVersion: "TLSv1.3",
              signal: req.signal,
              path: url.pathname + url.search,
              method: req.method,
              headers: Object.fromEntries(req.headers),
            },
            (res) => resolve(new Response(res, { status: res.statusCode, headers: res.headers })),
          );
          client.on("error", reject);
          client.end(bytes);
        });
      }
      const client = rest(
        family,
        Object.fromEntries(rights.map((r) => [r, { token: tokens[r], validUntil, exchange }])),
        Date.now,
      );
      for (const right of rights) await client.discover(right);
      const expected = { language: "tr", deadline: Date.now() + 120000 };
      const to = "reader@example.invalid";
      function samples(language) {
        const deadline = expected.deadline;
        if (family === "identity")
          return ["sign-in", "recovery"].map((purpose) =>
            copy.codeText({ purpose, language, to, code: "012345", validMinutes: 5 }, deadline),
          );
        if (family === "device")
          return [true, false].map((connected) =>
            copy.deviceText(
              { email: to, label: "Local CLI", device: randomUUID() },
              connected,
              language,
              deadline,
            ),
          );
        return [
          "receipt",
          "recharge-paid",
          "recharge-failed",
          "renewal-failed",
          "renewal-reminder",
        ].map((purpose) => {
          const paid = purpose === "receipt" || purpose === "recharge-paid";
          const fragment = paid
            ? `receipt=${randomUUID()}`
            : purpose === "renewal-reminder"
              ? "subscription"
              : "billing";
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
          );
        });
      }
      const examples = { en: samples("en"), tr: samples("tr") };
      for (const language of ["en", "tr"]) {
        for (const example of examples[language]) {
          const envelope = JSON.parse(example);
          const { content } = envelope;
          assert.deepEqual(envelope.to, [{ address: to }]);
          assert.deepEqual(envelope.sender, { profile: sender.profile, address: sender.address });
          assert.equal(envelope.expiresAt, copy.stamp(expected.deadline));
          assert.equal(content.locale, language);
          if (family === "identity")
            assert.ok(content.text.includes("012345") && !content.subject.includes("012345"));
          await client.validate(example, { language, deadline: expected.deadline });
        }
      }
      const [body] = examples.tr;
      const key = randomUUID();
      await assert.rejects(client.lookup(key, expected), { kind: "missing" });
      const receipt = await client.submit(key, body, expected);
      assert.deepEqual(await client.submit(key, body, expected), receipt);
      assert.deepEqual(await client.lookup(key, expected), receipt);
      const id = receipt.recipients[0].messageId;
      assert.equal((await client.status(id)).state, "queued");
      assert.equal((await client.cancel(key)).results[0].id, id);
      assert.equal((await client.status(id)).state, "cancelled");
      const events = await client.events();
      assert.ok(events.items.some((e) => e.message.id === id && e.message.state === "cancelled"));
      assert.equal((await client.events(events.nextCursor)).items.length, 0);
      const denied = randomUUID();
      assert.deepEqual(await client.cancel(denied), { cancelled: true });
      await assert.rejects(client.submit(denied, body, expected), { kind: "blocked" });
    });
  }
}
