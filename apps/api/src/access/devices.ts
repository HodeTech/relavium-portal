import {
  type CustomerAction,
  devicePage,
  devicePageSize,
  hostAction,
  reference,
  review,
} from "@portal/contracts";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { personal } from "../ledger/desks.ts";
import { type Auth, type DB, type LocalServices, refuse, reply } from "./common.ts";

type Host = z.infer<typeof hostAction>;
type Decision = Extract<CustomerAction, { action: "review" | "decide" | "revoke" | "acknowledge" }>;
const stamp = (col: "activity" | "expiresAt") =>
  sql`floor(extract(epoch from ${sql.identifier(col)})*1000)::float8`;
// The caller holds the member lock. Session removal also retires the pilot device.
export async function expireDevices(db: DB, id: string) {
  return (
    await db.execute(sql`delete from identity.session s using identity.connection c
    where s.id=c.session_id and s."userId"=${id} and c.principal=${id} and s."expiresAt"<=clock_timestamp()`)
  ).count;
}
export async function connected(db: DB, id: string, after?: string) {
  const cursor = after ? sql`and device>${after}` : sql``;
  const devices = Array.from(
    await db.execute(sql`select device,label,${stamp("activity")} as activity
 from identity.connection c join identity.session s on s.id=c.session_id and s."userId"=c.principal
 where principal=${id} and "expiresAt">clock_timestamp()
 ${cursor} order by device limit ${devicePageSize + 1}`),
  );
  const more = devices.length > devicePageSize;
  if (more) devices.pop();
  return devicePage.parse({ devices, next: more ? devices.at(-1)?.device : null });
}
async function revoke(db: DB, id: string, input: Extract<Decision, { action: "revoke" }>) {
  const all = input.device === "all";
  const deviceFilter = all ? sql`` : sql`and device=${input.device}`;
  const result = await db.execute(sql`delete from identity.session s using identity.connection c
  where c.principal=${id} and s."userId"=${id} and s.id=c.session_id ${deviceFilter}`);
  if (all)
    await db.execute(
      sql`delete from identity."deviceCode" where "userId"=${id} or target=${input.scope}`,
    );
  if (!all && !result.count) return refuse();
  return reply({ revoked: true });
}
export async function decide(db: DB, auth: Auth, headers: Headers, id: string, input: Decision) {
  if (input.action === "acknowledge") {
    const changed = await db.execute(
      sql`update identity.member set warned_at=clock_timestamp(),revision=revision+1 where principal=${id} and sharing='warn' and warned_at is null`,
    );
    if (!changed.count) return refuse("conflict", 409);
    return reply({ ok: true });
  }
  if (input.action === "revoke") {
    return revoke(db, id, input);
  }
  if (input.action === "review") {
    const [guard] = await db.execute(sql`update identity.member set
   checks=case when checked_at>clock_timestamp()-interval '1 minute' then checks+1 else 1 end,
   checked_at=case when checked_at>clock_timestamp()-interval '1 minute' then checked_at else clock_timestamp() end
   where principal=${id} returning checks`);
    if (!guard || z.int().parse(guard.checks) > 10) return refuse("throttled", 429);
  }
  const lookup =
    input.action === "review" ? sql`"userCode"=${input.code}` : sql`challenge=${input.challenge}`;
  const [row] =
    await db.execute(sql`select challenge,label,"userCode","userId",${stamp("expiresAt")} as expires from identity."deviceCode"
 where ${lookup}
 and status='pending' and ("userId" is null or "userId"=${id}) and (target is null or target=${input.scope})
 and "expiresAt">clock_timestamp() for update`);
  if (!row) return refuse("device", 403);
  if (input.action === "review") {
    const data = await auth.api.deviceVerify({ headers, query: { user_code: input.code } });
    if (data.client_id !== "relavium-cli") throw new Error("denied");
    return reply(
      review.parse({ challenge: row.challenge, label: row.label, expires: row.expires }),
    );
  }
  if (row.userId !== id) return refuse();
  const body = { userCode: z.string().parse(row.userCode) };
  if (input.approve) await auth.api.deviceApprove({ headers, body });
  else await auth.api.deviceDeny({ headers, body });
  return reply({ approved: input.approve });
}
const fingerprint = (value: string) => sql`sha256(convert_to(${value},'UTF8'))`;
async function poll(db: DB, auth: Auth, input: Extract<Host, { action: "poll" | "cancel" }>) {
  const proof = input.device_code;
  // Lock the owner before a bound challenge, matching browser revocation order.
  const [member] = await db.execute(sql`select principal,active,sharing from identity.member
 where principal=(select "userId" from identity."deviceCode" where "deviceCode"=${proof}) for update`);
  const [row] =
    await db.execute(sql`select challenge,"userId",label,status,"expiresAt"<=clock_timestamp() as expired,
 next_poll>clock_timestamp() as early from identity."deviceCode" where "deviceCode"=${proof} for update`);
  if (!row) {
    const [receipt] = await db.execute(
      sql`select challenge from identity.connection where proof=${fingerprint(proof)}`,
    );
    return receipt
      ? reply({ error: "invalid_grant", receipt: receipt.challenge }, 400)
      : refuse("invalid_grant", 400);
  }
  if (row.status === "denied") return refuse("access_denied", 400);
  if (row.status === "cancelled")
    return input.action === "cancel" ? reply({ cancelled: true }) : refuse("invalid_grant", 400);
  if (row.expired) return refuse("expired_token", 400);
  if (input.action === "cancel") {
    await db.execute(
      sql`update identity."deviceCode" set status='cancelled' where challenge=${row.challenge}`,
    );
    return reply({ cancelled: true });
  }
  // Binding may commit between the two reads. Retry in lock order on the next poll.
  const newlyBound = row.userId && !member;
  if (row.early || row.status === "pending" || newlyBound) {
    const deferPoll = async () => {
      const [updated] = await db.execute(sql`update identity."deviceCode" set
    "pollingInterval"="pollingInterval"+${row.early ? 5000 : 0},
    next_poll=clock_timestamp()+("pollingInterval"+${row.early ? 5000 : 0})*interval '1 ms'
    where challenge=${row.challenge} returning "pollingInterval"/1000 as seconds`);
      if (!updated || z.int().parse(updated.seconds) > 60) {
        await db.execute(
          sql`update identity."deviceCode" set status='denied' where challenge=${row.challenge}`,
        );
        return refuse("access_denied", 400);
      }
      return reply(
        { error: row.early ? "slow_down" : "authorization_pending", interval: updated.seconds },
        400,
      );
    };
    return deferPoll();
  }
  if (!member?.active || member.principal !== row.userId || member.sharing === "verify")
    return refuse("access_denied", 400);
  const token = await auth.api.deviceToken({
    body: { grant_type: input.grant_type, device_code: proof, client_id: input.client_id },
  });
  const added =
    await db.execute(sql`insert into identity.connection(principal,label,challenge,session_id,proof)
 select ${member.principal},${row.label},${row.challenge},id,${fingerprint(proof)}
 from identity.session where token=${token.access_token} and "userId"=${member.principal}`);
  if (added.count !== 1) throw new Error("unavailable");
  return reply({ ...token, receipt: row.challenge });
}

export async function activeDevice(db: DB, token: string) {
  const [owner] = await db.execute(sql`select principal,scope,sharing from identity.member
 where active and principal=(select "userId" from identity.session where token=${token}) for update`);
  if (!owner) return;
  await expireDevices(db, z.string().parse(owner.principal));
  if (owner.sharing === "verify") return;
  const [link] =
    await db.execute(sql`update identity.connection c set activity=clock_timestamp() from identity.session s
 where c.principal=${owner.principal} and s.id=c.session_id and s."userId"=c.principal and s.token=${token}
 and s."expiresAt">clock_timestamp() and metering.device_active(${owner.scope},c.device) returning c.device,c.session_id`);
  if (!link) return;
  return { owner, link };
}

async function use(db: DB, auth: Auth, input: Extract<Host, { token: string }>) {
  const context = await activeDevice(db, input.token);
  if (!context) return refuse();
  const { owner, link } = context;
  if (input.action === "limits") {
    if (input.scope !== owner.scope) return refuse();
    return reply(
      await personal(
        db,
        z.string().parse(owner.principal),
        input.scope,
        z.string().parse(link.session_id),
      ),
    );
  }
  if (input.action === "rotate") {
    const next = await (await auth.$context).internalAdapter.createSession(
      z.string().parse(owner.principal),
    );
    await db.execute(
      sql`update identity.connection set session_id=${next.id} where device=${link.device}`,
    );
    await db.execute(sql`delete from identity.session where id=${link.session_id}`);
    return reply({
      access_token: next.token,
      expires: next.expiresAt.getTime(),
      expires_in: Math.floor((next.expiresAt.getTime() - next.createdAt.getTime()) / 1000),
    });
  }
  if (input.action === "admit") {
    // One synthetic unit for the whole account. No model call or financial posting.
    const claimed = await db.execute(
      sql`insert into identity.allowance values(${owner.principal},${input.operation},${link.device}) on conflict do nothing`,
    );
    if (!claimed.count) {
      const [prior] = await db.execute(
        sql`select operation,device from identity.allowance where principal=${owner.principal}`,
      );
      if (prior?.operation !== input.operation) return refuse("limit", 409);
      if (prior.device !== link.device) return refuse("conflict", 409);
    }
  }
  return reply({ scope: owner.scope, device: link.device });
}
export async function host(
  db: DB,
  auth: Auth,
  _headers: Headers,
  body: unknown,
  services: { ledger?: boolean },
) {
  const parsed = hostAction.safeParse(body);
  if (!parsed.success) return refuse("invalid", 400);
  const input = parsed.data;
  if (input.action === "limits" && !services.ledger) return refuse();
  if (input.action === "poll" || input.action === "cancel") return poll(db, auth, input);
  if (input.action !== "start") return use(db, auth, input);
  if (
    input.target &&
    !(await db.execute(sql`select from identity.member where scope=${input.target} and active`))
      .length
  )
    return refuse("device", 403);
  const issued = await auth.api.deviceCode({ body: { client_id: input.client_id } });
  const [saved] = await db.execute(
    sql`update identity."deviceCode" set label=${input.label},target=${input.target ?? null} where "deviceCode"=${issued.device_code} returning challenge`,
  );
  if (!saved) throw new Error("unavailable");
  return reply({
    challenge: saved.challenge,
    user_code: issued.user_code,
    device_code: issued.device_code,
    interval: issued.interval,
    verification_uri: issued.verification_uri,
    expires_in: issued.expires_in,
  });
}

// Local outbox. The private sink deduplicates by notice ID across retries.
export async function deliverNotices(services: LocalServices) {
  const failed = new Set<string>();
  await services.database.begin(async (db) => {
    await db`set local lock_timeout='2s'`;
    await db`set local statement_timeout='3s'`;
    // Retire idle connections even if neither the terminal nor the browser returns.
    await db`with owners as materialized (
      select principal from identity.member m where exists (
        select from identity.connection c join identity.session s on c.session_id=s.id
        where c.principal=m.principal and s."expiresAt"<=now()
      ) order by principal limit 100 for update skip locked
    ) delete from identity.session s using identity.connection c, owners o
      where c.principal=o.principal and c.session_id=s.id and s."expiresAt"<=now()`;
    await db`delete from identity."deviceCode" where id in (
      select id from identity."deviceCode" where "expiresAt"<now()-interval '10 minutes'
      order by "expiresAt" limit 100 for update skip locked
    )`;
    // Two bounded passes let a disconnect follow its own connection without overtaking a locked row.
    for (let pass = 0; pass < 2; pass++) {
      const events =
        await db`select n.id,n.connected,c.device,c.label,m.language,p.email from identity.notice n
 join identity.connection c on n.device=c.device join identity.member m using(principal) join identity.principal p on p.id=m.principal
 where m.active and not n.delivered and not n.suppressed
 and (n.connected or not exists (select from identity.notice first_notice
  where first_notice.device=n.device and first_notice.connected and not first_notice.delivered and not first_notice.suppressed))
 order by n.connected desc,n.id limit 100 for update of m,n skip locked`;
      if (!events.length) break;
      for (const row of events) {
        if (failed.has(row.id)) continue;
        try {
          services.capture({
            purpose: row.connected ? "device-connected" : "device-disconnected",
            id: row.id,
            to: row.email,
            language: row.language,
            label: row.label,
            deviceRef: reference(row.device),
          });
        } catch {
          failed.add(row.id);
          continue;
        }
        await db`update identity.notice set delivered=true where id=${row.id}`;
      }
    }
  });
  if (failed.size) throw new Error("Local notice capture incomplete");
}
