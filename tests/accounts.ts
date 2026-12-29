import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import postgres from "postgres";
import { deliverNotices } from "../apps/api/src/main.ts";
import { accountView } from "../packages/contracts/src/access.ts";
import { campaignDeskSuite } from "./campaign-desk.ts";
import { catalogSuite } from "./catalog.ts";
import { whileBlocked } from "./checkout.ts";
import { deviceSuite } from "./devices.ts";
import { environment } from "./environment.ts";
import { priorPreferences } from "./fixtures/account-ca505b8.ts";
import { browserCampaigns } from "./fixtures/campaigns.ts";
import { admin, lab, portal, sessionCookie } from "./fixtures/identity.ts";
import { verifyOwners, verifySnapshot } from "./fixtures/owners.ts";
import { mailTransport } from "./mail-transport.ts";
import { staffSuite } from "./staff.ts";

const config = environment();
const connect = (username: string) =>
  postgres({ host: config.socket, username, database: "postgres", max: 8, onnotice() {} });
const root = connect("pilot"),
  db = connect("p_identity"),
  signals = connect("p_signal"),
  staff = connect("p_staff");
const { request, offer, messages, services, api } = lab(db);
const a = "alice@example.invalid",
  b = "bob@example.invalid";
function cookie(res: Response) {
  return sessionCookie(res, "customer");
}
const view = { action: "view" };
async function account(session: string) {
  const res = await request(view, session);
  assert.equal(res.status, 200);
  assert.equal(res.headers.has("set-cookie"), false);
  return accountView.parse(await res.json());
}
async function displayPreference(session: string) {
  const { scope } = await account(session);
  async function change(currency: string, chosen: boolean, display?: string, expected = currency) {
    const { revision, language } = await account(session);
    const command = { action: "preferences", scope, revision, language, currency };
    const input = display ? { ...command, display } : priorPreferences.parse(command);
    if (display) assert.equal(priorPreferences.safeParse(input).success, false);
    assert.equal((await request(input, session)).status, 200);
    assert.equal((await account(session)).currency, expected);
    const [row] = await root`select chosen_currency from identity.member where scope=${scope}`;
    assert.equal(row?.chosen_currency, chosen);
  }
  // Older readers omit display. An unchanged USD value must retain either mode.
  await change("USD", false);
  await change("USD", true, "manual");
  await change("USD", true);
  await change("USD", false, "country");
  await change("EUR", true);
  await change("USD", true, "keep", "EUR");
  await change("USD", false, "country");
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
  const direct = (body: string, type: string, signal?: AbortSignal) =>
    api.request(`${portal}/private/v1/account`, {
      method: "POST",
      headers: { origin: portal, "content-type": type },
      body,
      signal: signal ?? null,
    });
  assert.equal((await direct("{}", "text/plain")).status, 403);
  assert.equal((await direct(" ".repeat(8193), "application/json")).status, 413);
  const verify = await send(a);
  const aborted = AbortSignal.abort();
  assert.equal((await direct(JSON.stringify(verify), "application/json", aborted)).status, 503);
  const results = await Promise.all([request(verify), request(verify)]);
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 400]);
  const first = results.find((r) => r.ok);
  assert.ok(first);
  const browser = cookie(first);
  assert.equal((await request(view, `${browser}x`)).status, 401);
  const owner = await account(browser);
  const empty = {
    plan: "free",
    release: 1,
    version: 1,
    offers: [],
    checked: 1,
    observedAt: 1,
    fresh: true,
    validUntil: 2,
  };
  services.catalog = () => Promise.resolve(empty);
  assert.deepEqual((await account(browser)).inventory, empty);
  let stopped = 0;
  const late = Promise.withResolvers<unknown>();
  const stalled = (signal: AbortSignal) => {
    signal.onabort = () => {
      stopped++;
    };
    return late.promise;
  };
  services.catalog = stalled;
  for (let i = 0; i < 4; i++) assert.equal((await account(browser)).inventory, undefined);
  assert.equal(stopped, 3);
  services.catalog = () => Promise.resolve(empty);
  assert.deepEqual((await account(browser)).inventory, empty);
  late.resolve({ ...empty, release: 2 });
  assert.deepEqual((await account(browser)).inventory, empty);
  services.catalog = stalled;
  assert.equal((await account(browser)).inventory?.release, 2);
  for (const callback of [
    () => Promise.reject(new Error("catalog unavailable")),
    () => Promise.resolve({ ...empty, observedAt: undefined }),
    () => Promise.resolve({ ...empty, plan: "pro" }),
    () => Promise.resolve({ bad: true }),
  ]) {
    services.catalog = callback;
    assert.deepEqual(await account(browser), { ...owner, catalogEnabled: true });
  }
  delete services.catalog;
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
  const relink = { ...link, revision: revision + 1 };
  offer(a, "one");
  assert.equal((await request(relink, browser)).status, 200);
  assert.equal((await account(browser)).revision, revision + 1);
  offer(a, "another");
  assert.equal((await request(relink, browser)).status, 409);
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
  await displayPreference(other);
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
  await root`update identity.session set "createdAt"=now()-interval '6 minutes' where "userId"=(select principal from identity.member where scope=${scope})`;
  assert.deepEqual(await (await request({ ...link, revision: revision + 3 }, browser)).json(), {
    error: "recent",
  });
  const signout = await request({ action: "signout" }, second);
  assert.equal(signout.status, 200);
  assert.ok(
    signout.headers
      .getSetCookie()
      .some((v) => v.startsWith("__Secure-customer.session_token=") && v.includes("Max-Age=0")),
  );
  assert.equal((await account(browser)).scope, scope);
  assert.equal((await request(view, second)).status, 401);
  await root`update identity.challenge set sent=sent-interval '1 minute' where email=${a}`;
  const recover = await send(a, true);
  assert.equal((await request({ ...recover, recovery: false })).status, 400);
  const concurrent = await send(a);
  for (let i = 0; i < 2; i++)
    assert.equal(
      (await request({ ...concurrent, otp: concurrent.otp === "000000" ? "111111" : "000000" }))
        .status,
      400,
    );
  const sibling = cookie(await request(concurrent));
  const recovered = cookie(await request(recover));
  assert.equal((await request(view, sibling)).status, 401);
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
  assert.equal(
    (await direct(JSON.stringify({ ...limit, otp: wrong }), "application/json", aborted)).status,
    400,
  );
  for (let i = 0; i < 2; i++) assert.equal((await request({ ...limit, otp: wrong })).status, 400);
  assert.equal((await request(limit)).status, 400);
  offer("third@example.invalid", "three");
  assert.equal((await request({ ...login, issuer: "google" })).status, 403);
  offer(a, "three");
  assert.equal((await request({ ...login, issuer: "google" })).status, 409);
  offer("third@example.invalid", "four");
  const third = cookie(await request({ ...login, issuer: "google" }));
  const callback = crypto.randomUUID();
  const calls = [lab(db), lab(db)].map((other) => {
    other.offer(b, "two", { event: callback });
    return other.request(login);
  });
  assert.deepEqual((await Promise.all(calls)).map((r) => r.status).sort(), [200, 403]);
  const concurrentSend = { action: "send", language: "en", recovery: false, email: b };
  const sends = await Promise.all([request(concurrentSend), request(concurrentSend)]);
  assert.deepEqual(sends.map((r) => r.status).sort(), [200, 429]);
  offer(b, "two");
  const sessions = await Promise.all([
    request(login),
    request({ ...concurrentSend, action: "verify", otp: messages.at(-1)?.code }),
  ]);
  for (const res of sessions)
    assert.equal((await account(cookie(res))).scope, (await account(other)).scope);
  assert.equal((await account(third)).language, "en");
  await root`update identity.member set active=false where scope=${(await account(third)).scope}`;
  assert.equal((await request(view, third)).status, 401);
  offer("third@example.invalid", "four");
  assert.equal((await request({ ...login, issuer: "google" })).status, 403);
  offer(b, "two");
  assert.equal((await request(login, third)).status, 200);
  assert.equal((await request(view, other, portal)).headers.get("cache-control"), "no-store");
  await assert.rejects(db`select * from pilot.owners`, { code: "42501" });
}
async function permissions() {
  const tables =
    await root`select schemaname as schema,tablename as name from pg_tables where schemaname in ('pilot','identity','workforce','metering','checkout','mail','helpdesk','campaigns')`;
  assert.ok(tables.some((t) => t.schema === "checkout" && t.name === "delivery_conflicts"));
  for (const role of ["p_account", "p_receipts", "p_worker"]) {
    const functions =
      await root`select p.proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace
      where n.nspname='campaigns' and has_function_privilege(${role},p.oid,'EXECUTE') order by p.proname`;
    assert.deepEqual(
      functions.map((row) => row.proname),
      role === "p_account" ? ["available", "capture_offer", "lock", "reserve"] : [],
    );
  }
  // The checkout roles receive only the approved projection, never staff records.
  for (const role of ["p_account", "p_receipts", "p_staff", "p_identity", "p_worker"]) {
    const [permissions] = await root`select
      has_function_privilege(${role},'checkout.lock_plan_catalog()','EXECUTE') as lock,
      has_function_privilege(${role},'checkout.plan_catalog(bigint)','EXECUTE') as read,
      has_column_privilege(${role},'workforce.management','release','SELECT') as raw`;
    const checkout = role === "p_account" || role === "p_receipts";
    assert.equal(permissions?.lock, checkout);
    assert.equal(permissions?.read, checkout);
    assert.equal(permissions?.raw, false);
  }
  // Check the three exceptions to the cross-schema denial below, including inherited grants.
  const appendOnly = await root`select c.relname as name from pg_class c
    join pg_namespace n on n.oid=c.relnamespace
    where n.nspname='campaigns' and c.relkind='r' and c.relname in ('revision','expense','decision')
      and has_table_privilege('p_staff',c.oid,'SELECT')
      and has_table_privilege('p_staff',c.oid,'INSERT')
      and not has_table_privilege('p_staff',c.oid,'UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,SELECT WITH GRANT OPTION,INSERT WITH GRANT OPTION')
      and not has_any_column_privilege('p_staff',c.oid,
        'UPDATE,REFERENCES,SELECT WITH GRANT OPTION,INSERT WITH GRANT OPTION')
    order by c.relname`;
  assert.deepEqual(
    appendOnly.map((table) => table.name),
    ["decision", "expense", "revision"],
  );
  for (const [role, schema, fn] of [
    ["p_identity", "identity", null],
    ["p_staff", "workforce", null],
    ["p_mail_identity", "mail", null],
    ["p_mail_device", "mail", null],
    ["p_mail_billing", "mail", null],
    ["p_support", null, null],
    ["p_completion", null, "confirm_success"],
    ["p_signal", null, "report"],
  ] as const) {
    const client = connect(role);
    try {
      if (schema === "mail") {
        const streams = await client`select family from mail.stream`;
        assert.deepEqual(
          streams.map((row) => row.family),
          [role.slice(7)],
        );
        await assert.rejects(client`select proof from mail.job limit 0`, { code: "42501" });
        await assert.rejects(
          client.unsafe(readFileSync("packages/database/restore-access.sql", "utf8")).simple(),
          { code: "42501" },
        );
      }
      for (const table of tables) {
        if (table.schema === schema) continue;
        if (
          role === "p_staff" &&
          table.schema === "campaigns" &&
          ["revision", "expense", "decision"].includes(table.name)
        )
          continue;
        const relation = client(`${table.schema}.${table.name}`);
        await assert.rejects(client`select * from ${relation} limit 0`, { code: "42501" });
      }
      const extra =
        await root`select from pg_class c join pg_namespace n on c.relnamespace=n.oid where n.nspname in ('pilot','identity','workforce','metering','checkout','mail','helpdesk','campaigns')
      and not (${role}='p_staff' and n.nspname='campaigns' and c.relname in ('revision','expense','decision'))
      and n.nspname is distinct from ${schema} and c.relkind='r' and
      (has_table_privilege(${role},c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') or
      has_any_column_privilege(${role},c.oid,'SELECT,INSERT,UPDATE,REFERENCES'))`;
      assert.equal(extra.length, 0);
      const grants =
        await root`select proname from pg_proc p join pg_namespace n on p.pronamespace=n.oid
      where n.nspname='identity' and has_function_privilege(${role},p.oid,'EXECUTE')`;
      assert.deepEqual(
        grants.map((g) => g.proname),
        fn ? [fn] : [],
      );
    } finally {
      await client.end();
    }
  }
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
    for (const [file, lock, table] of [
      ["004-identity", "pilot.owners", "identity.member"],
      ["005-devices", "identity.member", "identity.connection"],
      ["006-staff", "identity.principal", "workforce.policy"],
      ["007-catalog", "workforce.resource", "workforce.catalog_scope"],
      ["008-readback", "workforce.catalog", "workforce.readback"],
      ["009-preflight", "workforce.catalog", "workforce.preflight"],
      ["010-ledger", "identity.member", "metering.journal"],
      ["011-limits", "metering.journal", "metering.ledger_month"],
      ["012-activation", "identity.history", "identity.personal_activation"],
      ["013-journal-guards", "metering.journal", "metering.ledger_settlement"],
      ["014-checkout", "identity.member", "checkout.orders"],
      ["015-merchant", "checkout.orders", "checkout.routes"],
      ["016-checkout-guards", "checkout.orders", "checkout.delivery_conflicts"],
      ["017-subscriptions", "checkout.orders", "checkout.renewal_once"],
      ["018-finance", "checkout.orders", "checkout.exceptions"],
      ["019-hodeconnect", "identity.challenge", "mail.job"],
      ["020-operations", "workforce.resource", "workforce.inspection"],
      ["021-management", "workforce.resource", "workforce.management"],
      ["022-support", "workforce.resource", "helpdesk.ticket"],
      ["023-support-mail", "helpdesk.ticket", "helpdesk.mailbox"],
      ["024-mail-evidence", "mail.job", "mail.review_completion"],
      ["025-mail-summary", "mail.job", "mail.mail_recent"],
      ["026-campaigns", "checkout.orders", "campaigns.revision"],
      ["027-campaign-report", "campaigns.redemption", "campaigns.paid_sales"],
      ["028-campaign-guards", "campaigns.revision", "campaigns.expense_anchor"],
      ["029-campaign-report", "campaigns.redemption", "campaigns.redemption_campaign"],
      ["030-campaign-integrity", "campaigns.redemption", "campaigns.held_payers"],
      ["031-plan-catalog", "workforce.management", "workforce.plan_approvals"],
      ["032-campaign-pricing", "campaigns.revision", "campaigns.discount_prices"],
    ] as const) {
      await root.begin(async (tx) => {
        await tx`lock table ${tx(lock)} in access exclusive mode`;
        await assert.rejects(migration(file), { code: "55P03" });
      });
      if (file === "032-campaign-pricing") {
        assert.equal(
          (
            await root`select 1 from pg_attribute where attrelid='campaigns.revision'::regclass
          and attname='discount_prices' and not attisdropped`
          ).length,
          0,
        );
      } else
        assert.equal((await root`select to_regclass(${table}) as relation`)[0]?.relation, null);
      if (file === "030-campaign-integrity") {
        // An earlier 029 rehearsal shared the signature but lacked successor evidence.
        await assert.rejects(
          root.begin(async (tx) => {
            await tx`comment on function campaigns.report(text,text,uuid[]) is null`;
            await tx
              .unsafe(
                readFileSync("packages/database/migrations/030-campaign-integrity.sql", "utf8"),
              )
              .simple();
          }),
          { code: "42883" },
        );
      }
      await assert.rejects(migration(file, true), /interrupted/);
      await migration(file);
      if (
        [
          "026-campaigns",
          "027-campaign-report",
          "028-campaign-guards",
          "029-campaign-report",
        ].includes(file)
      )
        await assert.rejects(
          root.unsafe(readFileSync("packages/database/restore-access.sql", "utf8")).simple(),
          /Incomplete campaign schema/,
        );
      if (file === "016-checkout-guards") {
        await root.unsafe(readFileSync("packages/database/restore-access.sql", "utf8")).simple();
      }
    }
    await mailTransport();
    await permissions();
    for (const [role, allowed] of [
      ["p_staff", ["close_case", "report"]],
      ["p_identity", ["activation", "device_active", "entries", "write_entry"]],
    ] as const) {
      const grants =
        await root`select proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='metering' and has_function_privilege(${role},p.oid,'EXECUTE') order by proname`;
      assert.deepEqual(
        grants.map((g) => g.proname),
        allowed,
      );
    }
    const count = messages.length;
    const unknown = await request({
      action: "send",
      language: "en",
      email: "missing-owner@example.invalid",
      recovery: true,
    });
    assert.equal(unknown.status, 200);
    assert.equal(messages.length, count);
    await identity();
    await staffSuite(root, db, staff);
    await catalogSuite(root, staff);
    await campaignDeskSuite(root, staff);
    await deviceSuite(db, root, signals);
    await browserCampaigns(root);
    await verifyOwners(root, true);
    await send("pending@example.invalid");
    assert.ok((await db`select from identity.verification where "expiresAt">now()`).length);
    await verifySnapshot(root, true);
    await root`alter table campaigns.expense alter column recorded set default now()`;
    try {
      await assert.rejects(verifySnapshot(root), { code: "ERR_ASSERTION" });
    } finally {
      await root`alter table campaigns.expense alter column recorded set default clock_timestamp()`;
    }
  } else {
    const journal = await staff`select * from workforce.audit order by sequence`;
    assert.ok(journal.length > 0);
    const disconnected = () =>
      db`select device from identity.notice where not connected and not delivered and not suppressed`;
    assert.equal((await disconnected()).length, 1);
    const fence = readFileSync("packages/database/restore-access.sql", "utf8");
    await root`create function campaigns.report(integer) returns jsonb language sql as 'select null::jsonb'`;
    try {
      await assert.rejects(root.unsafe(fence).simple(), /Incomplete campaign schema/);
    } finally {
      await root`drop function campaigns.report(integer)`;
    }
    await whileBlocked(
      root,
      (tx) => tx`select from identity.member limit 1 for update`,
      () => root.unsafe(fence).simple(),
      (tx) => tx`lock table campaigns.redemption in row exclusive mode nowait`,
    );
    assert.equal((await disconnected()).length, 1);
    await deliverNotices(services);
    await deliverNotices(services);
    assert.deepEqual(
      messages.map((m) => m.purpose),
      ["device-connected", "device-disconnected"],
    );
    const refs = messages.map((m) => ("deviceRef" in m ? m.deviceRef : null));
    assert.ok(refs[0] && refs[0] === refs[1]);
    assert.equal((await disconnected()).length, 0);
    assert.equal((await db`select from identity."deviceCode"`).length, 0);
    assert.equal((await root`select from pilot.devices where active`).length, 0);
    assert.equal((await staff`select from workforce.session`).length, 0);
    assert.equal((await staff`select from workforce.assignment`).length, 1);
    const [grant] = await root`select a.scope=r.scope as same from workforce.audit a
     join workforce.resource r on a.target=r.id where actor='staff' and action='payment.read' and outcome='allowed'`;
    assert.ok(grant?.same);
    assert.deepEqual(await staff`select * from workforce.audit order by sequence`, journal);
    await verifyOwners(root);
    // Snapshot comparison already checked the original time. Pin the window for this test.
    await root`update identity.challenge set sent=clock_timestamp() where email='pending@example.invalid'`;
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
    await root`update identity.challenge set sent=sent-interval '1 minute' where email=${a}`;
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
  assert.equal((await root`select count(*)::int as n from pilot.owners`)[0]?.n, 4);
  assert.equal(
    (
      await root`select from pilot.owners o join workforce.resource r using(scope) join workforce.catalog_scope c on c.resource=r.id left join identity.member m using(scope) where o.owner_ref='catalog' and m.principal is null`
    ).length,
    1,
  );
  assert.equal((await root`select count(*)::int as n from pilot.postings`)[0]?.n, 0);
  console.log("Private account, owner and session checks passed", process.argv[2]);
} finally {
  await staff.end();
  await signals.end();
  await db.end();
  await root.end();
}
