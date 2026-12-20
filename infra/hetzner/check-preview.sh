#!/bin/sh
# Operator workstation. Keep authentication local and never follow redirects.
set -eu
umask 077
compare=no
case "$#:${1:-}" in
  0:) ;;
  1:--compare) compare=yes; node tools/preview.mjs >/dev/null ;;
  *) echo "Usage: sh infra/hetzner/check-preview.sh [--compare]" >&2; exit 2 ;;
esac
creds=${RELAVIUM_PREVIEW_CREDENTIALS:-"$HOME/.config/relavium-test"}
tmp=$(mktemp -d)
trap 'rm -f "$tmp/body" "$tmp/headers"; rmdir "$tmp"' EXIT

check() {
  expected=$1
  path=$2
  shift 2
  result=$(curl -q -sS --proto '=https' --connect-timeout 6 --max-time 15 --max-filesize 16777216 -D "$tmp/headers" -o "$tmp/body" -w '%{http_code}' "$@" "https://test-$app.relavium.ai$path")
  test "$result" = "$expected" || { echo "$app $path expected $expected, received $result" >&2; exit 1; }
  grep -iq '^x-robots-tag: .*noindex' "$tmp/headers"
  grep -iq '^cache-control: .*no-store' "$tmp/headers"
  if grep -iq '^set-cookie:' "$tmp/headers"; then echo "Unexpected cookie on $app" >&2; exit 1; fi
  if test "$result" = 503; then grep -q 'Service not deployed yet' "$tmp/body"; fi
  echo "$app $result $path"
}

for app in portal admin; do
  login="$creds/$app.netrc"
  test -r "$login" || { echo "Missing $app test credentials" >&2; exit 1; }
  check 401 /
  check 200 / --netrc-file "$login"
  grep -iq "^content-security-policy: .*connect-src 'none'" "$tmp/headers"
  grep -iq "<title>Relavium · $app</title>" "$tmp/body"
  if [ "$compare" = yes ]; then
    dist="apps/$app/dist"
    cmp -s "$tmp/body" "$dist/index.html" || { echo "$app index differs" >&2; exit 1; }
    for asset in "$dist"/assets/*; do
      check 200 "/assets/${asset##*/}" --netrc-file "$login"
      cmp -s "$tmp/body" "$asset" || { echo "$app asset differs" >&2; exit 1; }
    done
    echo "$app index, script and stylesheet match the local build"
  fi
  check 404 /artifact.json --netrc-file "$login"
done

for app in api gateway; do
  check 401 /
  check 503 / --netrc-file "$creds/$app.netrc"
  check 503 /v1/status --netrc-file "$creds/$app.netrc"
done
