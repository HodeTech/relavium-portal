import assert from "node:assert/strict";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import { Hono } from "hono";
import postgres from "postgres";
import { z } from "zod";

import { environment } from "./environment.ts";

const config = environment();
assert.equal(Bun.version, "1.5.0");
const db = postgres({
  host: config.socket,
  database: "postgres",
  username: "pilot",
  max: 1,
});
try {
  const rows = await drizzle(db).execute(
    sql`select current_setting('server_version_num') as version, inet_server_addr() as address`,
  );
  assert.equal(rows[0]?.version, "160016");
  assert.equal(rows[0]?.address, null);
} finally {
  await db.end();
}
const app = new Hono();
let pulls = 0;
let signals = 0;
const cancelled = Promise.withResolvers<void>();
const closed = Promise.withResolvers<void>();
app.get(
  "/",
  (c) =>
    new Response(
      new ReadableStream<Uint8Array>({
        start() {
          c.req.raw.signal.addEventListener("abort", () => {
            signals++;
            closed.resolve();
          });
        },
        async pull(x) {
          pulls++;
          x.enqueue(new Uint8Array(65536));
          await Bun.sleep(1);
        },
        cancel() {
          signals++;
          cancelled.resolve();
        },
      }),
    ),
);
app.get("/ok", (c) => c.json(z.literal(true).parse(true)));
const server = Bun.serve({ hostname: config.hostname, port: 0, fetch: app.fetch });
try {
  const controller = new AbortController();
  const response = await fetch(server.url, { signal: controller.signal, redirect: "error" });
  assert.equal((await response.body?.getReader().read())?.done, false);
  // Socket buffers differ by host. Require two consecutive slow intervals while
  // the reader is paused, within ten samples and 32 MiB of produced data.
  let slow = 0;
  for (let sample = 0; sample < 10 && slow < 2; sample++) {
    const before = pulls;
    await Bun.sleep(150);
    assert.ok(pulls <= 512, "stream exceeded the buffer budget");
    slow = pulls - before < 10 ? slow + 1 : 0;
  }
  assert.equal(slow, 2, "stream did not slow down");
  assert.equal(
    await (
      await fetch(new URL("/ok", server.url), {
        redirect: "error",
        signal: AbortSignal.timeout(1000),
      })
    ).json(),
    true,
  );
  let drained = false;
  const drain = server.stop(false).then(() => {
    drained = true;
  });
  await Bun.sleep(30);
  assert.equal(drained, false);
  assert.equal(signals, 0);
  controller.abort();
  await Promise.race([
    Promise.all([closed.promise, cancelled.promise]),
    Bun.sleep(1500).then(() => assert.fail("disconnect timeout")),
  ]);
  await drain;
  console.log("PostgreSQL, backpressure, concurrent read, cancellation and drain passed");
} finally {
  await server.stop(true);
}
