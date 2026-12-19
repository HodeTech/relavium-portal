#!/bin/sh
# Optional cross-check against a prepared Relavium checkout. No sibling writes.
set -eu
client=$(cd "${1:-../Relavium}" && pwd)
revision=e18cd3bce9b49dc265990871873f51ece4a564a5
test "$(git -C "$client" rev-parse HEAD)" = "$revision"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
git -C "$client" archive "$revision" tsconfig.base.json apps/cli packages/llm > "$work/source.tar"
tar -xf "$work/source.tar" -C "$work"
mkdir "$work/home"
for unit in packages/llm apps/cli; do
  cd "$work/$unit"
  ln -s "$client/$unit/node_modules" node_modules
  if [ "$unit" = packages/llm ]; then
    set -- src/budget-estimator.test.ts src/catalog/lookup.test.ts src/usage-observation.test.ts
  else
    set -- src/engine/providers.test.ts -t neededProviderIds
  fi
  env -i HOME="$work/home" PATH="$PATH" CI=1 node_modules/.bin/vitest run --no-cache "$@"
done
