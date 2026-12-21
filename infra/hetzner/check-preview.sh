#!/bin/sh
# Operator workstation. Keep authentication local and never follow redirects.
set -eu
umask 077
compare=no
case "$#:${1:-}" in
  0:) ;;
  1:--compare) compare=yes; node tools/preview.mjs >/dev/null || exit 2 ;;
  *) echo "Usage: sh infra/hetzner/check-preview.sh [--compare]" >&2; exit 2 ;;
esac
creds=${RELAVIUM_PREVIEW_CREDENTIALS:-"$HOME/.config/relavium-test"}
# Validate every credential before the first network request. lstat rejects links.
python3 -I -B - "$creds" <<'PY' || exit 2
import netrc
import os
from pathlib import Path
import stat
import sys

root = Path(sys.argv[1])
for path in [root, *(root / f"{app}.netrc" for app in ("portal", "admin", "api", "gateway"))]:
    try:
        info = path.lstat()
    except OSError:
        sys.exit("Missing preview credentials")
    required = (stat.S_IFDIR | 0o700) if path == root else (stat.S_IFREG | 0o600)
    if info.st_uid != os.getuid() or info.st_mode != required or (path != root and info.st_nlink != 1):
        sys.exit("Require owner-only preview directory (0700) and netrc files (0600)")
    if path == root:
        continue
    host = f"test-{path.stem}.relavium.ai"
    try:
        # netrc collapses duplicate machines and fields into one mapping.
        fields = [word for line in path.read_text().splitlines()
                  if not line.lstrip().startswith("#") for word in line.split()]
        credentials = netrc.netrc(str(path))
    except (netrc.NetrcParseError, OSError, ValueError):
        # Parser exceptions can include private file contents.
        sys.exit("Malformed preview credentials")
    if set(credentials.hosts) != {host} or credentials.macros:
        sys.exit("Expected credentials for one matching test host")
    login, _, password = credentials.hosts[host]
    if fields != ["machine", host, "login", login, "password", password]:
        sys.exit("Require one machine, login and password in that order")
    if not login or not password:
        sys.exit("Incomplete preview credentials")
PY
tmp=$(mktemp -d) || exit 2
trap 'rm -f "$tmp/body" "$tmp/headers"; rmdir "$tmp"' EXIT

compare_file() {
  local_file=$1
  label=$2
  cmp -s "$tmp/body" "$local_file" && return 0
  case $? in
    1) echo "$app $label differs" >&2; exit 1 ;;
    *) echo "$app $label comparison inconclusive" >&2; exit 2 ;;
  esac
}

check() {
  expected=$1
  path=$2
  shift 2
  result=$(curl -q -sS --proto '=https' --connect-timeout 6 --max-time 15 --max-filesize 16777216 -D "$tmp/headers" -o "$tmp/body" -w '%{http_code}' "$@" "https://test-$app.relavium.ai$path") || exit 2
  test "$result" = "$expected" || { echo "$app $path expected $expected, received $result" >&2; exit 2; }
  grep -iq '^x-robots-tag: .*noindex' "$tmp/headers" || exit 2
  grep -iq '^cache-control: .*no-store' "$tmp/headers" || exit 2
  if test "$result" = 401; then
    grep -Eiq '^www-authenticate:[[:blank:]]*basic[[:blank:]]+' "$tmp/headers" || {
      echo "$app missing Basic challenge" >&2
      exit 2
    }
  fi
  if grep -iq '^set-cookie:' "$tmp/headers"; then echo "Unexpected cookie on $app" >&2; exit 2; fi
  if test "$result" = 503; then grep -q 'Service not deployed yet' "$tmp/body" || exit 2; fi
  echo "$app $result $path"
}

for app in portal admin; do
  login="$creds/$app.netrc"
  check 401 /
  check 200 / --netrc-file "$login"
  grep -iq "^content-security-policy: .*connect-src 'none'" "$tmp/headers" || exit 2
  grep -iq "<title>Relavium · $app</title>" "$tmp/body" || exit 2
  if [ "$compare" = yes ]; then
    dist="apps/$app/dist"
    compare_file "$dist/index.html" index
    for asset in "$dist"/assets/*; do
      check 200 "/assets/${asset##*/}" --netrc-file "$login"
      compare_file "$asset" "${asset##*/}"
    done
    echo "$app index, script and stylesheet match the local build"
  fi
  check 404 /artifact.json --netrc-file "$login"
  check 404 /Caddyfile --netrc-file "$login"
done

for app in api gateway; do
  check 401 /
  check 503 / --netrc-file "$creds/$app.netrc"
  check 503 /v1/status --netrc-file "$creds/$app.netrc"
done
