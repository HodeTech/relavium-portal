import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import {
  closeSync,
  fstatSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
  writeSync,
} from "node:fs";
import { join } from "node:path";

function privateDirectory(path) {
  const info = lstatSync(path);
  assert.ok(info.isDirectory());
  assert.equal(info.uid, process.getuid());
  assert.equal(info.mode & 0o7777, 0o700);
}

function absent(path, reason) {
  assert.equal(lstatSync(path, { throwIfNoEntry: false }), undefined, reason);
}

// Cold synthetic snapshot only. The launcher must first confirm clean writer exit.
export function restore(work, env) {
  const source = join(work, "cluster");
  const archive = join(work, "recovery.bin");
  const restored = join(work, "restored");
  privateDirectory(work);
  privateDirectory(source);
  absent(join(source, "postmaster.pid"), "source writer must be stopped");
  absent(archive, "archive already exists");
  absent(restored, "restore destination already exists");

  for (const file of readdirSync(source, { recursive: true, withFileTypes: true })) {
    const info = lstatSync(join(file.parentPath, file.name));
    assert.ok(
      info.isDirectory() || (info.isFile() && info.nlink === 1),
      "Unexpected cluster entry",
    );
  }
  const key = randomBytes(32),
    iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const data = execFileSync("/usr/bin/tar", ["-cf", "-", "-C", source, "."], {
    env,
    maxBuffer: 128 * 1024 * 1024,
  });
  const encrypted = Buffer.concat([cipher.update(data), cipher.final(), cipher.getAuthTag()]);
  const fd = openSync(archive, "wx+", 0o600);
  let saved;
  try {
    const info = fstatSync(fd);
    assert.ok(info.isFile());
    assert.equal(info.uid, process.getuid());
    assert.equal(info.mode & 0o7777, 0o600);
    assert.equal(writeSync(fd, encrypted, 0, encrypted.length, 0), encrypted.length);
    saved = readFileSync(fd);
  } finally {
    closeSync(fd);
  }
  function open(secret, bytes) {
    const decipher = createDecipheriv("aes-256-gcm", secret, iv);
    decipher.setAuthTag(bytes.subarray(-16));
    return Buffer.concat([decipher.update(bytes.subarray(0, -16)), decipher.final()]);
  }
  const tampered = Buffer.from(saved);
  tampered[0] ^= 1;
  for (const [secret, bytes] of [
    [randomBytes(32), saved],
    [key, tampered],
    [key, saved.subarray(0, -1)],
  ]) {
    assert.throws(() => open(secret, bytes), /unable to authenticate data/);
  }
  const input = open(key, saved);
  mkdirSync(restored, { mode: 0o700 });
  execFileSync("/usr/bin/tar", ["-xf", "-", "-C", restored], { env, input });
  privateDirectory(restored);
  absent(join(restored, "postmaster.pid"), "restored copy contains writer state");
  return restored;
}

// Refusals use a separate synthetic directory and never modify the real seed.
export function verifyRecoveryGuards(work, env) {
  const test = mkdtempSync(join(work, "recovery-check-"));
  try {
    const source = join(test, "cluster");
    const pid = join(source, "postmaster.pid");
    const archive = join(test, "recovery.bin");
    const restored = join(test, "restored");
    mkdirSync(source, { mode: 0o700 });
    writeFileSync(pid, "synthetic");
    assert.throws(() => restore(test, env), /source writer must be stopped/);
    unlinkSync(pid);
    const link = join(source, "unexpected");
    symlinkSync(source, link);
    assert.throws(() => restore(test, env), /Unexpected cluster entry/);
    unlinkSync(link);
    symlinkSync(source, restored);
    assert.throws(() => restore(test, env), /restore destination already exists/);
    unlinkSync(restored);
    symlinkSync(source, archive);
    assert.throws(() => restore(test, env), /archive already exists/);
    unlinkSync(archive);
    writeFileSync(archive, "preserve", { mode: 0o644 });
    assert.throws(() => restore(test, env), /archive already exists/);
    assert.equal(readFileSync(archive, "utf8"), "preserve");
  } finally {
    rmSync(test, { recursive: true, force: true });
  }
}
