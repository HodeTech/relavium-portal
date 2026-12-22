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
import { verifySnapshot } from "./fixtures/owners.ts";
import { examples } from "./money.ts";

const { socket } = environment();
const cache = await mirror(process.argv[3]);
const connect = (username: string) =>
  postgres({ host: socket, database: "postgres", username, max: 8, onnotice() {} });
const root = connect("pilot"),
  db = connect("p_meter"),
  peer = connect("p_meter");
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
  for (const s of [owner, other]) {
    await a.record(s, "start", term());
    await a.record(s, "fund", purchase());
    await a.record(s, "consent", enable);
    await a.repair(s);
  }
  const r = request(one, "order", 5000000, now, "manual", 2),
    q = request(two, "other", 5000000, now, "manual", 2);
  await assert.rejects(a.record(other, "reserve", r), /owner/);
  await assert.rejects(db`delete from metering.journal`);
  const race = await Promise.allSettled([
    a.record(owner, "first", r),
    b.record(owner, "second", q),
  ]);
  assert.equal(race.filter((x) => x.status === "fulfilled").length, 1);
  const win = race[0]?.status === "fulfilled" ? r : q;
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
  const bills = await Promise.all([
    a.record(owner, "bill", settle(second, 2500000)),
    b.record(owner, "bill", settle(second, 2500000)),
  ]);
  assert.equal(bills.filter((x) => x.fresh).length, 1);
  await assert.rejects(a.record(owner, "bill-different", settle(second)));
  assert.equal(periods(await a.inspect(owner), now).daily.paid, 60000000);
  assert.equal((await b.inspect(other)).lots.get("cash")?.spent, 0);
  const expire = request(two, "expire", 1, now, "eligible", 2);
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
  const pro = await seed("pro");
  const [d, e] = await devices("pro");
  await a.record(pro, "plan", term("Pro"));
  await a.repair(pro);
  const batch = Array.from({ length: 15 }, (_, i) =>
    request(i % 2 ? d : e, `burst-${i}`, 200000, now),
  );
  await Promise.all(batch.map((r) => a.record(pro, r.operation, r)));
  const [lead, ...rest] = batch;
  assert.ok(lead);
  await a.record(pro, "first", dispatch(lead));
  await a.record(pro, "sent", { type: "sent", ...target(lead) });
  await Promise.all(
    rest.map(async (r) => {
      const gateway = r.device === d ? a : b;
      await gateway.record(pro, `submit-${r.operation}`, dispatch(r));
      await gateway.record(pro, `sent-${r.operation}`, { type: "sent", ...target(r) });
    }),
  );
  const group = windows(await a.inspect(pro), now);
  assert.equal(group.five?.held, 3000000);
  assert.equal(group.five?.reset, now + 18000000);
  await assert.rejects(a.record(pro, "excess", request(d, "overspend", 500001, now)), /smaller/);
}
async function restore() {
  const [row] = await root`select scope from identity.member where principal='left'`;
  assert.ok(row);
  const s = String(row.scope);
  now = epoch + 18000000 + 60000;
  const [, two] = await devices("left");
  const pending = request(two, "pending", 18750, epoch + 60000, "eligible", 2);
  assert.equal((await a.inspect(s)).operations.get("pending")?.status, "unknown");
  await a.repair(s);
  assert.equal((await b.record(s, "unknown", dispatch(pending))).send, false);
  await b.record(s, "paid", settle(pending));
  const book = await a.inspect(s);
  assert.equal(windows(book, now).monthly.used, 18750);
  assert.equal(windows(book, now).five?.reset, null);
  assert.equal(book.lots.get("cash")?.spent, 60000000);
  await root`delete from identity.session where "userId"='left'`;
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
  } else await restore();
  console.log(
    "Private usage journal passed",
    process.argv[2],
    process.argv[3] ? "Redis" : "memory",
  );
} finally {
  await Promise.all([db.end(), peer.end(), root.end(), cache.close()]);
}
