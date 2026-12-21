import assert from "node:assert/strict";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";

import { api } from "../apps/api/src/main.ts";
import { gateway } from "../apps/gateway/src/main.ts";
import { Readiness } from "../packages/operations/src/index.ts";
import { environment } from "./environment.ts";
import { rehearsal } from "./fixtures/lab.ts";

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
    sql`select current_setting('server_version_num') as version, current_setting('listen_addresses') as listeners, inet_server_addr() as address`,
  );
  assert.equal(rows[0]?.version, "160016");
  assert.equal(rows[0]?.address, null);
  assert.equal(rows[0]?.listeners, "");
} finally {
  await db.end();
}
for (const service of [api, gateway]) {
  const readiness = new Readiness();
  const app = service(rehearsal, readiness);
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
  const server = Bun.serve({ hostname: config.hostname, port: 0, fetch: app.fetch });
  try {
    const health = async (ready: boolean) => {
      const response = await fetch(new URL("/health/ready", server.url), {
        redirect: "error",
        signal: AbortSignal.timeout(1000),
      });
      assert.equal(response.status, ready ? 200 : 503);
      assert.equal(response.headers.get("Cache-Control"), "no-store");
      assert.deepEqual(await response.json(), { ready });
    };
    await health(false);
    const controller = new AbortController();
    const response = await fetch(server.url, { signal: controller.signal, redirect: "error" });
    assert.equal(response.status, 200);
    // Keep the paused reader alive through the explicit abort.
    const reader = response.body?.getReader();
    assert.ok(reader);
    assert.equal((await reader.read()).done, false);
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
    assert.ok(await readiness.refresh(async () => true));
    await health(true);
    let drained = false;
    const drain = server.stop(false).then(() => {
      drained = true;
    });
    await new Promise<void>((resolve) => setImmediate(resolve));
    assert.equal(signals, 0);
    assert.equal(drained, false);
    controller.abort();
    await Promise.race([
      Promise.all([closed.promise, cancelled.promise, drain]),
      new Promise((_, reject) =>
        AbortSignal.timeout(5000).addEventListener(
          "abort",
          () => reject(new Error("disconnect timeout")),
          { once: true },
        ),
      ),
    ]);
    reader.releaseLock();
  } finally {
    await server.stop(true);
  }
}
console.log(
  "PostgreSQL, API and gateway backpressure, concurrent readiness, cancellation and drain passed",
);
