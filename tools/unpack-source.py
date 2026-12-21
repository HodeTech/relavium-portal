"""Extract pinned comparison sources into a new private directory."""

import pathlib
import shutil
import sys
import tarfile

if len(sys.argv) != 1:
    sys.exit("Run in the private comparison directory without arguments")
tree = pathlib.Path("src")
tree.mkdir(mode=0o700)
with tarfile.open("source.tar", "r:") as archive:
    remaining = 512 * 1024 * 1024
    for index, entry in enumerate(archive):
        remaining -= entry.size
        if index >= 100_000 or entry.size < 0 or remaining < 0:
            raise ValueError("Comparison archive exceeds extraction limits")
        path = pathlib.PurePosixPath(entry.name)
        if path.is_absolute() or ".." in path.parts or not (entry.isdir() or entry.isfile()):
            raise ValueError("Expected only relative files and directories")
        if entry.isfile():
            target = tree / path
            target.parent.mkdir(parents=True, exist_ok=True)
            with archive.extractfile(entry) as source, target.open("xb") as out:
                shutil.copyfileobj(source, out)
            if entry.mode & 0o111:
                target.chmod(0o700)
