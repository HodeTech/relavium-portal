import { test } from "bun:test";
import assert from "node:assert/strict";
import { resolve } from "node:path";

// Only the isolated launcher supplies this entry. Bun adds its own test worker keys.
const [file, ...args] = JSON.parse(process.env.PORTAL_SUITE);
test(
  [file, ...args].join(" "),
  async () => {
    assert.match(file, /^tests\/[a-z-]+\.ts$/);
    for (const key of ["PORTAL_SUITE", "NODE_ENV", "VITEST_POOL_ID", "VITEST_WORKER_ID"])
      delete process.env[key];
    process.argv.splice(1, process.argv.length, resolve(file), ...args);
    await import(resolve(file));
  },
  ["tests/accounts.ts", "tests/ledger.ts"].includes(file) ? 115000 : 60000,
);
