import assert from "node:assert/strict";
import { lstatSync } from "node:fs";
import { basename, resolve } from "node:path";
import { z } from "zod";

const isolated = z.strictObject({
  environment: z.literal("isolated"),
  transport: z.literal("memory"),
  hostname: z.literal("127.0.0.1"),
  socket: z
    .string()
    .refine((path) => path === resolve(path) && /^portal-[A-Za-z0-9]{6}$/.test(basename(path))),
});

export function privateDirectory(path: string, uid: number | undefined) {
  const dir = lstatSync(path);
  assert.ok(dir.isDirectory(), "expected a directory without links");
  assert.equal(dir.mode & 0o7777, 0o700, "expected a private directory");
  assert.equal(dir.uid, uid, "unexpected directory owner");
}

export function environment(input = process.env) {
  for (const key of Object.keys(input)) {
    assert.ok(
      [
        "PATH",
        "TMPDIR",
        "HOME",
        "TZ",
        "DO_NOT_TRACK",
        "__CF_USER_TEXT_ENCODING",
        "PORTAL_TEST",
      ].includes(key),
      "unexpected environment key",
    );
  }
  const config = isolated.parse(JSON.parse(input.PORTAL_TEST ?? "null"));
  assert.equal(config.socket, input.HOME, "unexpected HOME");
  assert.equal(config.socket, input.TMPDIR, "unexpected TMPDIR");
  assert.equal(input.TZ, "UTC", "unexpected timezone");
  assert.equal(input.PATH, "/usr/bin:/bin", "unexpected search path");
  assert.equal(input.DO_NOT_TRACK, "1", "telemetry must be disabled");
  privateDirectory(config.socket, process.getuid?.());
  return config;
}
