import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";

// The reference reader runs from a disposable archive. Never execute a sibling working tree.
const revisions = [
  ["be95cb08c967341544a8e3da1af9e33ee8a4d17d", 202],
  ["c3ab37ae7f5f42f952e26dffa3daff0edc310ced", 202],
  ["4140f82e7a92da835a053359750eda8b508b1cac", 202],
  ["9a32958cb1b280b9f017357f04ae3ba805757305", 422],
];
export function compare(work, env, checkout = "../UptimeFinch") {
  for (const [revision, lateStatus] of revisions) {
    const run = join(work, revision);
    mkdirSync(run);
    copyFileSync(join(work, "vectors.json"), join(run, "vectors.json"));
    runReader(run, env, checkout, revision, lateStatus);
  }
}
function runReader(work, env, checkout, revision, lateStatus) {
  const cwd = join(work, "consumer");
  mkdirSync(cwd);
  const options = {
    cwd,
    timeout: 60000,
    env: {
      ...env,
      GIT_ALLOW_PROTOCOL: "",
      GIT_NO_LAZY_FETCH: "1",
      PATH: "/usr/bin:/bin",
    },
  };
  const archive = join(work, "reader.tar");
  execFileSync(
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
    options,
  );
  execFileSync("/usr/bin/tar", ["-xf", archive], options);
  execFileSync(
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
      join(homedir(), ".npm"),
    ],
    { ...options, stdio: "inherit" },
  );
  copyFileSync("tools/status-reader.mjs", join(cwd, "portal-review.mjs"));
  execFileSync(
    process.execPath,
    [
      "--disable-warning=ExperimentalWarning",
      "--import",
      "tsx",
      "portal-review.mjs",
      String(lateStatus),
    ],
    { ...options, stdio: "inherit" },
  );
  console.log("Offline UptimeFinch consumer passed", revision);
}
