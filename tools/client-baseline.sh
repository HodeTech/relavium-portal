#!/bin/sh
# Optional cross-check against a prepared Relavium checkout. No sibling writes.
set -eu
client=$(cd "${1:-../Relavium}" && pwd -P)
mode=${2:-baseline}
case "$mode" in
  baseline|prior-hosts) revision=e18cd3bce9b49dc265990871873f51ece4a564a5 ;;
  hosts) revision=6697f305b25e1919f30a2c1959aed935dd80c136 ;;
  *) echo "Expected baseline, prior-hosts or hosts" >&2; exit 2 ;;
esac
echo "Isolated Relavium CLI source $revision"

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
trap 'exit 1' INT TERM HUP
work=$(cd -P "$work" && pwd -P)
GIT_ALLOW_PROTOCOL="" GIT_NO_LAZY_FETCH=1 git --no-replace-objects -C "$client" archive "$revision" > "$work/source.tar"
mkdir "$work/src" "$work/home"
python3 -I - "$work" <<'PYTHON'
import pathlib, shutil, sys, tarfile
work = pathlib.Path(sys.argv[1])
with tarfile.open(work / "source.tar", "r:") as archive:
    for entry in archive:
        path = pathlib.PurePosixPath(entry.name)
        if path.is_absolute() or ".." in path.parts or not (entry.isdir() or entry.isfile()):
            raise ValueError("Expected only relative files and directories")
        if entry.isfile():
            target = work / "src" / path
            target.parent.mkdir(parents=True, exist_ok=True)
            with archive.extractfile(entry) as source, target.open("xb") as out:
                shutil.copyfileobj(source, out)
            if entry.mode & 0o111:
                target.chmod(0o700)
PYTHON
cd -P "$work/src"
test "$(node -v)" = v22.23.1
local_pnpm() {
  env -i HOME="$work/home" PATH="$PATH" COREPACK_ENABLE_NETWORK=0 \
    COREPACK_HOME="${COREPACK_HOME:-$HOME/.cache/node/corepack}" CI=1 pnpm "$@"
}
test "$(local_pnpm -v)" = 9.12.3
# Resolve the existing store only after validating the manager with network disabled.
store=$(env -i HOME="$HOME" PATH="$PATH" COREPACK_ENABLE_NETWORK=0 \
  COREPACK_HOME="${COREPACK_HOME:-$HOME/.cache/node/corepack}" CI=1 pnpm store path)
local_pnpm install --package-import-method=copy --store-dir "$(dirname "$store")" --ignore-scripts --offline --frozen-lockfile
local_pnpm --filter 'relavium^...' run build
cd "$work/src/apps/cli"
node --input-type=module <<'JS'
import {realpathSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
for(const name of ['shared','llm','core','db','mcp','authoring']){
  const path=realpathSync(fileURLToPath(import.meta.resolve('@relavium/'+name)))
  if(!path.startsWith(realpathSync('../../packages')+'/')) throw Error('Unpinned module')
}
JS
for unit in packages/llm apps/cli; do
  cd "$work/src/$unit"
  if [ "$unit" = packages/llm ]; then
    set -- src/budget-estimator.test.ts src/catalog/lookup.test.ts src/usage-observation.test.ts
  else
    set -- src/engine/providers.test.ts -t neededProviderIds
  fi
  env -i HOME="$work/home" PATH="$PATH" CI=1 node_modules/.bin/vitest run --no-cache "$@"
done

[ "$mode" != baseline ] || exit 0
# Compile the archived workspace's database dependency against installed headers.
# Never import a native binary from the sibling checkout or run install hooks.
prefix=$(node -p 'require("node:path").resolve(process.execPath, "../..")')
gyp="$prefix/lib/node_modules/npm/node_modules/node-gyp/bin/node-gyp.js"
test -f "$gyp" && test -f "$prefix/include/node/node.h" || {
  echo "The host comparison needs local Node headers and npm's node-gyp." >&2
  exit 1
}
mkdir "$work/tmp"
isolated() {
  env -i HOME="$work/home" TMPDIR="$work/tmp" PATH="$PATH" CI=1 "$@"
}
(
  cd -P ../../packages/db/node_modules/better-sqlite3
  case "$PWD" in "$work/src/node_modules/"*) ;; *) exit 1 ;; esac
  isolated node "$gyp" rebuild --nodedir="$prefix" --jobs=2 --loglevel=error
)
# The client checks filesystem custody on macOS. Build the source-bound
# adapter using its locked toolchain and cached crates without network access.
if [ "$(uname -s)" = Darwin ]; then
  rustup which --toolchain 1.98.0 rustc >/dev/null
  mkdir "$work/offline"
  cat >"$work/offline/cargo" <<'OFFLINE'
#!/bin/sh
exec "$PORTAL_CARGO" "$@" --offline
OFFLINE
  chmod 700 "$work/offline/cargo"
  env -i HOME="$work/home" TMPDIR="$work/tmp" PATH="$work/offline:$PATH" \
    RUSTUP_HOME="${RUSTUP_HOME:-$HOME/.rustup}" CARGO_HOME="${CARGO_HOME:-$HOME/.cargo}" \
    PORTAL_CARGO="$(command -v cargo)" CI=1 node ../../tools/native-fs/build.mjs
fi
isolated node_modules/.bin/vitest run --no-cache --maxWorkers=2 \
  src/home/drive-home-first-run-pages.test.ts src/home/agent-start.test.ts \
  src/home/run-host-resume.test.ts src/commands/chat-entrypoints.test.ts \
  src/commands/chat-resume-missing-key.test.ts src/commands/standalone-provider-setup.test.ts \
  src/secrets/os-keychain.test.ts src/engine/signed-catalog/catalog-verifier.test.ts \
  src/engine/signed-catalog/catalog-install.test.ts src/run-core/resume-catalog-contract.test.ts
isolated node_modules/.bin/vitest run --no-cache --maxWorkers=1 \
  src/commands/run.test.ts src/commands/chat.test.ts \
  -t 'runs a workflow to completion|renders --json stdout as a schema-valid RunEvent|runs a one-turn chat'
