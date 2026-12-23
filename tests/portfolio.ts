import assert from "node:assert/strict";
import { drizzle } from "drizzle-orm/postgres-js";
import type postgres from "postgres";
import { personal } from "../apps/api/src/ledger/desks.ts";
import { day } from "../apps/api/src/ledger/model.ts";
import { accountView } from "../packages/contracts/src/access.ts";
import type { StaffView } from "../packages/contracts/src/staff.ts";
import { lab, sessionCookie } from "./fixtures/identity.ts";
import { request } from "./fixtures/ledger.ts";
import { simulation } from "./money.ts";

// Optional scale check after the cold restart. Replay one verified pattern under
// distinct principals, devices and constrained roles on the disposable writer.
export async function portfolioLoad(
  root: postgres.Sql,
  identity: postgres.Sql,
  read: () => Promise<StaffView>,
) {
  const start = Date.UTC(2025, 0, 1);
  const sample = simulation("Free", start);
  const pattern = crypto.randomUUID();
  for (let d = 0; d < 28; d++) {
    const at = start + d * day;
    const r = request(pattern, `included-${d}`, d % 7 === 6 ? 12500 : 18750, at);
    sample.run(r, at);
  }
  assert.equal(sample.book().attempts.size, 28);
  const [opening, ...usage] = sample.rows;
  assert.ok(opening);
  const body = JSON.stringify(usage);
  await root`insert into identity.principal select x,x||'@example.invalid','sample',null,true,'2025-01-01',now() from (select 'sample_'||generate_series(1,2500) x) a`;
  await root`insert into identity.member(principal,language) select id,'en' from identity.principal where id ~ '^sample_[0-9]+$'`;
  await root`insert into identity.session(id,"userId",token,"expiresAt","createdAt","updatedAt") select principal,principal,principal,now()+interval '1 hour',now(),now() from identity.member where principal ~ '^sample_[0-9]+$'`;
  const batch =
    await root`insert into identity.connection(principal,label,challenge,proof,session_id) select principal,'sample',gen_random_uuid(),gen_random_uuid()::text::bytea,principal from identity.member where principal ~ '^sample_[0-9]+$' returning principal, device`;
  assert.equal(batch.length, 2500);
  const owners =
    await root`select principal,scope from identity.member where principal ~ '^sample_[0-9]+$'`;
  const scopes = new Map(owners.map((x) => [x.principal, x.scope]));
  // The fixture custodian switches to the corresponding test role for each insert.
  for (const { principal, device } of batch) {
    const scope = scopes.get(principal);
    await root.begin(async (tx) => {
      await tx`create role ${tx(principal)} in role p_gateway`;
      await tx`insert into pilot.authority(principal,scope,purpose) values(${principal},${scope},'p_gateway')`;
      // Synthetic historical term. Only the scoped account producer may choose its clock.
      const writer = `account_${principal}`;
      await tx`create role ${tx(writer)} in role p_account`;
      await tx`insert into pilot.authority(principal,scope,purpose) values(${writer},${scope},'p_account')`;
      await tx`set local session authorization ${tx(writer)}`;
      await tx`insert into metering.journal(scope,sequence,body,result) values(${scope},1,${opening.body.replace('"fixture"', JSON.stringify(writer))},${opening.result})`;
      await tx`set local session authorization ${tx(principal)}`;
      await tx`insert into metering.journal(scope,sequence,body,result)
     select ${scope},sequence, replace(replace(body,${pattern},${device}),'"fixture"',${JSON.stringify(principal)}),result
     from json_to_recordset(${body}::text::json) as lines(sequence integer, body text, result text) order by sequence`;
    });
  }
  await root`analyze metering.journal`;
  await root`analyze metering.costs`;
  const started = performance.now();
  const before = await read();
  console.log("Owner portfolio read in ms", Math.round(performance.now() - started));
  assert.ok(
    before.budget?.previous.some((m) => m.month === "2025-01" && m.parts === 1250 * 24000000),
  );
  const existing = await drizzle(identity).transaction((db) =>
    personal(db, "sample_1", scopes.get("sample_1"), "sample_1"),
  );
  assert.equal(existing.next, "included");
  assert.equal(existing.sequence, 85);
  const { request: call, offer, services } = lab(identity);
  services.ledger = true;
  offer("after-alert@example.invalid", "after-alert");
  const cookie = sessionCookie(
    await call({ action: "login", issuer: "github", language: "en" }),
    "customer",
  );
  const active = accountView.parse(await (await call({ action: "view" }, cookie)).json());
  assert.equal(active.usage?.next, "included");
  assert.equal(active.plan, "Free");
  assert.deepEqual((await read()).budget?.previous, before.budget?.previous);
  console.log(
    "Verified 2,500 Free accounts, $1,250 prior-month alert, retained access and enrollment",
  );
}
