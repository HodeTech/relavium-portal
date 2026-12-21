#!/bin/bash
# Run as root from a reviewed operator-only staging directory, with dispatch paused.
set -euo pipefail
cd "$(dirname "$0")"
fail() {
  echo "$1" >&2
  exit 1
}
[[ $(id -u) == 0 ]] || fail "Requires the operator's root session."
lib=/usr/local/libexec/test-deploy
config=/etc/ssh/test-deploy
private=/etc/relavium-portal-preview
listener=test-deploy-sshd.service
apps=(website catalog portal uptimefinch)

# Never update a running listener or leave an old startup policy in force.
state=$(systemctl is-active "$listener" || :)
files=$(systemctl list-unit-files --no-legend "$listener")
if [[ "$state" != inactive && "$state" != failed ]] ||
   [[ -n "$files" && $(systemctl is-enabled "$listener" || :) != disabled ]]; then
  fail "Stop and disable $listener before installation."
fi

keys=()
for app in "${apps[@]}"; do
  file="keys/test-$app.keys"
  keys+=("$file")
  [[ $(awk 'END {print NR}' "$file") == 1 ]] || fail "Expected a single public key."
  grep -Eq '^restrict ssh-ed25519 [a-zA-Z0-9+/=]+ [[:alnum:]_-]+$' "$file"
  ssh-keygen -l -f "$file" >/dev/null
done
[[ $(cut -d' ' -f3 "${keys[@]}" | sort -u | wc -l) -eq 4 ]] || fail "Expected distinct public keys."
visudo -cf test-uptimefinch.sudoers
/usr/sbin/sshd -t -f "$PWD/sshd.conf"
/usr/bin/caddy validate --config "$PWD/Caddyfile" --adapter caddyfile
for file in receive.py website-deploy.py catalog-deploy.py uptimefinch-sandbox.conf \
  relavium-portal-preview.service "$listener"; do
  [[ -s "$file" && ! -L "$file" ]] || fail "Missing reviewed component $file"
done
[[ ! -L "$private" && ! -L "$private/Caddyfile" ]] || fail "Unexpected configuration link."
/usr/bin/python3 -I -B prepare.py
install -d -o root -g root -m 0755 "$lib" "$config" "$private" /var/empty/test-deploy
install -o root -g root -m 0644 receive.py website-deploy.py catalog-deploy.py "$lib/"
install -o root -g root -m 0644 Caddyfile "$private/"
[[ $(stat -c '%u:%g:%a' "$private/Caddyfile") == 0:0:644 ]] || fail "Unexpected configuration owner or mode."
# Portal has a separate listener and key store on the private link.
install -o root -g root -m 0644 sshd.conf keys/test-{website,catalog,uptimefinch}.keys "$config/"
install -o root -g root -m 0440 test-uptimefinch.sudoers /etc/sudoers.d/test-uptimefinch
install -d -m 0755 /etc/systemd/system/uptimefinch-preview.service.d
install -m 0644 uptimefinch-sandbox.conf /etc/systemd/system/uptimefinch-preview.service.d/50-test-sandbox.conf
install -m 0644 "$listener" relavium-portal-preview.service /etc/systemd/system/
systemctl daemon-reload
systemctl try-restart relavium-portal-preview.service
echo "Listener remains disabled. Verify the firewall, binding and service restrictions before activation."
