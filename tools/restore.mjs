import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { chmodSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

// Cold synthetic snapshot only. No external paths or restore keys are accepted.
export function restore(work, env) {
  const archive = join(work, "recovery.bin");
  const restored = join(work, "restored");
  const key = randomBytes(32),
    iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const data = execFileSync("/usr/bin/tar", ["-cf", "-", "-C", join(work, "cluster"), "."], {
    env,
    maxBuffer: 128 * 1024 * 1024,
  });
  writeFileSync(
    archive,
    Buffer.concat([cipher.update(data), cipher.final(), cipher.getAuthTag()]),
    { mode: 0o600 },
  );
  function open(secret) {
    const encrypted = readFileSync(archive);
    const decipher = createDecipheriv("aes-256-gcm", secret, iv);
    decipher.setAuthTag(encrypted.subarray(-16));
    return Buffer.concat([decipher.update(encrypted.subarray(0, -16)), decipher.final()]);
  }
  assert.throws(() => open(randomBytes(32)));
  mkdirSync(restored, { mode: 0o700 });
  execFileSync("/usr/bin/tar", ["-xf", "-", "-C", restored], { env, input: open(key) });
  chmodSync(restored, 0o700);
  return restored;
}
