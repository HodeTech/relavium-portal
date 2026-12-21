"""Exchange a complete local build with dist in one filesystem operation."""
import ctypes
import os
import re
import sys

stage = sys.argv[1]
if not re.fullmatch(r"\.portal-build-[A-Za-z0-9]{6}", stage):
    raise ValueError("Unexpected build directory")

libc = ctypes.CDLL(None, use_errno=True)
if sys.platform == "darwin":
    RENAME_SWAP = 2
    result = libc.renamex_np(os.fsencode(stage), b"dist", RENAME_SWAP)
elif sys.platform == "linux":
    AT_FDCWD = -100
    RENAME_EXCHANGE = 2
    result = libc.renameat2(AT_FDCWD, os.fsencode(stage), AT_FDCWD, b"dist", RENAME_EXCHANGE)
else:
    raise RuntimeError("Unsupported build host")
if result != 0:
    error = ctypes.get_errno()
    raise OSError(error, os.strerror(error))
