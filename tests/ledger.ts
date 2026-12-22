import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import postgres from "postgres";
import { meter } from "../apps/api/src/ledger/store.ts";
import { periods, windows } from "../apps/api/src/ledger/windows.ts";
import { environment } from "./environment.ts";
import {
  dispatch,
  enable,
  epoch,
  purchase,
  request,
  settle,
  target,
  term,
} from "./fixtures/ledger.ts";
import { mirror } from "./fixtures/mirror.ts";
import { verifyOwners, verifySnapshot } from "./fixtures/owners.ts";
import { examples } from "./money.ts";

const { socket } = environment();
const cache = await mirror(process.argv[3]);
const connect = (username: string) =>
  postgres({ host: socket, database: "postgres", username, max: 8, onnotice() {} });
const root = connect("pilot"),
  db = connect("left_gateway"),
  peer = connect("left_gateway");
const pools = [db, peer];
function service(person: string, role: string) {
  const pool = connect(`${person}_${role}`);
  pools.push(pool);
  return meter(pool, cache, () => now);
}
let now = epoch;
const a = meter(db, cache, () => now),
  b = meter(peer, cache, () => now);
async function seed(person: string) {
  await root`insert into identity.principal values(${person},${`${person}@example.invalid`},'test',null,true,now(),now())`;
  const [row] =
    await root`insert into identity.member(principal,language) values(${person},'en') returning scope`;
  assert.ok(row);
  for (const id of [person, `${person}-other`]) {
    await root`insert into identity.session(id,"userId",token,"expiresAt","createdAt","updatedAt") values(${id},${person},${id},now()+interval '1 hour',now(),now())`;
    await root`insert into identity.connection(principal,label,challenge,proof,session_id) values(${person},'sample',gen_random_uuid(),gen_random_uuid()::text::bytea,${id})`;
  }
  for (const purpose of ["gateway", "account", "receipts", "correct"]) {
    const login = `${person}_${purpose}`,
      role = `p_${purpose}`;
    await root`create role ${root(login)} login in role ${root(role)}`;
    await root`insert into pilot.authority(principal,scope,purpose) values(${login},${row.scope},${role})`;
  }
  return String(row.scope);
}
async function devices(person: string) {
  const [first, next] =
    await root`select device from identity.connection where principal=${person} order by session_id`;
  assert.ok(first && next);
  return [String(first.device), String(next.device)] as const;
}
async function races() {
  const owner = await seed("left"),
    other = await seed("right");
  const [one, two] = await devices("left");
  for (const [s, person] of [
    [owner, "left"],
    [other, "right"],
  ] as const) {
    const account = service(person, "account");
    await account.record(s, "start", term());
    await service(person, "receipts").record(s, "fund", purchase());
    await account.record(s, "consent", enable);
    await service(person, "gateway").repair(s);
  }
  const r = request(one, "order", 5000000, now, "manual", 2),
    q = request(two, "other", 5000000, now, "manual", 2);
  await assert.rejects(a.record(other, "reserve", r), /owner/);
  await assert.rejects(a.record(owner, "purpose", purchase("bad")));
  await assert.rejects(a.inspect(other));
  assert.equal((await db`select * from metering.journal where scope=${other}`).length, 0);
  await root`update pilot.authority set active=false where principal='left_gateway'`;
  await assert.rejects(a.inspect(owner));
  await root`update pilot.authority set active=true where principal='left_gateway'`;
  await assert.rejects(db`delete from metering.journal`);
  const race = await Promise.allSettled([
    a.record(owner, "first", r),
    b.record(owner, "second", q),
  ]);
  assert.equal(race.filter((x) => x.status === "fulfilled").length, 1);
  const win = race[0]?.status === "fulfilled" ? r : q;
  const failed = meter(
    db,
    {
      ...cache,
      get: async () => {
        throw new Error("lost ack");
      },
    },
    () => now,
  );
  await assert.rejects(failed.record(owner, "send", dispatch(win)), /lost ack/);
  assert.equal((await a.inspect(owner)).attempts.get(win.attempt)?.status, "reserved");
  await assert.rejects(a.record(owner, "send", dispatch(win)), /cache/);
  await a.repair(owner);
  const sends = await Promise.all([
    a.record(owner, "send", dispatch(win)),
    b.record(owner, "send", dispatch(win)),
  ]);
  assert.equal(sends.filter((x) => x.send).length, 1);
  await assert.rejects(b.record(owner, "again", dispatch(win)));
  assert.equal(windows(await a.inspect(owner), now).five?.reset, null);
  cache.clear();
  await assert.rejects(
    a.record(owner, "cold", request(two, "cold", 100, now, "eligible", 2)),
    /cache/,
  );
  await b.repair(owner);
  await assert.rejects(a.record(owner, "double", q));
  await assert.rejects(b.record(owner, "stop", { type: "cancel", ...target(win) }));
  await assert.rejects(
    a.record(owner, "another", { ...win, attempt: "new", replaces: win.attempt }),
  );
  await a.record(owner, "proof", { type: "void", ...target(win), proof: "never-ran" });
  const second = { ...win, attempt: "replace", replaces: win.attempt };
  await a.record(owner, "new", second);
  assert.ok((await a.record(owner, "submit", dispatch(second))).send);
  await assert.rejects(a.record(owner, "over", settle(second, 5000001)), /overrun/);
  await cache.set(`private:ledger-1:${owner}`, "wrong");
  const bills = await Promise.all([
    a.record(owner, "bill", settle(second, 2500000)),
    b.record(owner, "bill", settle(second, 2500000)),
  ]);
  assert.equal(bills.filter((x) => x.fresh).length, 1);
  const repeat = await a.record(owner, "redelivery", settle(second, 2500000));
  assert.equal(repeat.fresh, false);
  assert.equal(repeat.settlement?.customer, 60000000);
  const correct = service("left", "correct");
  const change = {
    type: "correct",
    reason: "meter-error",
    lot: "cash",
    attempt: second.attempt,
    verifiedOvercharge: "4.000000",
    amountUSD: "2.000000",
  };
  const corrections = await Promise.all([
    correct.record(owner, "adjust", change),
    correct.record(owner, "repeat", change),
  ]);
  assert.equal(corrections.filter((x) => x.fresh).length, 1);
  assert.equal((await a.inspect(owner)).lots.get("cash")?.restored, 20000000);
  await assert.rejects(a.record(owner, "bill-different", settle(second)));
  assert.equal(periods(await a.inspect(owner), now).daily.paid, 60000000);
  assert.equal((await service("right", "gateway").inspect(other)).lots.get("cash")?.spent, 0);
  const expire = request(two, "expire", 1, now, "eligible", 2);
  await assert.rejects(a.record(owner, "expires", expire), /cache/);
  await b.repair(owner);
  await a.record(owner, "expires", expire);
  now = expire.expires;
  await assert.rejects(a.record(owner, "late", dispatch(expire)), /expired/);
  await b.record(owner, "release", { type: "cancel", ...target(expire) });
  const last = request(two, "pending", 18750, now, "eligible", 2);
  await a.record(owner, "last", last);
  await a.record(owner, "unknown", dispatch(last));
  const book = await a.inspect(owner);
  assert.ok(windows(book, now).uncertain);
  await assert.rejects(
    a.record(owner, "more", request(one, "more", 1, now, "eligible", 2)),
    /pending/,
  );
  const independent = request(one, "separate", 1, now, "manual", 2);
  await b.record(owner, "other-funds", independent);
  await b.record(owner, "send-other", dispatch(independent));
  await b.record(owner, "other-result", settle(independent, 0));
  assert.ok(windows(await a.inspect(owner), now).uncertain);
  const pro = await seed("pro");
  const [d, e] = await devices("pro");
  const aPro = service("pro", "gateway"),
    bPro = service("pro", "gateway");
  await service("pro", "account").record(pro, "plan", term("Pro"));
  await aPro.repair(pro);
  const batch = Array.from({ length: 15 }, (_, i) =>
    request(i % 2 ? d : e, `burst-${i}`, 200000, now),
  );
  await Promise.all(batch.map((r) => aPro.record(pro, r.operation, r)));
  const [lead, ...rest] = batch;
  assert.ok(lead);
  await aPro.record(pro, "first", dispatch(lead));
  await aPro.record(pro, "sent", { type: "sent", ...target(lead) });
  await Promise.all(
    rest.map(async (r) => {
      const gateway = r.device === d ? aPro : bPro;
      await gateway.record(pro, `submit-${r.operation}`, dispatch(r));
      await gateway.record(pro, `sent-${r.operation}`, { type: "sent", ...target(r) });
    }),
  );
  const group = windows(await aPro.inspect(pro), now);
  assert.equal(group.five?.held, 3000000);
  assert.equal(group.five?.reset, now + 18000000);
  await assert.rejects(aPro.record(pro, "excess", request(d, "overspend", 500001, now)), /smaller/);
}
async function restore() {
  const [row] = await root`select scope from identity.member where principal='left'`;
  assert.ok(row);
  const s = String(row.scope);
  now = epoch + 18000000 + 60000;
  const [, two] = await devices("left");
  const pending = (await b.inspect(s)).operations.get("pending")?.request;
  assert.ok(pending);
  await assert.rejects(b.record(s, "unknown", dispatch(pending)), /owner/);
  assert.equal((await a.inspect(s)).operations.get("pending")?.status, "unknown");
  assert.equal((await root`select from identity.session`).length, 0);
  await root`update identity.member set active=false where principal='left'`;
  await assert.rejects(b.record(s, "redelivery", settle(pending)));
  await b.record(s, "paid", settle(pending));
  await root`update identity.member set active=true where principal='left'`;
  const book = await a.inspect(s);
  assert.equal(windows(book, now).monthly.used, 18750);
  assert.equal(windows(book, now).five?.reset, null);
  assert.equal(book.lots.get("cash")?.spent, 60000000);
  await root`insert into identity.session(id,"userId",token,"expiresAt","createdAt","updatedAt") values('fresh','left','fresh',now()+interval '1 hour',now(),now())`;
  const [newDevice] =
    await root`insert into identity.connection(principal,label,challenge,proof,session_id) values('left','new',gen_random_uuid(),gen_random_uuid()::text::bytea,'fresh') returning device`;
  assert.ok(newDevice);
  const fresh = request(String(newDevice.device), "fresh", 1, now, "eligible", 2);
  await assert.rejects(a.record(s, "new-device", fresh), /cache/);
  await a.repair(s);
  await a.record(s, "new-device", fresh);
  await assert.rejects(a.record(s, "after", request(two, "after", 1, now, "eligible", 2)), /owner/);
}
try {
  if (process.argv[2] === "seed") {
    examples();
    for (const file of readdirSync("packages/database/migrations").sort()) {
      await root.unsafe(readFileSync(`packages/database/migrations/${file}`, "utf8")).simple();
    }
    await races();
    await verifySnapshot(root, true);
    await verifyOwners(root, true);
  } else await restore();
  console.log(
    "Private usage journal passed",
    process.argv[2],
    process.argv[3] ? "Redis" : "memory",
  );
} finally {
  await Promise.all([...pools.map((p) => p.end()), root.end(), cache.close()]);
}
