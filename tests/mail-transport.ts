import assert from "node:assert/strict";
import { laboratory, privateTarget } from "../apps/api/src/mail/transport.ts";
import { mailRows } from "../packages/contracts/src/mail.ts";
import type { Setup } from "./checkout.ts";
import { routes } from "./fixtures/hodeconnect.ts";

export async function mailTransport() {
  const now = Date.now(),
    route = routes.identity;
  // Documentation-only values. No resolver, certificates or private route.
  const plan = {
    scope: route.scope,
    origin: "https://mail.example.test",
    address: "192.168.0.42",
    generation: 2,
    expires: now + 60000,
  };
  const target = privateTarget(route, plan, now);
  assert.equal(target.hostname, "mail.example.test");
  assert.equal(target.port, 443);
  assert(Object.isFrozen(target));
  for (const address of ["10.0.0.1", "172.16.0.1", "172.31.255.254", "192.168.255.254"])
    assert.equal(privateTarget(route, { ...plan, address }, now).address, address);
  for (const change of [
    { scope: routes.billing.scope },
    { generation: 0 },
    { expires: now + 5000 },
    { address: "127.0.0.1" },
    { address: "192.0.2.1" },
    { address: "172.32.0.1" },
    { address: "172.15.255.254" },
    { address: "192.169.0.1" },
    { address: "10.0.0.256" },
    { origin: "https://hodeconnect.invalid" },
    { origin: "http://mail.example.test" },
    { origin: "https://mail.example.test:3100" },
    { origin: "https://mail.example.test/v2" },
    { origin: "https://other@mail.example.test" },
    { origin: "https://mail.example.test?a=1" },
    { origin: "https://192.168.0.42" },
    { origin: "" },
    { origin: undefined },
    { redirect: true },
  ])
    assert.throws(() => privateTarget(route, { ...plan, ...change }, now));
  const marker = Buffer.from("fixture");
  const args = { port: 1, scope: route.scope, ca: marker, cert: marker, key: marker };
  for (const port of [1, 443, 65535])
    assert.equal(typeof laboratory({ ...args, port }), "function");
  for (const port of [0, 1.5, 65536]) assert.throws(() => laboratory({ ...args, port }));
  assert.throws(() => laboratory({ ...args, scope: "hodetech/relavium/portal-identity/staging" }));
  assert.throws(() => laboratory({ ...args, key: Buffer.alloc(0) }));
  const exchange = laboratory(args);
  const request = (url: string, scope: string) =>
    new Request(url, { redirect: "error", headers: { "x-hodeconnect-expected-scope": scope } });
  await assert.rejects(exchange(request("https://mail.example.test/v2/events", route.scope)), {
    kind: "configuration",
  });
  await assert.rejects(
    exchange(request("https://hodeconnect.invalid/v2/events", routes.device.scope)),
    { kind: "configuration" },
  );
}

export async function summaryChecks({ root, connect }: Pick<Setup, "root" | "connect">) {
  const account = connect("p_identity"),
    staff = connect("p_staff");
  try {
    const [m] = await root`select scope from identity.member where principal='letters'`;
    assert(m);
    const [customer] =
      await account`select mail.summary('letters-web',${m.scope}) as known,mail.summary('letters-web',gen_random_uuid()) as other,mail.summary('letters-web',null) as denied`;
    const results = mailRows.parse(customer?.known);
    assert(results.length && results.every((r) => r.family === "billing"));
    assert.equal(customer?.other, null);
    assert.equal(customer?.denied, null);
    const [session] =
      await root`select id from workforce.session where "userId"='owner' and "expiresAt">now() limit 1`;
    assert(session);
    const [owner] =
      await staff`select mail.summary(${session.id},null) as all_rows,mail.summary(${session.id},${m.scope}) as personal`;
    const total = mailRows.parse(owner?.all_rows);
    assert.equal(owner?.personal, null);
    assert.deepEqual(
      new Set(total.map((r) => r.family)),
      new Set(["identity", "device", "billing"]),
    );
    assert(total.some((r) => r.state === "cancelled"));
    assert(total.some((r) => r.state === "delivered"));
    assert(total.some((r) => r.state === "unknown" && !r.cancelling && r.family === "identity"));
    const count = total.filter((r) => r.family === "identity").reduce((sum, r) => sum + r.count, 0);
    const [expected] = await root`select count(*) as jobs from mail.job where family='identity'`;
    assert.equal(count, Math.min(100, Number(expected?.jobs)));
  } finally {
    await Promise.all([staff.end(), account.end()]);
  }
}
