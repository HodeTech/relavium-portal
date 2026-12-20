#!/bin/sh
# Optional cross-check against a prepared Relavium checkout. No sibling writes.
set -eu
client=$(cd "${1:-../Relavium}" && pwd)
revision=e18cd3bce9b49dc265990871873f51ece4a564a5

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
trap 'exit 1' INT TERM HUP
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
cd "$work/src"
test "$(node -v)" = v22.23.1
local_pnpm() {
  env -i HOME="$work/home" PATH="$PATH" COREPACK_ENABLE_NETWORK=0 \
    COREPACK_HOME="${COREPACK_HOME:-$HOME/.cache/node/corepack}" CI=1 pnpm "$@"
}
test "$(local_pnpm -v)" = 9.12.3
# Resolve the existing store only after validating the manager with network disabled.
store=$(env -i HOME="$HOME" PATH="$PATH" COREPACK_ENABLE_NETWORK=0 \
  COREPACK_HOME="${COREPACK_HOME:-$HOME/.cache/node/corepack}" CI=1 pnpm store path)
local_pnpm install --store-dir "$(dirname "$store")" --ignore-scripts --offline --frozen-lockfile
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
