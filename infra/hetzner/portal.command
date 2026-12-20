#!/bin/sh
# Operator-only access to the two preview roots on the Helsinki host.
set -eu
operator=${RELAVIUM_PREVIEW_OPERATOR:?Set the approved user@host}
identity=${RELAVIUM_PREVIEW_IDENTITY:?Set the operator key path}
known=${RELAVIUM_PREVIEW_KNOWN_HOSTS:?Set the pinned known-hosts path}
python3 -I - "$operator" "$identity" "$known" <<'PY'
import os
from pathlib import Path
import re
import stat
import sys

if not re.fullmatch(r"[A-Za-z0-9_][A-Za-z0-9_-]*@[A-Za-z0-9][A-Za-z0-9.-]*", sys.argv[1]):
    sys.exit("Expected an explicit operator user and host.")
for name in sys.argv[2:]:
    path = Path(name)
    if not path.is_absolute() or not path.is_file() or not os.access(path, os.R_OK):
        sys.exit("Missing operator file.")
    info = path.lstat()
    if not stat.S_ISREG(info.st_mode) or info.st_uid != os.getuid() or info.st_mode & 0o077:
        sys.exit("Use private owner-only operator files.")
if not re.fullmatch(r"/[A-Za-z0-9_./-]+", sys.argv[3]):
    sys.exit("Expected a single literal known-hosts path.")
PY
printf '%s\n' 'Portal   http://portal.localhost:18788/' 'Admin    http://admin.localhost:18789/' 'Keep this window open. Press Control-C to disconnect.'
exec ssh -F /dev/null -NT -o IdentitiesOnly=yes -i "$identity" \
  -o BatchMode=yes -o PasswordAuthentication=no -o KbdInteractiveAuthentication=no \
  -o StrictHostKeyChecking=yes -o UserKnownHostsFile="$known" -o GlobalKnownHostsFile=/dev/null \
  -o UpdateHostKeys=no \
  -o ForwardAgent=no -o ExitOnForwardFailure=yes -o ConnectTimeout=10 \
  -o ServerAliveInterval=30 -o ServerAliveCountMax=3 \
  -L 127.0.0.1:18788:127.0.0.1:18788 \
  -L 127.0.0.1:18789:127.0.0.1:18789 "$operator"
