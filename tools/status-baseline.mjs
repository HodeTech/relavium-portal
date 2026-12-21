import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  copyFileSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";

// The reference reader runs from a disposable archive. Never execute a sibling working tree.
const revisions = [
  ["be95cb08c967341544a8e3da1af9e33ee8a4d17d", 202],
  ["c3ab37ae7f5f42f952e26dffa3daff0edc310ced", 202],
  ["4140f82e7a92da835a053359750eda8b508b1cac", 202],
  ["9a32958cb1b280b9f017357f04ae3ba805757305", 422],
];
export async function compare(work, env, execute, checkout = "../UptimeFinch") {
  for (const [revision, lateStatus] of revisions) {
    const run = join(work, revision);
    mkdirSync(run);
    copyFileSync(join(work, "vectors.json"), join(run, "vectors.json"));
    await runReader(run, env, execute, checkout, revision, lateStatus);
  }
}
async function runReader(work, env, execute, checkout, revision, lateStatus) {
  const cwd = join(work, "src");

  const options = {
    cwd,
    env: {
      ...env,
      HOME: work,
      TMPDIR: work,
      GIT_ALLOW_PROTOCOL: "",
      GIT_NO_LAZY_FETCH: "1",
      PATH: "/usr/bin:/bin",
    },
  };
  const unpack = { ...options, cwd: work };
  const archive = join(work, "source.tar");
  await execute(
    "/usr/bin/git",
    [
      "--no-replace-objects",
      "-C",
      resolve(checkout),
      "archive",
      "--format=tar",
      "-o",
      archive,
      revision,
    ],
    unpack,
  );
  await execute("/usr/bin/python3", ["-I", resolve("tools/unpack-source.py")], unpack);
  const cache = join(work, "npm");
  stageCache(join(cwd, "package-lock.json"), join(homedir(), ".npm"), cache);
  await execute(
    process.execPath,
    [
      join(dirname(process.execPath), "npm"),
      "ci",
      "--ignore-scripts",
      "--offline",
      "--no-audit",
      "--no-fund",
      "--logs-max=0",
      "--cache",
      cache,
    ],
    options,
  );
  copyFileSync("tools/status-reader.mjs", join(cwd, "portal-review.mjs"));
  await execute(
    process.execPath,
    [
      "--disable-warning=ExperimentalWarning",
      "--import",
      "tsx",
      "portal-review.mjs",
      String(lateStatus),
    ],
    options,
  );
  console.log("Offline UptimeFinch consumer passed", revision);
}

// npm ci reads by integrity for a locked tarball. Copy only the referenced cache
// objects, never a user config, index, log or writable link to the shared cache.
export function stageCache(lock, source, cache) {
  const { packages } = JSON.parse(readFileSync(lock, "utf8"));
  for (const { integrity } of Object.values(packages)) {
    const entry = /^sha512-([A-Za-z0-9+/]+==)$/.exec(integrity);
    if (!entry) continue;
    const hex = Buffer.from(entry[1], "base64").toString("hex");
    if (hex.length !== 128) continue;
    const file = join("_cacache/content-v2/sha512", hex.slice(0, 2), hex.slice(2, 4), hex.slice(4));
    const target = join(cache, file);
    const from = join(source, file);
    const info = lstatSync(from, { throwIfNoEntry: false });
    if (!info) continue;
    assert.ok(
      info.isFile() && realpathSync(from) === join(realpathSync(source), file),
      "Invalid cache entry",
    );
    const bytes = readFileSync(from);
    assert.equal(createHash("sha512").update(bytes).digest("hex"), hex, "Cache integrity mismatch");
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, bytes, { mode: 0o600 });
  }
}
