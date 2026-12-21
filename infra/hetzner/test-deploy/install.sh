#!/bin/bash
# Run as root from a reviewed operator-only staging directory, with dispatch paused.
set -euo pipefail
cd -P -- "$(dirname "$0")"
fail() {
  echo "$1" >&2
  exit 1
}
[[ $(id -u) == 0 ]] || fail "Requires the operator's root session."
[[ $# == 0 ]] || fail "Expected no arguments."
lib=/usr/local/libexec/test-deploy
config=/etc/ssh/test-deploy
private=/etc/relavium-portal-preview
listener=test-deploy-sshd.service
apps=(website catalog portal)

# Check the entire source path before executing any staged Python or reading
# configuration. Root alone must control every directory entry after this check.
/usr/bin/python3 -I -B - "$listener" <<'PY'
import os
from pathlib import Path
import stat
import sys

stage = Path.cwd()
operator = 0
if os.getuid() != operator:
    sys.exit("Root staging required")
for directory in (*reversed(stage.parents), stage, stage / "keys"):
    info = directory.lstat()
    private = directory in (stage, stage / "keys")
    if (not stat.S_ISDIR(info.st_mode) or info.st_uid != operator or
            info.st_mode & (0o077 if private else 0o022)):
        sys.exit("Unsafe staging directory")
for source in ("install.sh", "receive.py", "prepare.py", "website-deploy.py", "catalog-deploy.py",
               "sshd.conf", "Caddyfile", "previews.slice", "relavium-portal-preview.service",
               sys.argv[1], "keys/test-website.keys", "keys/test-catalog.keys", "keys/test-portal.keys"):
    info = (stage / source).lstat()
    if (not stat.S_ISREG(info.st_mode) or info.st_uid != operator or info.st_mode & 0o022
            or info.st_nlink != 1 or not info.st_size):
        sys.exit("Unsafe staging file")
PY

# Never update a running listener or leave an old startup policy in force.
for unit in "$listener" portal-test-sshd.service; do
  state=$(systemctl show "$unit" -p ActiveState --value)
  load=$(systemctl show "$unit" -p LoadState --value)
  policy=$(systemctl show "$unit" -p UnitFileState --value)
  case "$state:$load:$policy" in
    inactive:not-found:|inactive:loaded:disabled|failed:loaded:disabled) ;;
    *) fail "Stop and disable $unit before installation." ;;
  esac
done

keys=()
for app in "${apps[@]}"; do
  file="keys/test-$app.keys"
  keys+=("$file")
  [[ $(awk 'END {print NR}' "$file") == 1 ]] || fail "Expected a single public key."
  grep -Eq '^restrict ssh-ed25519 [a-zA-Z0-9+/=]+ [[:alnum:]_-]+$' "$file"
  ssh-keygen -l -f "$file" >/dev/null
done
[[ $(cut -d' ' -f3 "${keys[@]}" | sort -u | wc -l) -eq ${#apps[@]} ]] || fail "Expected distinct public keys."
/usr/sbin/sshd -t -f "$PWD/sshd.conf"
/usr/bin/caddy validate --config "$PWD/Caddyfile" --adapter caddyfile
units=/etc/systemd/system
/usr/bin/python3 -I -B prepare.py "$lib"/{receive,website-deploy,catalog-deploy}.py \
  "$config"/{sshd.conf,test-website.keys,test-catalog.keys} "$private/Caddyfile" \
  "$units"/{"$listener",relavium-portal-preview.service,previews.slice}
install -d -o root -g root -m 0755 "$lib" "$config" "$private" /var/empty/test-deploy
install -o root -g root -m 0644 receive.py website-deploy.py catalog-deploy.py "$lib/"
install -o root -g root -m 0644 Caddyfile "$private/"
[[ $(stat -c '%u:%g:%a' "$private/Caddyfile") == 0:0:644 ]] || fail "Unexpected configuration owner or mode."
# Portal has a separate listener and key store on the private link.
install -o root -g root -m 0644 sshd.conf keys/test-{website,catalog}.keys "$config/"
install -o root -g root -m 0644 "$listener" relavium-portal-preview.service previews.slice "$units/"
systemctl daemon-reload
limits=$(systemctl show previews.slice -p FragmentPath -p CPUQuotaPerSecUSec -p MemoryHigh \
  -p MemoryMax -p MemorySwapMax -p TasksMax)
for setting in "FragmentPath=$units/previews.slice" CPUQuotaPerSecUSec=2s MemoryHigh=2621440000 \
  MemoryMax=3221225472 MemorySwapMax=0 TasksMax=192; do
  grep -Fxq "$setting" <<< "$limits" || fail "Unexpected preview slice setting. Require $setting"
done
systemctl try-restart relavium-portal-preview.service
if ! systemctl is-active --quiet relavium-portal-preview.service; then
  echo "Portal preview inactive. Complete the operator start and loopback checks before activation."
fi
echo "Listener remains disabled. Verify the firewall, binding and service restrictions before activation."
