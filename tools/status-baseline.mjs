import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";

// The reference reader runs from a disposable archive. Never execute a sibling working tree.
const revision = "be95cb08c967341544a8e3da1af9e33ee8a4d17d";
export function compare(work, env, checkout = "../StatusTide") {
  const cwd = join(work, "consumer");
  mkdirSync(cwd);
  const options = {
    cwd,
    timeout: 60000,
    env: { ...env, PATH: `${dirname(process.execPath)}:/usr/bin:/bin` },
  };
  const archive = join(work, "reader.tar");
  execFileSync(
    "git",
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
  execFileSync("tar", ["-xf", archive], options);
  execFileSync(
    "npm",
    [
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
    ["--disable-warning=ExperimentalWarning", "--import", "tsx", "portal-review.mjs"],
    { ...options, stdio: "inherit" },
  );
  console.log("Offline StatusTide consumer passed", revision);
}
