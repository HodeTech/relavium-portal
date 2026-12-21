#!/bin/sh
# Optional comparison from the Portal root. Supervise all tools as one group.
set -eu
if [ "$#" -gt 2 ]; then
  echo "Expected at most a checkout and comparison mode" >&2
  exit 2
fi
exec node --input-type=module - "$@" <<'JS'
import { join } from "node:path";
import { scratch } from "./tools/scratch.mjs";

const {HOME, PATH, COREPACK_HOME, CARGO_HOME, RUSTUP_HOME, PNPM_HOME, XDG_DATA_HOME} = process.env;
const data = process.platform === "darwin" ? join(HOME, "Library/pnpm") :
  join(XDG_DATA_HOME || join(HOME, ".local/share"), "pnpm");
await scratch("portal-client-", async (work, run) => {
  const env = {
    HOME: work, TMPDIR: work, PATH, CI: "1", COREPACK_ENABLE_NETWORK: "0",
    COREPACK_HOME: COREPACK_HOME || join(HOME, ".cache/node/corepack"),
    PORTAL_CLIENT_STORE: join(PNPM_HOME || data, "store"),
    CARGO_HOME: CARGO_HOME || join(HOME, ".cargo"),
    RUSTUP_HOME: RUSTUP_HOME || join(HOME, ".rustup"),
  };
  await run("/bin/sh", ["tools/client-check.sh", ...process.argv.slice(2)], {env}, 600000);
});
JS
