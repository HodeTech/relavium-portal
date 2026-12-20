import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { chmodSync, mkdtempSync, rmdirSync, symlinkSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { environment, privateDirectory } from "./environment.ts";

const config = environment();
for (const extra of [
  { environment: "production" },
  { environment: "ci" },
  { transport: "https:" },
  { callback: "external" },
  { transport: undefined },
  { hostname: "external.invalid" },
  { socket: "/tmp" },
]) {
  assert.throws(
    () => environment({ ...process.env, PORTAL_TEST: JSON.stringify({ ...config, ...extra }) }),
    z.ZodError,
  );
}
assert.throws(() => environment({ ...process.env, PORTAL_TEST: "{" }), SyntaxError);
assert.throws(() => environment({ ...process.env, EXTRA: "1" }), /unexpected environment key/);
assert.throws(() => environment({ ...process.env, TMPDIR: "/tmp" }), /unexpected TMPDIR/);
assert.throws(() => environment({ ...process.env, HOME: "/tmp" }), /unexpected HOME/);
assert.throws(() => environment({ ...process.env, TZ: "local" }), /unexpected timezone/);
assert.throws(() => environment({ ...process.env, PATH: "." }), /unexpected search path/);
assert.throws(() => environment({ ...process.env, DO_NOT_TRACK: "0" }), /telemetry/);
assert.throws(() => privateDirectory(config.socket, -1), /unexpected directory owner/);

function checkSocket(socket: string) {
  environment({
    ...process.env,
    HOME: socket,
    TMPDIR: socket,
    PORTAL_TEST: JSON.stringify({ ...config, socket }),
  });
}
const link = join(config.socket, `portal-${randomBytes(3).toString("hex")}`);
symlinkSync(config.socket, link);
try {
  assert.throws(() => checkSocket(link), /directory without links/);
} finally {
  unlinkSync(link);
}
const loose = mkdtempSync(join(config.socket, "portal-"));
try {
  chmodSync(loose, 0o750);
  assert.throws(() => checkSocket(loose), /expected a private directory/);
} finally {
  rmdirSync(loose);
}
console.log("Isolated inputs verified");
