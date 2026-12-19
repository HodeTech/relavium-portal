import assert from "node:assert/strict";
import { statSync } from "node:fs";
import { z } from "zod";

export const isolated = z.strictObject({
  environment: z.literal("isolated"),
  transport: z.literal("memory"),
  hostname: z.literal("127.0.0.1"),
  socket: z.string().regex(/^\/tmp\/portal-[A-Za-z0-9]{6}$/),
});
export function environment() {
  for (const key of Object.keys(process.env)) {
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
  const config = isolated.parse(JSON.parse(process.env.PORTAL_TEST ?? "null"));
  assert.equal(config.socket, process.env.HOME);
  const dir = statSync(config.socket);
  assert.ok(dir.isDirectory() && (dir.mode & 0o077) === 0 && dir.uid === process.getuid?.());
  return config;
}
