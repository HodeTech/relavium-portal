#!/bin/sh
# Operator-only access to the two preview roots on the Helsinki host.
set -eu
identity="$HOME/.ssh/relavium-catalog-hetzner-operator"
known="$HOME/.ssh/relavium-catalog-hetzner-known-hosts"
test -r "$identity" && test -r "$known" || { echo "Operator key or pinned hosts file missing." >&2; exit 1; }
printf '%s\n' 'Portal   http://portal.localhost:18788/' 'Admin    http://admin.localhost:18789/' 'Keep this window open. Press Control-C to disconnect.'
exec ssh -F /dev/null -NT -o IdentitiesOnly=yes -i "$identity" \
  -o StrictHostKeyChecking=yes -o UserKnownHostsFile="$known" \
  -o ForwardAgent=no -o ExitOnForwardFailure=yes -o ConnectTimeout=10 \
  -o ServerAliveInterval=30 -o ServerAliveCountMax=3 \
  -L 127.0.0.1:18788:127.0.0.1:18788 \
  -L 127.0.0.1:18789:127.0.0.1:18789 root@2.29.222.99
