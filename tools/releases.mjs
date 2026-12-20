import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import { pnpm, runtime, turboBinary } from "./runtime.mjs";

const args = process.argv.slice(2);
const target = args[0];
if (
  args.length &&
  (args.length !== 1 || !["portal", "admin", "api", "gateway", "worker"].includes(target))
)
  throw new Error("Expected a single known application");
assert.equal(process.versions.node, runtime.node);
const manager = pnpm(process.env.npm_execpath);
const turbo = turboBinary();
const home = mkdtempSync(join(tmpdir(), "portal-build-"));
try {
  symlinkSync(manager, join(home, "pnpm"));
  const filter = target ? `@portal/${target}` : "...@portal/contracts";
  const env = {
    HOME: home,
    PATH: [home, dirname(process.execPath), "/usr/bin", "/bin"].join(delimiter),
    TURBO_TELEMETRY_DISABLED: "1",
    TURBO_NO_UPDATE_NOTIFIER: "1",
    DO_NOT_TRACK: "1",
    CI: "1",
    COREPACK_ENABLE_NETWORK: "0",
  };
  execFileSync(
    turbo,
    [
      "run",
      "build",
      `--filter=${filter}`,
      "--env-mode=strict",
      "--cache=local:",
      "--no-update-notifier",
    ],
    { env, stdio: "inherit" },
  );
} finally {
  rmSync(home, { recursive: true, force: true });
}
