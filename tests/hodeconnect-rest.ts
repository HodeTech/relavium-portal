import assert from "node:assert/strict";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { mailRoute, type Route } from "../apps/api/src/mail/config.ts";
import { billingText, codeText, deviceText, stamp, vault } from "../apps/api/src/mail/content.ts";
import { rest, timeout } from "../apps/api/src/mail/rest.ts";
import { routes, sink } from "./fixtures/hodeconnect.ts";

const now = Date.UTC(2030, 0, 1);
const deadline = now + 300000;
const expected = { deadline, language: "en", purpose: "sign-in" } as const;
const code = {
  language: "en",
  purpose: "sign-in",
  code: "012345",
  validMinutes: 5,
  to: "reader@example.invalid",
} as const;
const writer = "messages.write";
const configuration = { kind: "configuration" };
const invalid = { kind: "invalid" };

function configurationChecks() {
  const route = routes.identity;
  assert.equal(new Set(Object.values(routes).map((r) => r.scope)).size, 3);
  for (const change of [
    { scope: routes.device.scope },
    { environment: "staging" },
    { environment: "production", scope: "hodetech/relavium/portal-identity/production" },
    { sender: routes.device.sender },
    { sender: { ...route.sender, class: "notification" } },
    { sender: { ...route.sender, address: undefined } },
    { sender: { ...route.sender, address: "mail@bad-.invalid" } },
    { sender: { ...route.sender, address: "mail@-bad.invalid" } },
    { sender: { ...route.sender, address: `mail@${"a".repeat(64)}.invalid` } },
    { policyRevision: 0 },
    { classifications: routes.billing.classifications },
    { classifications: { recovery: { key: "sign-in", version: "1" } } },
    { classifications: { arbitrary: { key: "arbitrary", version: "1" } } },
    ...["0", "01", "1234567890", 1].map((version) => ({
      classifications: { recovery: { key: "recovery", version } },
    })),
  ])
    assert.equal(mailRoute.safeParse({ ...route, ...change }).success, false);
  const { peers } = sink("identity", () => now);
  const shared = peers();
  shared["events.read"] = shared[writer];
  assert.throws(() => rest(route, shared, () => now), configuration);
}

const sampleId = "00000000-0000-4000-8000-000000000001";
const device = { email: code.to, device: sampleId, label: "Local CLI" };

function localizedCopy(language: "en" | "tr", legacy: string[]) {
  const checked = (route: Route, purpose: string, render: (r: Route) => string) => {
    legacy.push(render({ ...route, classifications: {} }));
    const data = JSON.parse(render(route));
    assert.deepEqual(data.classification, { key: purpose, version: "1" });
    assert.equal(data.content.locale, language);
    assert.equal(data.expiresAt, stamp(deadline));
    assert.deepEqual(data.to, [{ address: code.to }]);
    assert.deepEqual(Object.keys(data).sort(), [
      "classification",
      "content",
      "expiresAt",
      "sender",
      "to",
    ]);
    assert.deepEqual(Object.keys(data.content).sort(), ["locale", "subject", "text"]);
    return data.content;
  };
  for (const purpose of ["sign-in", "recovery"] as const) {
    const content = checked(routes.identity, purpose, (route) =>
      codeText({ ...code, language, purpose }, deadline, route),
    );
    assert.ok(content.text.includes(code.code) && !content.subject.includes(code.code));
    assert.ok(content.text.includes(language === "tr" ? "5 dakika" : "5 minutes"));
    assert.equal(
      content.text.includes(language === "tr" ? "oturumları" : "sessions"),
      purpose === "recovery",
    );
  }
  for (const connected of [true, false]) {
    checked(routes.device, connected ? "device-connected" : "device-disconnected", (route) =>
      deviceText(device, connected, language, deadline, route),
    );
  }
  for (const [purpose, fragment] of [
    ["receipt", `receipt=${sampleId}`],
    ["recharge-paid", `receipt=${sampleId}`],
    ["recharge-failed", "billing"],
    ["renewal-failed", "billing"],
    ["renewal-reminder", "subscription"],
  ] as const) {
    const content = checked(routes.billing, purpose, (route) =>
      billingText(
        code.to,
        {
          key: sampleId,
          language,
          purpose,
          recipient: sampleId,
          link: `https://portal.invalid/account#${fragment}`,
          renewal: { plan: "Max", date: deadline, totalUSD: 120034 },
        },
        deadline,
        route,
      ),
    );
    if (purpose === "renewal-reminder")
      assert.ok(content.text.includes(language === "tr" ? "1.200,34 USD" : "1,200.34 USD"));
  }
}

function copyChecks() {
  const legacy: string[] = [];
  localizedCopy("en", legacy);
  localizedCopy("tr", legacy);
  // Independently rendered from Portal 2bd8610 with the fixed inputs above.
  assert.equal(
    createHash("sha256").update(JSON.stringify(legacy)).digest("hex"),
    "77e70e013d6e6c2bfe6a8a91f1a008661c2020010f87940a12b8decef00ec529",
  );
  // Portal renders plain text only. Markup is rejected before interpolation.
  assert.throws(() =>
    deviceText({ ...device, label: "CLI <b>tag</b>" }, true, "tr", deadline, routes.device),
  );
  assert.throws(() => codeText({ ...code, code: "12345" }, deadline, routes.identity));
  assert.throws(() => codeText(code, deadline, routes.device));
}

async function discoveryChecks() {
  let time = now;
  const route: Route = {
    ...routes.identity,
    policyRevision: 12,
    sender: { ...routes.identity.sender, address: "Assigned@example.invalid" },
    classifications: { "sign-in": { key: "sign-in", version: "4" } },
  };
  const { client, fixture: f, peers } = sink("identity", () => time, route);
  const selected = { ...route.sender, replyProfiles: ["confirmed"] };
  const other = { ...selected, profile: "alternate" };
  const catalog = {
    senders: [other, selected, { ...selected, address: "other@example.invalid" }],
    defaultProfile: other.profile,
    defaultAddress: other.address,
    content: ["template", "direct"],
    oneClickOrigins: ["https://opt.example.invalid"],
  };
  const body = codeText(code, deadline, route);
  const parsed = JSON.parse(body);
  assert.deepEqual(parsed.sender, { profile: "accounts", address: "Assigned@example.invalid" });
  assert.deepEqual(parsed.classification, { key: "sign-in", version: "4" });
  for (const mode of ["off", "warn", "enforce"]) {
    const quota = { mode, revision: 8 };
    f.capabilities[writer] = { ...catalog, quota };
    assert.deepEqual((await client.preflight()).quota, quota);
    await client.validate(body, expected);
  }
  assert.equal((await client.submit(randomUUID(), body, expected)).selection.policyRevision, 12);
  for (const change of [
    { senders: [other] },
    { senders: [selected, selected] },
    { senders: [selected, { ...selected, address: selected.address.toLowerCase() }] },
    { senders: [{ ...selected, address: selected.address.toLowerCase() }] },
    { senders: [{ ...selected, class: "notification" }] },
    { ...catalog, defaultProfile: undefined },
    { content: ["template"] },
    { schedule: true },
    { copies: true },
    { assets: true },
    { scope: routes.billing.scope },
    { rights: ["events.read"] },
    { policyRevision: 1 },
    { retentionDays: 31 },
    { credentialExpiresAt: stamp(time + timeout) },
  ]) {
    f.capabilities[writer] = change;
    await assert.rejects(client.discover(writer), configuration);
  }
  for (const change of [
    { apiVersion: 1 },
    { senders: [selected, { ...other, address: "other..name@example.invalid" }] },
    { senders: [{ ...selected, name: "Alerts\u2028team" }] },
    { senders: [{ ...selected, transport: "accounts" }] },
    { defaultAddress: "mail@bad-.invalid" },
    { quota: { mode: "off", revision: 2, extra: true } },
    { extra: true },
    { rights: [writer, "messages.read"] },
    { classifications: [{ key: "sign-in", version: 4 }] },
    { oneClickOrigins: ["https://opt.example.invalid/path"] },
    { quota: { mode: "unknown", revision: 9 } },
  ]) {
    f.capabilities[writer] = change;
    await assert.rejects(client.discover(writer), invalid);
  }
  f.capabilities[writer] = { credentialExpiresAt: stamp(time + timeout + 1000) };
  assert.equal(await client.validUntil(), time + timeout + 1000);
  f.capabilities[writer] = { senders: [] };
  time += 1000;
  await assert.rejects(client.submit(randomUUID(), body, expected), configuration);
  f.capabilities[writer] = {};
  const grants = peers();
  grants["messages.read"].validUntil = time + timeout;
  await assert.rejects(rest(route, grants, () => time).preflight(), configuration);
  assert.equal(f.requests.size, 1);
}

async function sealedChecks() {
  const { client, fixture: f } = sink("identity", () => now);
  const body = codeText(code, deadline, routes.identity);
  const legacy = codeText(code, deadline, { ...routes.identity, classifications: {} });
  assert.ok(!("classification" in JSON.parse(legacy)));
  const protection = vault(randomBytes(32));
  const event = randomUUID();
  const sealed = protection.seal(event, legacy);
  const key = randomUUID();
  f.capabilities[writer] = { classifications: undefined };
  await assert.rejects(client.validate(body, expected), configuration);
  await client.validate(legacy, expected);
  const accepted = await client.submit(key, legacy, expected);
  assert.deepEqual(await client.lookup(key, expected), accepted);
  f.capabilities[writer] = { classifications: [{ key: "sign-in", version: "2" }] };
  await client.discover(writer);
  await assert.rejects(client.submit(randomUUID(), body, expected), configuration);
  await client.submit(key, protection.open(event, sealed), expected);
  assert.ok(f.requests.get(key) === legacy && f.receipts.size === 1);
  f.capabilities[writer] = {};
  await client.discover(writer);
  const original = JSON.parse(body);
  for (const extra of [
    { sender: { address: original.sender.address } },
    { template: { key: "login" } },
    { replyTo: "any" },
    { content: { ...original.content, html: "<p>Extra</p>" } },
    { to: [...original.to, ...original.to] },
    { unsubscribe: { url: "https://opt.example.invalid/out", oneClick: true } },
  ])
    await assert.rejects(
      client.validate(JSON.stringify({ ...original, ...extra }), expected),
      invalid,
    );
  await assert.rejects(client.validate(body, { ...expected, purpose: "recovery" }), configuration);
  await assert.rejects(client.validate(body, { ...expected, language: "tr" }), {
    kind: "conflict",
  });
  const expired = sink("identity", () => deadline);
  await assert.rejects(expired.client.submit(key, body, expected), invalid);
  assert.equal(expired.fixture.requests.size, 0);
}

async function directChecks() {
  const { client, fixture } = sink("identity", () => now);
  const body = JSON.parse(codeText(code, deadline, routes.identity));
  const validate = (change: object) =>
    client.validate(JSON.stringify({ ...body, ...change }), expected);
  const long = `${"a".repeat(65)}@example.invalid`;
  assert.throws(() => codeText({ ...code, to: long }, deadline, routes.identity));
  await assert.rejects(validate({ to: [{ address: long }] }), invalid);
  for (const mark of [
    "\r",
    "\n",
    "\t",
    "\u0085",
    "\u061c",
    "\u200b",
    "\u200c",
    "\u200d",
    "\u2060",
    "\u2028",
    "\u2069",
    "\ufeff",
    "\ud800",
  ]) {
    await assert.rejects(
      validate({ content: { ...body.content, subject: `Mail${mark}subject` } }),
      invalid,
    );
  }
  await assert.rejects(validate({ content: { ...body.content, locale: "en_US" } }), invalid);
  await assert.rejects(validate({ expiresAt: undefined }), invalid);
  await assert.rejects(validate({ expiresAt: stamp(deadline + 1000) }), { kind: "conflict" });
  const beyond = now + 90 * 86400000 + 1000;
  await assert.rejects(
    client.validate(codeText(code, beyond, routes.identity), { ...expected, deadline: beyond }),
    invalid,
  );
  assert.deepEqual(fixture.history, ["capabilities"]);
  await validate({ to: [{ address: `${"a".repeat(64)}@example.invalid` }] });
}

async function evidenceChecks() {
  const { client, fixture: f, peers } = sink("identity", () => now);
  const key = randomUUID();
  const receipt = await client.submit(key, codeText(code, deadline, routes.identity), expected);
  const id = receipt.recipients[0].messageId;
  const current = f.messages.get(id);
  assert.ok(current);
  current.state = "dispatching";
  current.revision++;
  await assert.rejects(client.cancelMessage(id), { kind: "late" });
  const detail = { id, state: "dispatching", cancellationRequested: true };
  assert.deepEqual(await client.delivery(id), detail);
  const credentials = peers();
  let value: unknown;
  for (const grant of Object.values(credentials)) {
    const original = grant.exchange;
    grant.exchange = async (req) =>
      req.url.endsWith("/capabilities")
        ? original(req)
        : Response.json(value, { headers: { "x-request-id": "req_evidence" } });
  }
  const reader = rest(routes.identity, credentials, () => now);
  value = { ...current, reference: "opaque_1" };
  assert.deepEqual(await reader.status(id), current);
  value = { ...current, reference: "not a reference" };
  await assert.rejects(reader.status(id), invalid);
  value = { ...receipt, recipients: [{ ...receipt.recipients[0], state: "scheduled" }] };
  assert.deepEqual(await reader.lookup(key, expected), value);
  for (const time of [
    { deliveredAt: new Date(now + 7).toISOString() },
    { providerAcceptedAt: stamp(now) },
  ]) {
    value = { ...detail, ...time };
    assert.deepEqual(await reader.delivery(id), value);
    await assert.rejects(reader.status(id), invalid);
  }
  for (const change of [
    { state: undefined },
    { state: "cancelled", cancellationRequested: false },
    { cancellationRequested: undefined },
    { cancellationRequested: 1 },
    { deliveredAt: null },
    { deliveredAt: "2030-02-31T00:00:00.004Z" },
    { providerAcceptedAt: "2030-01-01T00:00:00+01:00" },
    { providerId: "hidden" },
    { revision: 2 },
  ]) {
    value = { ...detail, ...change };
    await assert.rejects(reader.delivery(id), invalid);
  }
  value = { ...detail, id: "msg_anothermessageid" };
  await assert.rejects(reader.delivery(id), { kind: "conflict" });
  value = { ...receipt, deliveredAt: stamp(now) };
  await assert.rejects(reader.lookup(key, expected), invalid);
  value = {
    nextCursor: "abcdefghijklmnop",
    items: [
      {
        eventId: "evt_abcdefghijklmnop",
        kind: "feedback",
        recordedAt: stamp(now),
        message: detail,
      },
    ],
  };
  await assert.rejects(reader.events(), invalid);
  current.state = "retry_wait";
  current.revision++;
  f.lostCancel = true;
  await assert.rejects(client.cancel(key), { kind: "unconfirmed" });
  f.lostCancel = false;
  assert.deepEqual(await client.lookup(key, expected), receipt);
  assert.equal((await client.status(id)).state, "cancelled");
  assert.equal((await client.cancelMessage(id)).state, "cancelled");
  const denied = randomUUID();
  f.lostCancel = true;
  await assert.rejects(client.cancel(denied), { kind: "unconfirmed" });
  assert.deepEqual(await client.lookup(denied, expected), { cancelled: true });
  assert.equal(f.receipts.size, 1);
}

async function refusalChecks() {
  const { peers } = sink("identity", () => now);
  const credentials = peers();
  const requestId = "req_refused";
  let status = 429;
  let codeName = "quota_exceeded";
  let wait: string | undefined;
  for (const grant of [credentials[writer], credentials["messages.cancel"]]) {
    const original = grant.exchange;
    grant.exchange = async (req) =>
      req.url.endsWith("/capabilities")
        ? original(req)
        : Response.json(
            { requestId, code: codeName },
            {
              status,
              headers: { "x-request-id": requestId, ...(wait ? { "retry-after": wait } : {}) },
            },
          );
  }
  const client = rest(routes.identity, credentials, () => now);
  const key = randomUUID();
  const body = codeText(code, deadline, routes.identity);
  const submit = () => client.submit(key, body, expected);
  await assert.rejects(submit(), configuration);
  wait = "90";
  await assert.rejects(submit(), { kind: "retry", wait: 90000 });
  status = 503;
  codeName = "unavailable";
  await assert.rejects(submit(), { kind: "retry", wait: 90000 });
  wait = "172800";
  await assert.rejects(submit(), { kind: "retry", wait: 172800000 });
  status = 429;
  codeName = "quota_exceeded";
  await assert.rejects(submit(), { kind: "retry", wait: 172800000 });
  status = 503;
  codeName = "unavailable";
  wait = undefined;
  await assert.rejects(submit(), { kind: "retry", wait: 0 });
  status = 422;
  codeName = "quota_request_too_large";
  await assert.rejects(submit(), invalid);
  const metrics = client.metrics();
  assert.equal(metrics["submit.429"]?.attempts, 3);
  assert.equal(metrics["submit.503"]?.attempts, 3);
  assert.deepEqual(Object.keys(metrics).sort(), [
    "discover.ok",
    "submit.429",
    "submit.503",
    "submit.invalid",
  ]);
  status = 403;
  codeName = "forbidden";
  await assert.rejects(client.cancel(key), configuration);
  await assert.rejects(submit(), configuration);
  status = 409;
  codeName = "cancelled";
  await assert.rejects(client.cancel(key), { kind: "conflict" });
  await assert.rejects(submit(), { kind: "blocked" });
  codeName = "too_late";
  await assert.rejects(client.cancel(key), { kind: "late" });
  await assert.rejects(submit(), { kind: "conflict" });
  for (const refusal of [429, 503]) {
    status = refusal;
    codeName = "unavailable";
    wait = new Date(now + 60000).toUTCString();
    await assert.rejects(submit(), configuration);
  }
}

async function responseChecks() {
  const { peers } = sink("identity", () => now);
  const grants = peers();
  const writerPeer = grants[writer];
  const discover = writerPeer.exchange;
  const seen = new Set<string | null>();
  writerPeer.exchange = async (req) => {
    const response = await discover(req);
    seen.add(response.headers.get("x-request-id"));
    return response;
  };
  const client = rest(routes.identity, grants, () => now);
  await client.discover(writer);
  await client.discover(writer);
  assert.equal(seen.size, 2);
  const headers = { "x-request-id": "req_test" };
  for (const response of [
    new Response(null, { status: 302 }),
    new Response("html", { headers }),
    new Response(" ".repeat(1048577), {
      headers: { ...headers, "content-type": "application/json" },
    }),
  ]) {
    writerPeer.exchange = async () => response;
    await assert.rejects(
      rest(routes.identity, grants, () => now).discover(writer),
      response.status === 302 ? configuration : invalid,
    );
  }
  let aborted = false;
  writerPeer.exchange = (req) =>
    new Promise((_resolve, reject) => {
      req.signal.addEventListener("abort", () => {
        aborted = true;
        reject(new Error("aborted"));
      });
    });
  await assert.rejects(rest(routes.identity, grants, () => now).discover(writer), {
    kind: "unconfirmed",
  });
  assert.equal(aborted, true);
}

export async function restChecks() {
  configurationChecks();
  copyChecks();
  await discoveryChecks();
  await directChecks();
  await sealedChecks();
  await evidenceChecks();
  await refusalChecks();
  await responseChecks();
}
