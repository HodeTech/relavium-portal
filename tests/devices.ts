import assert from "node:assert/strict";
import type postgres from "postgres";
import { z } from "zod";
import { deliverNotices } from "../apps/api/src/main.ts";
import {
  accountView,
  devicePage,
  devicePageSize,
  reference,
  review,
} from "../packages/contracts/src/access.ts";
import { lab, portal } from "./fixtures/identity.ts";

const grant_type = "urn:ietf:params:oauth:grant-type:device_code";
const client_id = "relavium-cli";
const issued = z.object({
  device_code: z.string(),
  user_code: z.string(),
  challenge: z.uuid(),
  interval: z.literal(5),
  expires_in: z.literal(600),
  verification_uri: z.literal("https://portal.invalid/device"),
});
const credential = z.object({ access_token: z.string() });
// Test host. The terminal never receives a browser session.
async function pollOnce(poll: () => Promise<Response> | Response) {
  try {
    return await poll();
  } catch (err) {
    if (!(err instanceof Error && err.name === "TimeoutError")) throw err;
    return undefined;
  }
}
async function waitForDecision(
  poll: () => Promise<Response> | Response,
  wait: (seconds: number) => Promise<void>,
  interval: number,
  lifetime: number,
  now: () => number,
) {
  let delay = interval;
  const deadline = now() + lifetime;
  while (delay <= 60 && now() + delay < deadline) {
    await wait(delay);
    if (now() >= deadline) break;
    const response = await pollOnce(poll);
    if (!response) {
      delay *= 2;
      continue;
    }
    if (response.ok) return credential.parse(await response.json()).access_token;
    const result = z
      .object({ error: z.string(), interval: z.int().optional() })
      .parse(await response.json());
    if (result.error !== "slow_down" && result.error !== "authorization_pending") return;
    delay = Math.max(delay + (result.error === "slow_down" ? 5 : 0), result.interval ?? 0);
  }
}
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
  await root`update identity.challenge set sent=sent-interval '1 minute' where email=${email}`;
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
  assert.equal((await host({ ...start, target: crypto.randomUUID() })).status, 403);
  async function begin(target: string | null = scope) {
    const result = await host({ ...start, target: target ?? undefined });
    assert.equal(result.status, 200);
    const { challenge, device_code, user_code, interval, expires_in } = issued.parse(
      await result.json(),
    );
    const poll = () => host({ action: "poll", device_code, client_id, grant_type });
    const due = () =>
      root`update identity."deviceCode" set next_poll=now() where challenge=${challenge}`;
    const inspect = (cookie = owner) => browser({ action: "review", code: user_code }, cookie);
    const decide = (approve = true, cookie = owner) =>
      browser({ action: "decide", approve, challenge }, cookie);
    return {
      challenge,
      interval,
      expires_in,
      poll,
      due,
      early: () =>
        root`update identity."deviceCode" set next_poll=now()+interval '5 minutes' where challenge=${challenge}`,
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
  await challenge.early();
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
  assert.deepEqual(await (await challenge.cancel()).json(), { error: "access_denied" });
  await root`update identity."deviceCode" set "expiresAt"=now() where challenge=${challenge.challenge}`;
  assert.deepEqual(await (await challenge.poll()).json(), { error: "access_denied" });
  const expired = await begin();
  await root`update identity."deviceCode" set "expiresAt"=now() where challenge=${expired.challenge}`;
  assert.deepEqual(await (await expired.cancel()).json(), { error: "expired_token" });
  assert.deepEqual(await (await expired.poll()).json(), { error: "expired_token" });
  const cancelled = await begin();
  assert.equal((await cancelled.cancel()).status, 200);
  assert.equal((await cancelled.poll()).status, 400);
  const untargeted = await begin(null);
  assert.ok((await untargeted.inspect()).ok);
  assert.equal((await untargeted.inspect(other)).status, 403);
  assert.ok((await untargeted.decide()).ok);
  assert.ok((await untargeted.cancel()).ok);
  assert.deepEqual(await (await untargeted.poll()).json(), { error: "invalid_grant" });
  await root`update identity.member set checks=10,checked_at=now() where scope=${scope}`;
  assert.equal((await untargeted.inspect()).status, 429);
  await root`update identity.member set checks=0 where scope=${scope}`;
  const blocked = await begin();
  for (let interval = 10; interval <= 60; interval += 5) {
    await blocked.early();
    assert.deepEqual(await (await blocked.poll()).json(), { error: "slow_down", interval });
  }
  await blocked.early();
  assert.deepEqual(await (await blocked.poll()).json(), { error: "access_denied" });
  assert.equal((await view()).devices.length, 0);
  const tokens: string[] = [];
  const terminal = await begin();
  const waits: number[] = [];
  let clock = 0;
  const access = await waitForDecision(
    () => {
      if (waits.length === 3) throw new DOMException("timeout", "TimeoutError");
      return terminal.poll();
    },
    async (seconds) => {
      clock += seconds;
      waits.push(seconds);
      // Advance a private polling deadline except once, when the server asks us to slow down.
      if (waits.length !== 2) await terminal.due();
      else await terminal.early();
      if (waits.length === 4) {
        assert.equal((await terminal.inspect()).status, 200);
        assert.equal((await terminal.decide()).status, 200);
      }
    },
    terminal.interval,
    terminal.expires_in,
    () => clock,
  );
  assert.ok(access);
  assert.deepEqual(waits, [5, 5, 10, 20]);
  const premature = {
    action: "spending",
    term: "personal",
    version: "usage-1",
    consent: "change-control",
    expected: 1,
    revision: (await view()).revision,
    scope,
    operation: crypto.randomUUID(),
    change: { control: "extra", enabled: true },
  };
  services.ledger = true;
  assert.equal((await request(premature, owner)).status, 409);
  const personal = await view();
  assert.equal((await request(premature, owner)).status, 409);
  assert.equal(personal.usage?.extra, false);
  assert.ok(personal.usage);
  const inspect = () => host({ action: "limits", version: "usage-1", scope, token: access });
  const { asOf, ...initialUsage } = personal.usage;
  const linked = await (await inspect()).json();
  assert.deepEqual({ ...linked, asOf }, personal.usage);
  assert.equal(
    (
      await host({
        action: "limits",
        version: "usage-1",
        scope: crypto.randomUUID(),
        token: access,
      })
    ).status,
    403,
  );
  const change = {
    action: "spending",
    term: personal.usage.term,
    version: "usage-1",
    consent: "change-control",
    expected: 1,
    revision: personal.revision,
    scope,
    operation: crypto.randomUUID(),
    change: { control: "extra", enabled: true },
  };
  assert.equal((await request(change, other)).status, 409);
  const stale = { ...change, operation: crypto.randomUUID() };
  const future = { ...change, expected: 2, operation: crypto.randomUUID() };
  assert.equal((await request(future, owner)).status, 409);
  const { consent: _consent, ...proposal } = change;
  const first = await request(
    { ...proposal, action: "preview-spending", sequence: (await view()).usage?.sequence },
    owner,
  );
  assert.ok(first.ok);
  // A separate command changes the observed sequence without changing consent.
  assert.equal((await request({ ...change, operation: crypto.randomUUID() }, owner)).status, 409);
  assert.equal((await request(change, owner)).status, 409);
  change.operation = crypto.randomUUID();
  proposal.operation = change.operation;
  const preview = await request(
    { ...proposal, action: "preview-spending", sequence: (await view()).usage?.sequence },
    owner,
  );
  assert.ok(preview.ok);
  assert.equal((await preview.json()).extra, true);
  assert.equal((await view()).usage?.extra, false);
  const writes = await Promise.all([request(change, owner), request(change, owner)]);
  assert.equal((await request(future, owner)).status, 409);
  assert.ok(writes.every((x) => x.ok));
  for (const res of writes) assert.deepEqual(await res.json(), { saved: true, policyRevision: 2 });
  assert.equal((await request(stale, owner)).status, 409);
  assert.equal(
    (await request({ ...change, change: { control: "extra", enabled: false } }, owner)).status,
    409,
  );
  assert.equal((await (await inspect()).json()).extra, true);
  assert.equal((await view()).usage?.revision, initialUsage.revision + 1);
  delete services.ledger;
  tokens.push(access);
  let failures = 0;
  assert.equal(
    await waitForDecision(
      cancelled.poll,
      async () => {
        failures++;
      },
      5,
      600,
      () => clock,
    ),
    undefined,
  );
  assert.equal(failures, 1);
  let delayed = 0;
  await waitForDecision(
    () => {
      delayed++;
      clock += 596;
      throw new DOMException("timeout", "TimeoutError");
    },
    (seconds) => {
      clock += seconds;
      return Promise.resolve();
    },
    5,
    600,
    () => clock,
  );
  assert.equal(delayed, 1);
  for (let i = 1; i < 6; i++) {
    const connection = await begin();
    if (i === 1) {
      // Hold the binding invisible until poll has read the unbound owner and waits on the row.
      let polling: Promise<Response> | Response | undefined;
      await root.begin(async (tx) => {
        await tx`update identity."deviceCode" set "userId"=(select principal from identity.member where scope=${scope}),status='approved',next_poll=now() where challenge=${connection.challenge}`;
        polling = connection.poll();
        const stop = Date.now() + 1500;
        while (
          !(
            await tx`select from pg_stat_activity where pg_backend_pid()=any(pg_blocking_pids(pid))`
          ).length
        ) {
          assert.ok(Date.now() < stop, "Poll did not reach the binding lock");
          await Bun.sleep(5);
          await tx`select pg_stat_clear_snapshot()`;
        }
      });
      assert.ok(polling);
      assert.deepEqual(await (await polling).json(), {
        error: "authorization_pending",
        interval: 5,
      });
    } else {
      assert.equal((await connection.inspect()).status, 200);
      assert.equal((await connection.decide()).status, 200);
    }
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
  await root`update identity.connection set activity=now()-interval '1 minute' where principal=(select principal from identity.member where scope=${scope})`;
  const six = await view();
  assert.equal(six.devices.length, 6);
  assert.equal(six.success, false);
  assert.equal(six.sharing, "clear");
  assert.equal((await db`select from identity.allowance`).length, 0);
  assert.equal((await root`select from pilot.devices where active`).length, 6);
  const [heldNotice] = await db`select id from identity.notice order by id limit 1`;
  await assert.rejects(
    deliverNotices({
      ...services,
      capture(mail) {
        if (mail.id === heldNotice?.id) throw new Error("test capture unavailable");
        services.capture(mail);
      },
    }),
    /incomplete/,
  );
  const delivered = async () => (await db`select from identity.notice where delivered`).length;
  assert.equal(await delivered(), 5);
  await deliverNotices(services);
  assert.equal(await delivered(), 6);
  await db`update identity.notice set delivered=false`;
  await deliverNotices(services);
  assert.equal(await delivered(), 6);
  assert.equal(messages.length, 6);
  assert.ok(
    messages.every(
      (m) => m.body.includes("https://portal.invalid/device") && m.to === six.email && !m.code,
    ),
  );
  for (const item of six.devices)
    assert.equal(
      messages.filter(
        (m) => m.body.includes(reference(item.device)) && m.subject === "CLI device connected",
      ).length,
      1,
    );
  const check = (token: string | undefined) => host({ action: "check", token });
  const old = tokens[0];
  const rotate = await host({ action: "rotate", token: old });
  assert.equal(rotate.status, 200);
  const rotated = credential.extend({ expires_in: z.int().positive() }).parse(await rotate.json());
  services.ledger = true;
  assert.equal((await inspect()).status, 403);
  assert.equal(
    (await host({ action: "limits", scope, token: rotated.access_token, version: "usage-1" }))
      .status,
    200,
  );
  delete services.ledger;
  tokens[0] = rotated.access_token;
  assert.equal((await check(old)).status, 403);
  const admissions = tokens.map((token) => ({
    action: "admit",
    operation: crypto.randomUUID(),
    token,
    selected: true,
  }));
  const attempts = await Promise.all(admissions.map(host));
  assert.equal(attempts.filter((r) => r.ok).length, 1);
  assert.equal(attempts.filter((r) => r.status === 409).length, 5);
  const winner = attempts.findIndex((r) => r.ok);
  const accepted = admissions[winner];
  assert.ok(accepted);
  assert.deepEqual(await (await host(accepted)).json(), await attempts[winner]?.json());
  assert.deepEqual(await (await host({ ...accepted, token: tokens[(winner + 1) % 6] })).json(), {
    error: "conflict",
  });
  assert.equal((await db`select from identity.allowance`).length, 1);
  const active = await check(tokens[0]);
  const { device } = z.object({ device: z.uuid() }).parse(await active.json());
  const activity = (await view()).devices.find((d) => d.device === device)?.activity;
  const original = six.devices.find((d) => d.device === device)?.activity;
  assert.ok(original && activity && activity > original);
  services.ledger = true;
  await root`update pilot.devices set active=false where device=${device}`;
  for (const operation of [
    { action: "check" },
    { action: "limits", version: "usage-1", scope },
    { action: "rotate" },
    { action: "admit", operation: crypto.randomUUID(), selected: true },
  ]) {
    assert.equal((await host({ ...operation, token: tokens[0] })).status, 403);
  }
  assert.equal(
    (
      await host({
        action: "limits",
        version: "usage-1",
        scope: scope.toUpperCase(),
        token: tokens[1],
      })
    ).status,
    200,
  );
  delete services.ledger;
  assert.equal((await browser({ action: "revoke", device }, other)).status, 403);
  assert.equal((await browser({ action: "revoke", device })).status, 200);
  assert.equal((await check(tokens[0])).status, 403);
  assert.equal((await check(tokens[1])).status, 200);
  assert.equal((await view()).devices.length, 5);
  assert.ok(tokens[2]);
  await root`update identity.session set "expiresAt"=now() where token=${tokens[2]}`;
  await deliverNotices(services);
  assert.equal((await root`select from pilot.devices where active`).length, 4);
  assert.equal((await host({ action: "rotate", token: tokens[2] })).status, 403);
  assert.equal(messages.length, 8);
  const report = (event: string, confirmed = true) =>
    signals`select identity.report(${scope},${event},clock_timestamp(),true,${confirmed})`;
  await report(crypto.randomUUID(), false);
  assert.equal((await view()).sharing, "clear");
  const event = crypto.randomUUID();
  await report(event);
  await report(crypto.randomUUID());
  assert.equal((await view()).sharing, "warn");
  assert.equal((await browser({ action: "acknowledge" })).status, 200);
  assert.equal((await view()).acknowledged, true);
  assert.equal((await browser({ action: "acknowledge" })).status, 409);
  await signals`select identity.report(${scope},${crypto.randomUUID()},clock_timestamp()-interval '1 hour',true,true)`;
  await report(event);
  assert.equal((await view()).sharing, "warn");
  await report(crypto.randomUUID());
  assert.equal((await view()).sharing, "verify");
  assert.equal((await check(tokens[1])).status, 403);
  const paused = await begin();
  assert.equal((await paused.inspect()).status, 200);
  assert.equal((await paused.decide()).status, 403);
  assert.equal((await browser({ action: "revoke", device: "all" })).status, 200);
  assert.equal((await view()).devices.length, 0);
  assert.equal((await root`select from pilot.devices where active`).length, 0);
  await deliverNotices(services);
  assert.equal(messages.length, 12);
  assert.equal((await host(accepted)).status, 403);
  for (const item of six.devices)
    assert.equal(
      messages.filter(
        (m) => m.body.includes(reference(item.device)) && m.subject === "CLI device disconnected",
      ).length,
      1,
    );
  const target = (await view(other)).scope;
  async function approve(cookie: string) {
    const grant = await begin(target);
    assert.ok((await grant.inspect(cookie)).ok);
    assert.ok((await grant.decide(true, cookie)).ok);
    await grant.due();
    return grant;
  }
  async function pair(cookie: string) {
    const linked = await approve(cookie);
    const active = credential.parse(await (await linked.poll()).json());
    assert.ok((await check(active.access_token)).ok);
    return { active, pending: await approve(cookie) };
  }
  // Lose the successful response. A retry only identifies the prior grant.
  const uncertain = await approve(other);
  const lost = await uncertain.poll();
  assert.ok(lost.ok);
  await lost.body?.cancel();
  assert.deepEqual(await (await uncertain.poll()).json(), {
    error: "invalid_grant",
    receipt: uncertain.challenge,
  });
  const [orphan] = (await view(other)).devices;
  assert.ok(orphan);
  assert.equal((await browser({ action: "revoke", device: orphan.device }, other)).status, 200);
  const previous = await pair(other);
  await root`update identity.challenge set sent=sent-interval '1 minute' where email=${email}`;
  const recovery = { ...send, recovery: true };
  assert.ok((await request(recovery)).ok);
  const recoveryCode = messages.pop()?.code;
  assert.ok((await request(send)).ok);
  const loginCode = messages.pop()?.code;
  const fresh =
    (await request({ ...recovery, action: "verify", otp: recoveryCode })).headers
      .get("set-cookie")
      ?.split(";")[0] ?? "";
  assert.equal((await request({ ...send, action: "verify", otp: loginCode })).status, 400);
  assert.equal((await request(send)).status, 429);
  assert.equal((await check(previous.active.access_token)).status, 403);
  assert.equal((await previous.pending.poll()).status, 400);
  assert.equal((await view(fresh)).devices.length, 0);
  // A held connection notice cannot block other pairs or let its disconnect overtake it.
  await root.begin(async (tx) => {
    await tx`select from identity.notice where device=${orphan.device} and connected for update`;
    await deliverNotices(services);
    assert.ok(!messages.some((m) => m.body.includes(reference(orphan.device))));
    assert.equal(messages.length, 14);
  });
  await deliverNotices(services);
  assert.deepEqual(
    messages.filter((m) => m.body.includes(reference(orphan.device))).map((m) => m.subject),
    ["CLI device connected", "CLI device disconnected"],
  );
  // A page boundary never limits the number of personal terminals.
  await root`with sessions as (insert into identity.session(id,"userId",token,"createdAt","updatedAt","expiresAt")
    select gen_random_uuid(),principal,gen_random_uuid(),now(),now(),now()+interval '1 hour'
    from identity.member,generate_series(1,${devicePageSize + 1}) where scope=${target} returning id,"userId")
    insert into identity.connection(principal,session_id,label,challenge,proof)
    select "userId",id,'Portable',gen_random_uuid(),sha256(convert_to(id,'UTF8')) from sessions`;
  const page = await view(fresh);
  assert.equal(page.devices.length, devicePageSize);
  assert.ok(page.next);
  const last = devicePage.parse(
    await (await browser({ action: "devices", after: page.next }, fresh)).json(),
  );
  assert.equal(last.devices.length, 1);
  assert.equal(last.next, null);
  assert.ok(last.devices.every((item) => item.device > (page.next ?? "")));
  assert.equal((await browser({ action: "revoke", device: "all" }, fresh)).status, 200);
  assert.equal(
    (
      await request(
        { action: "devices", after: page.next, revision: page.revision, scope: page.scope },
        fresh,
      )
    ).status,
    409,
  );
  // A disabled member cannot receive queued notices, even after reactivation.
  await db`update identity.notice set delivered=false where device=${device}`;
  await root`update identity.member set active=false where scope=${scope}`;
  const held = lab(db);
  await deliverNotices(held.services);
  assert.ok(!held.messages.some((m) => m.to === six.email));
  await root`update identity.member set active=true where scope=${scope}`;
  await deliverNotices(held.services);
  assert.ok(!held.messages.some((m) => m.to === six.email));
  assert.equal(
    (await db`select from identity.notice where device=${device} and suppressed`).length,
    2,
  );
  await root`update identity.member set checks=0 where scope=${target}`;
  await pair(fresh);
  const pending = await begin(target);
  assert.ok((await pending.inspect(fresh)).ok);
  console.log(
    "Device approval, private probes, six shared clients, revocation and notification replay passed",
  );
}
