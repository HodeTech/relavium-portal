import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import postgres from "postgres";
import { environment } from "../tests/environment.ts";
import { lab, portal } from "../tests/fixtures/identity.ts";
import { verifyOwners } from "../tests/fixtures/owners.ts";
import { directory } from "../tests/fixtures/staff.ts";
import { loadServers } from "./artifacts.mjs";

const { socket } = environment();
const [service] = await loadServers();
const connect = (username) => postgres({ host: socket, username, database: "postgres" });
const db = connect("p_identity"),
  root = connect("pilot"),
  staff = connect("p_staff");
try {
  const { request, offer, messages, services } = lab(db, service.privateAccounts);
  services.ledger = true;
  const office = directory(staff, service.privateStaff);
  const cookie = async (res) => {
    assert.ok(res.ok);
    const value = res.headers.get("set-cookie")?.split(";")[0];
    assert.ok(value);
    return value;
  };
  const login = { action: "login", issuer: "github", language: "en" };
  const view = { action: "view" };
  const email = "bob@example.invalid";
  offer(email, "two");
  const restored = await cookie(await request(login));
  const account = await (await request(view, restored)).json();
  const [owner] =
    await root`select scope from identity.member join identity.principal on principal=id where email=${email}`;
  assert.equal(account.plan, "Free");
  assert.equal(account.email, email);
  assert.equal(account.scope, owner.scope);
  await verifyOwners(root);
  office.verify("owner");
  const admin = await cookie(await office.request({ action: "signin" }));
  assert.equal((await (await office.request(view, admin)).json()).owner, true);

  // Rehearse the fence again with live in-memory proofs under the same process keys.
  const address = "built@example.invalid";
  offer(address, "built");
  const session = await cookie(await request(login));
  const host = (data) => request(data, "", portal, "cli");
  const client_id = "relavium-cli";
  async function change(data) {
    const { scope, revision } = await (await request(view, session)).json();
    const res = await request({ ...data, scope, revision }, session);
    assert.ok(res.ok);
    return res.json();
  }
  async function pair(approve) {
    const start = await host({
      action: "start",
      client_id,
      label: "Built terminal",
      version: "pilot-2",
    });
    assert.ok(start.ok);
    const { user_code, device_code, challenge } = await start.json();
    assert.equal((await change({ action: "review", code: user_code })).challenge, challenge);
    if (approve) await change({ action: "decide", challenge, approve: true });
    await root`update identity."deviceCode" set next_poll=now() where challenge=${challenge}`;
    return () =>
      host({
        action: "poll",
        client_id,
        device_code,
        grant_type: "urn:ietf:params:oauth:grant-type:device_code",
      });
  }
  const connectDevice = async () => {
    const poll = await pair(true);
    const result = await poll();
    assert.ok(result.ok);
    const { access_token: token } = await result.json();
    const check = () => host({ action: "check", token });
    const checked = await check();
    assert.ok(checked.ok);
    const { device } = await checked.json();
    const limits = await host({
      action: "limits",
      token,
      scope: initial.scope,
      version: "usage-1",
    });
    assert.equal((await limits.json()).daily.limitUSD, "1.000000");
    return { device, check };
  };
  const initial = await (await request(view, session)).json();
  assert.equal(initial.usage.plan, "Free");
  const proposal = {
    operation: crypto.randomUUID(),
    expected: initial.usage.revision,
    term: initial.usage.term,
    version: "usage-1",
    change: { control: "daily", capUSD: "1.000000" },
  };
  const preview = await change({
    ...proposal,
    action: "preview-spending",
    sequence: initial.usage.sequence,
  });
  assert.equal(preview.daily.remaining, 10000000);
  assert.equal(
    (await change({ ...proposal, action: "spending", consent: "change-control" })).policyRevision,
    2,
  );
  const revoked = await connectDevice();
  await change({ action: "revoke", device: revoked.device });
  assert.equal((await revoked.check()).status, 403);
  await service.deliverNotices(services);
  assert.deepEqual(
    messages.map((m) => m.purpose),
    ["device-connected", "device-disconnected"],
  );
  const live = await connectDevice();
  const approved = await pair(true),
    pending = await pair(false);
  const send = { action: "send", email: address, language: "en", recovery: false };
  assert.ok((await request(send)).ok);
  const otp = messages.at(-1).code;
  assert.ok(otp);
  const fence = readFileSync("packages/database/restore-access.sql", "utf8");
  // A concurrent writer must prevent reopening, leaving every session intact.
  await root.begin(async (tx) => {
    await tx`lock table identity.verification in row exclusive mode`;
    await assert.rejects(root.unsafe(fence).simple(), { code: "55P03" });
  });
  assert.ok((await live.check()).ok);
  assert.equal((await db`select from identity.verification`).length, 1);
  await root.unsafe(fence).simple();
  assert.equal((await request(view, session)).status, 401);
  assert.equal((await office.request(view, admin)).status, 401);
  assert.equal((await live.check()).status, 403);
  for (const poll of [approved, pending])
    assert.deepEqual(await (await poll()).json(), { error: "invalid_grant" });
  assert.equal((await request({ ...send, action: "verify", otp })).status, 400);
  const recover = { ...send, recovery: true };
  assert.ok((await request(recover)).ok);
  const fresh = await cookie(
    await request({ ...recover, action: "verify", otp: messages.at(-1).code }),
  );
  const result = await (await request(view, fresh)).json();
  assert.equal(result.email, address);
  assert.deepEqual(result.linked, []);
  console.log("Built customer, staff, device, notice, restore and recovery checks passed");
} finally {
  await staff.end();
  await db.end();
  await root.end();
}
