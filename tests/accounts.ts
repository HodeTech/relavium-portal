import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import postgres from "postgres";
import { accountView } from "../packages/contracts/src/access.ts";
import { deviceSuite } from "./devices.ts";
import { environment } from "./environment.ts";
import { admin, lab, portal } from "./fixtures/identity.ts";
import { verifyOwners } from "./fixtures/owners.ts";
import { staffSuite } from "./staff.ts";

const config = environment();
const connect = (username: string) =>
  postgres({ host: config.socket, username, database: "postgres", max: 8, onnotice() {} });
const root = connect("pilot"),
  db = connect("p_identity"),
  signals = connect("p_signal"),
  staff = connect("p_staff");
const { request, offer, messages } = lab(db);
const a = "alice@example.invalid",
  b = "bob@example.invalid";
function cookie(res: Response) {
  assert.equal(res.status, 200);
  const value = res.headers.get("set-cookie") ?? "";
  for (const flag of ["httponly", "secure", "samesite=strict"])
    assert.ok(value.toLowerCase().includes(flag));
  return value.split(";")[0] ?? "";
}
const view = { action: "view" };
async function account(session: string) {
  const res = await request(view, session);
  assert.equal(res.status, 200);
  return accountView.parse(await res.json());
}
async function send(email: string, recovery = false) {
  const input = { action: "send", language: "tr", email, recovery };
  const before = messages.length;
  for (const extra of [
    { sender: "accounts" },
    { subject: "override" },
    { template: "other" },
    { locale: "en-US" },
  ]) {
    assert.equal((await request({ ...input, ...extra })).status, 400);
  }
  assert.equal(messages.length, before);
  assert.equal((await request(input)).status, 200);
  assert.equal((await request(input)).status, 429);
  assert.equal(messages.length, before + 1);
  const mail = messages.at(-1);
  assert.ok(mail?.code && mail.to === email && mail.body.includes("5 dakika"));
  assert.equal(mail.purpose, recovery ? "recovery" : "sign-in");
  assert.ok(/^\d{6}$/.test(mail.code) && !mail.subject.includes(mail.code));
  assert.equal(mail.validMinutes, 5);
  return { ...input, action: "verify", otp: mail.code };
}
async function identity() {
  assert.equal((await request(view, "", admin)).status, 403);
  assert.equal((await request(view, "", "")).status, 403);
  assert.equal((await request({ ...view, scope: "other" })).status, 400);
  assert.equal((await request(view)).status, 401);
  const verify = await send(a);
  const results = await Promise.all([request(verify), request(verify)]);
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 400]);
  const first = results.find((r) => r.ok);
  assert.ok(first);
  const browser = cookie(first);
  const owner = await account(browser);
  assert.equal(owner.language, "tr");
  assert.equal(owner.currency, "USD");
  assert.equal(owner.success, false);
  const { revision, scope } = owner;
  const login = { action: "login", issuer: "github", language: "en" };
  offer(a, "one");
  assert.equal((await request(login)).status, 409);
  const link = { action: "link", issuer: "github", revision, scope };
  for (const mismatch of [
    { verified: false },
    { audience: admin },
    { nonce: crypto.randomUUID() },
    { issuer: "google" },
    { expires: Date.now() },
  ]) {
    offer(a, "one", mismatch);
    assert.equal((await request(link, browser)).status, 403);
  }
  offer(b, "two");
  assert.equal((await request(link, browser)).status, 403);
  offer(a, "one");
  assert.equal((await request(link, browser)).status, 200);
  const event = crypto.randomUUID();
  offer(a, "one", { event });
  const second = cookie(await request(login));
  offer(a, "one", { event });
  assert.equal((await request(login)).status, 403);
  assert.equal((await account(second)).scope, scope);
  offer(b, "one");
  assert.equal((await request(login)).status, 403);
  offer(b, "two");
  const other = cookie(await request(login));
  assert.notEqual((await account(other)).scope, scope);
  const pref = {
    action: "preferences",
    language: "en",
    currency: "TRY",
    scope,
    revision: revision + 1,
  };
  assert.equal((await request(pref, other)).status, 409);
  assert.equal((await request(pref, browser)).status, 200);
  assert.equal((await request(pref, second)).status, 409);
  assert.equal((await account(second)).currency, "TRY");
  offer(a, "three");
  assert.equal(
    (await request({ ...link, issuer: "google", revision: revision + 2 }, browser)).status,
    200,
  );
  offer(a, "three");
  assert.equal((await account(cookie(await request({ ...login, issuer: "google" })))).scope, scope);
  const signout = await request({ action: "signout" }, second);
  assert.equal(signout.status, 200);
  assert.equal((await request(view, second)).status, 401);
  await root`update identity.challenge set sent=sent-interval '1 minute'`;
  const recover = await send(a, true);
  assert.equal((await request({ ...recover, recovery: false })).status, 400);
  const recovered = cookie(await request(recover));
  assert.equal((await request(view, browser)).status, 401);
  assert.equal((await account(recovered)).scope, scope);
  assert.deepEqual((await account(recovered)).linked, []);
  await root`update identity.session set "expiresAt"=now() where "userId"=(select id from identity.principal where email=${a})`;
  assert.equal((await request(view, recovered)).status, 401);
  const expired = await send("late@example.invalid");
  await root`update identity.verification set "expiresAt"=clock_timestamp()-interval '1 second'`;
  assert.equal((await request(expired)).status, 400);
  const limit = await send("limit@example.invalid");
  const wrong = limit.otp === "000000" ? "111111" : "000000";
  for (let i = 0; i < 3; i++) assert.equal((await request({ ...limit, otp: wrong })).status, 400);
  assert.equal((await request(limit)).status, 400);
  offer("third@example.invalid", "three");
  assert.equal((await request({ ...login, issuer: "google" })).status, 403);
  offer(a, "three");
  assert.equal((await request({ ...login, issuer: "google" })).status, 409);
  offer("third@example.invalid", "four");
  const third = cookie(await request({ ...login, issuer: "google" }));
  assert.equal((await account(third)).language, "en");
  await root`update identity.member set active=false where scope=${(await account(third)).scope}`;
  assert.equal((await request(view, third)).status, 401);
  offer(b, "two");
  assert.equal((await request(login, third)).status, 200);
  assert.equal((await request(view, other, portal)).headers.get("cache-control"), "no-store");
  await assert.rejects(db`select * from pilot.owners`, { code: "42501" });
}
function migration(file: string, abort = false) {
  return root.begin(async (tx) => {
    await tx.unsafe(readFileSync(`packages/database/migrations/${file}.sql`, "utf8")).simple();
    if (abort) throw new Error("interrupted");
  });
}
try {
  if (process.argv[2] === "seed") {
    for (const file of ["001-scope", "002-expand", "003-audit"]) await migration(file);
    await assert.rejects(migration("004-identity", true), /interrupted/);
    await migration("004-identity");
    await assert.rejects(migration("005-devices", true), /interrupted/);
    await migration("005-devices");
    await assert.rejects(migration("006-staff", true), /interrupted/);
    await migration("006-staff");
    await identity();
    await staffSuite(root, db, staff);
    await deviceSuite(db, root, signals);
    await verifyOwners(root, true);
    await send("pending@example.invalid");
    assert.ok((await db`select from identity.verification where "expiresAt">now()`).length);
  } else {
    assert.ok((await db`select from identity.verification where "expiresAt">now()`).length);
    assert.ok((await staff`select from workforce.session`).length);
    const journal = await staff`select * from workforce.audit order by sequence`;
    assert.ok(journal.length > 0);
    const active = await root`select device from pilot.devices where active`;
    assert.equal(active.length, 1);
    const device = active[0]?.device;
    assert.ok(device);
    const disconnected = () =>
      db`select from identity.notice where device=${device} and not connected`;
    assert.equal((await disconnected()).length, 0);
    assert.equal((await db`select from identity."deviceCode" where status='approved'`).length, 1);
    const fence = readFileSync("packages/database/restore-access.sql", "utf8");
    await root.unsafe(fence).simple();
    assert.equal((await disconnected()).length, 1);
    await root.unsafe(fence).simple();
    assert.equal((await disconnected()).length, 1);
    assert.equal((await db`select from identity."deviceCode"`).length, 0);
    assert.equal((await root`select from pilot.devices where active`).length, 0);
    assert.equal((await staff`select from workforce.session`).length, 0);
    assert.equal((await staff`select from workforce.assignment`).length, 1);
    const [grant] = await root`select a.scope=r.scope as same from workforce.audit a
     join workforce.resource r on a.target=r.id where actor='staff' and action='payment.read' and outcome='allowed'`;
    assert.ok(grant?.same);
    assert.deepEqual(await staff`select * from workforce.audit order by sequence`, journal);
    await verifyOwners(root);
    assert.equal(
      (
        await request({
          action: "send",
          language: "en",
          email: "pending@example.invalid",
          recovery: false,
        })
      ).status,
      429,
    );
    await root`update identity.challenge set sent=sent-interval '1 minute'`;
    for (const table of ["verification", "session"])
      assert.equal((await db`select from identity.${db(table)}`).length, 0);
    assert.equal((await db`select from identity.member where not active`).length, 1);
    assert.equal((await db`select from identity.account where not active`).length, 2);
    await assert.rejects(db`select * from identity.history`, { code: "42501" });
    await assert.rejects(root`delete from identity.history`, { code: "55000" });
    const restored = cookie(await request(await send(a)));
    const before = await account(restored);
    assert.equal(
      before.scope,
      (
        await db`select scope from identity.member join identity.principal on id=principal where email=${a}`
      )[0]?.scope,
    );
    assert.deepEqual(before.linked, []);
    offer(a, "three");
    assert.equal(
      (
        await request(
          { action: "link", issuer: "google", revision: before.revision, scope: before.scope },
          restored,
        )
      ).status,
      200,
    );
    assert.deepEqual((await account(restored)).linked, ["google"]);
    const audit =
      await root`select reason from identity.history join identity.principal on actor=id where email=${a} order by revision`;
    assert.deepEqual(
      audit.map((row) => row.reason),
      ["enroll", "link", "link", "recover", "unlink", "unlink", "recover", "relink"],
    );
  }
  await verifyOwners(root);
  const [pair] =
    await root`select count(*)::int as n,count(distinct billing_owner)::int as payers,count(distinct tenant)::int as tenants from identity.member join pilot.owners using(scope) where plan='Free'`;
  assert.equal(pair?.n, 3);
  assert.equal(pair?.payers, 3);
  assert.equal(pair?.tenants, 3);
  assert.equal((await root`select count(*)::int as n from pilot.owners`)[0]?.n, 3);
  assert.equal((await root`select count(*)::int as n from pilot.postings`)[0]?.n, 0);
  console.log("Private account, owner and session checks passed", process.argv[2]);
} finally {
  await staff.end();
  await signals.end();
  await db.end();
  await root.end();
}
