import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, symlinkSync } from "node:fs";
import { delimiter, dirname, resolve } from "node:path";

const home = mkdtempSync("/tmp/portal-build-");
try {
  symlinkSync(process.env.npm_execpath, resolve(home, "pnpm"));
  const arg = process.argv[2];
  if (arg && !["portal", "admin", "api", "gateway", "worker"].includes(arg))
    throw Error("Unknown target");
  const filter = arg ? `@portal/${arg}` : "...@portal/contracts";
  const env = {
    HOME: home,
    PATH: [dirname(process.execPath), home, "/usr/bin", "/bin"].join(delimiter),
    TURBO_TELEMETRY_DISABLED: "1",
    DO_NOT_TRACK: "1",
    COREPACK_ENABLE_NETWORK: "0",
    VITE_PRIVATE_CANARY: "PRIVATE_CANARY",
  };
  execFileSync(
    resolve("node_modules/.bin/turbo"),
    ["run", "build", `--filter=${filter}`, "--env-mode=strict", "--cache=local:"],
    { env, stdio: "inherit" },
  );
} finally {
  rmSync(home, { recursive: true, force: true });
}
