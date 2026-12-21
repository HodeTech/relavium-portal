import assert from "node:assert/strict";
import type postgres from "postgres";
import { z } from "zod";
import { deliverNotices } from "../apps/api/src/main.ts";
import { accountView, review } from "../packages/contracts/src/access.ts";
import { Readiness } from "../packages/operations/src/health.ts";
import { lab, portal } from "./fixtures/identity.ts";

const grant_type = "urn:ietf:params:oauth:grant-type:device_code";
const client_id = "relavium-cli";
const issued = z.object({
  device_code: z.string(),
  user_code: z.string(),
  challenge: z.uuid(),
  interval: z.literal(5),
  verification_uri: z.literal("https://portal.invalid/device"),
});
const credential = z.object({ access_token: z.string() });
export async function deviceSuite(db: postgres.Sql, root: postgres.Sql, signals: postgres.Sql) {
  const { services, request, messages, offer } = lab(db);
  const host = (input: unknown) => request(input, "", portal, "cli");
  const login = async (email: string, subject: string) => {
    offer(email, subject);
    const res = await request({ action: "login", issuer: "github", language: "en" });
    assert.equal(res.status, 200);
    return res.headers.get("set-cookie")?.split(";")[0] ?? "";
  };
  const owner = await login("bob@example.invalid", "two");
  const email = "alice@example.invalid";
  await root`update identity.challenge set sent=sent-interval '1 minute'`;
  const send = { action: "send", email, language: "en", recovery: false };
  await request(send);
  const other =
    (await request({ ...send, action: "verify", otp: messages.pop()?.code })).headers
      .get("set-cookie")
      ?.split(";")[0] ?? "";
  const view = async (cookie = owner) =>
    accountView.parse(await (await request({ action: "view" }, cookie)).json());
  const { scope } = await view();
  const browser = async (data: object, cookie = owner) => {
    const { scope, revision } = await view(cookie);
    return request({ ...data, scope, revision }, cookie);
  };
  const start = {
    action: "start",
    label: "Private terminal",
    target: scope,
    version: "pilot-2",
    client_id,
  };
  assert.equal((await host({ ...start, version: "pilot-1" })).status, 400);
  async function begin() {
    const result = await host(start);
    assert.equal(result.status, 200);
    const { challenge, device_code, user_code } = issued.parse(await result.json());
    const poll = () => host({ action: "poll", device_code, client_id, grant_type });
    const due = () =>
      root`update identity."deviceCode" set next_poll=now() where challenge=${challenge}`;
    const inspect = (cookie = owner) => browser({ action: "review", code: user_code }, cookie);
    const decide = (approve = true, cookie = owner) =>
      browser({ action: "decide", approve, challenge }, cookie);
    return {
      challenge,
      poll,
      due,
      inspect,
      decide,
      cancel: () => host({ action: "cancel", device_code }),
    };
  }
  const challenge = await begin();
  await challenge.due();
  assert.deepEqual(await (await challenge.poll()).json(), {
    error: "authorization_pending",
    interval: 5,
  });
  assert.deepEqual(await (await challenge.poll()).json(), { error: "slow_down", interval: 10 });
  assert.equal((await challenge.inspect(other)).status, 403);
  assert.equal((await challenge.decide()).status, 403);
  assert.equal(
    review.parse(await (await challenge.inspect()).json()).challenge,
    challenge.challenge,
  );
  assert.equal((await challenge.decide(true, other)).status, 403);
  assert.equal((await challenge.decide(false)).status, 200);
  assert.equal((await challenge.decide()).status, 403);
  assert.deepEqual(await (await challenge.poll()).json(), { error: "access_denied" });
  const expired = await begin();
  await root`update identity."deviceCode" set "expiresAt"=now() where challenge=${expired.challenge}`;
  assert.deepEqual(await (await expired.poll()).json(), { error: "expired_token" });
  const cancelled = await begin();
  assert.equal((await cancelled.cancel()).status, 200);
  assert.equal((await cancelled.poll()).status, 400);
  const loginHealth = new Readiness(),
    approvalHealth = new Readiness();
  assert.ok(await loginHealth.refresh(async () => true));
  assert.ok(!(await approvalHealth.refresh(async () => (await expired.inspect()).ok)));
  assert.equal(loginHealth.response().status, 200);
  assert.deepEqual(await approvalHealth.response().json(), { ready: false });
  assert.equal((await view()).devices.length, 0);
  const tokens: string[] = [];
  for (let i = 0; i < 6; i++) {
    const connection = await begin();
    assert.equal((await connection.inspect()).status, 200);
    assert.equal((await connection.decide()).status, 200);
    assert.equal((await view()).devices.length, i);
    await connection.due();
    const results = await Promise.all([connection.poll(), connection.poll()]);
    assert.deepEqual(results.map((r) => r.status).sort(), [200, 400]);
    const success = results.find((r) => r.ok),
      duplicate = results.find((r) => !r.ok);
    assert.ok(success && duplicate);
    assert.deepEqual(await duplicate.json(), {
      error: "invalid_grant",
      receipt: connection.challenge,
    });
    tokens.push(credential.parse(await success.json()).access_token);
  }
  const six = await view();
  assert.equal(six.devices.length, 6);
  assert.equal(six.success, false);
  assert.equal(six.sharing, "clear");
  assert.equal((await db`select from identity.allowance`).length, 0);
  assert.equal((await root`select from pilot.devices where active`).length, 6);
  await deliverNotices(services);
  await db`update identity.notice set delivered=false`;
  await deliverNotices(services);
  assert.equal(messages.length, 6);
  assert.ok(
    messages.every(
      (m) => m.body.includes("https://portal.invalid/device") && m.to === six.email && !m.code,
    ),
  );
  const check = (token: string | undefined) => host({ action: "check", token });
  const old = tokens[0];
  const rotate = await host({ action: "rotate", token: old });
  assert.equal(rotate.status, 200);
  tokens[0] = credential.parse(await rotate.json()).access_token;
  assert.equal((await check(old)).status, 403);
  const attempts = await Promise.all(
    tokens.map((token) =>
      host({ action: "admit", operation: crypto.randomUUID(), token, selected: true }),
    ),
  );
  assert.equal(attempts.filter((r) => r.ok).length, 1);
  assert.equal(attempts.filter((r) => r.status === 409).length, 5);
  const active = await check(tokens[0]);
  const { device } = z.object({ device: z.uuid() }).parse(await active.json());
  assert.equal((await browser({ action: "revoke", device }, other)).status, 403);
  assert.equal((await browser({ action: "revoke", device })).status, 200);
  assert.equal((await check(tokens[0])).status, 403);
  assert.equal((await check(tokens[1])).status, 200);
  assert.equal((await view()).devices.length, 5);
  const report = (event: string, confirmed = true) =>
    signals`select identity.report(${scope},${event},clock_timestamp(),true,${confirmed})`;
  await report(crypto.randomUUID(), false);
  assert.equal((await view()).sharing, "clear");
  const event = crypto.randomUUID();
  await report(event);
  await report(crypto.randomUUID());
  assert.equal((await view()).sharing, "warn");
  assert.equal((await browser({ action: "acknowledge" })).status, 200);
  await report(event);
  assert.equal((await view()).sharing, "warn");
  await report(crypto.randomUUID());
  assert.equal((await view()).sharing, "verify");
  assert.equal((await check(tokens[1])).status, 403);
  assert.equal((await browser({ action: "revoke", device: "all" })).status, 200);
  assert.equal((await view()).devices.length, 0);
  assert.equal((await root`select from pilot.devices where active`).length, 0);
  await deliverNotices(services);
  assert.equal(messages.length, 12);
  console.log(
    "Device approval, private probes, six shared clients, revocation and notification replay passed",
  );
}
