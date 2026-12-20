#!/bin/bash
# Run as root on the prepared Helsinki host from a reviewed operator-only directory.
set -euo pipefail
cd "$(dirname "$0")"
test "$(id -u)" = 0
base=/opt/relavium-previews
lib=/usr/local/libexec/test-deploy
config=/etc/ssh/test-deploy
apps=(website catalog portal uptimefinch)
for app in "${apps[@]}"; do
  file="keys/test-$app.keys"
  test "$(wc -l < "$file")" -eq 1
  grep -Eq '^restrict ssh-ed25519 [a-zA-Z0-9+/=]+ [[:alnum:]_-]+$' "$file"
  ssh-keygen -l -f "$file" >/dev/null
  test -L "$base/$app/current"
  test -d "$base/$app/current/"
done
test "$(cut -d' ' -f3 keys/*.keys | sort -u | wc -l)" -eq 4
visudo -cf test-uptimefinch.sudoers
/usr/sbin/sshd -t -f "$PWD/sshd.conf"
install -d -m 0755 "$lib" "$config" /var/empty/test-deploy
install -m 0644 receive.py Caddyfile "$lib/"
install -m 0644 website-deploy.py catalog-deploy.py "$lib/"
install -m 0644 sshd.conf "$config/"
for app in "${apps[@]}"; do
  user="test-$app"
  root="$base/$app"
  if ! id "$user" >/dev/null 2>&1; then
    useradd --system --user-group --no-create-home --home-dir /var/empty/test-deploy --shell /bin/sh "$user"
  fi
  test "$(getent passwd "$user" | cut -d: -f6)" = /var/empty/test-deploy
  install -m 0644 "keys/$user.keys" "$config/"
  before=$(readlink -e "$root/current")
  if [[ $(readlink "$root/current") != ci/active ]]; then
    original=$(readlink "$root/current")
    [[ "$original" =~ ^[a-zA-Z0-9_-]+$ ]]
    test ! -e "$root/ci"
    test ! -L "$root/baseline"
    # Traverse this directory only. The original release stays root-owned.
    chmod o+x "$root"
    install -d -m 0755 -o "$user" -g "$user" "$root/ci"
    ln -s "$original" "$root/baseline"
    ln -s "../$original" "$root/ci/active"
    ln -s ci/active "$root/.ci-initial"
    test "$(readlink -e "$root/.ci-initial")" = "$before"
    mv -Tf "$root/.ci-initial" "$root/current"
  fi
  test "$(readlink -e "$root/current")" = "$before"
  test "$(stat -c %U "$root/ci")" = "$user"
  printf '%s unchanged %s\n' "$app" "$before"
done
install -m 0440 test-uptimefinch.sudoers /etc/sudoers.d/test-uptimefinch
install -d -m 0755 /etc/systemd/system/uptimefinch-preview.service.d
install -m 0644 uptimefinch-sandbox.conf /etc/systemd/system/uptimefinch-preview.service.d/50-test-sandbox.conf
install -m 0644 test-deploy-sshd.service /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now test-deploy-sshd.service
systemctl is-active test-deploy-sshd.service
