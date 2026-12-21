"""Package the six checked files after a successful pnpm run check:preview."""
import hashlib
import io
from pathlib import Path
import sys
import tarfile
import tempfile

import receive


def package(apps, output):
    # Normalize metadata and member order on both the operator workstation and CI.
    buffer = io.BytesIO()
    with tarfile.open(fileobj=buffer, mode="w", format=tarfile.USTAR_FORMAT) as archive:
        for ui in ("portal", "admin"):
            root = apps / ui / "dist"
            assets = root / "assets"
            receive.require(not any(path.is_symlink() for path in (apps, apps / ui, root, assets)),
                            "Invalid preview directory")
            paths = [root / "index.html", *sorted(assets.iterdir())]
            receive.require(len(paths) == 3, "Incomplete UI")
            for path in paths:
                name = ui + "/" + path.relative_to(root).as_posix()
                receive.require(receive.WEB.fullmatch(name) and not path.is_symlink()
                                and path.is_file() and path.stat().st_nlink == 1
                                and 0 < path.stat().st_size <= receive.MAX,
                                "Invalid preview asset")
                receive.require(buffer.tell() + path.stat().st_size <= receive.MAX, "Invalid upload size")
                data = path.read_bytes()
                entry = tarfile.TarInfo(name)
                entry.size = len(data)
                archive.addfile(entry, io.BytesIO(data))
    payload = buffer.getvalue()
    receive.require(len(payload) <= receive.MAX, "Invalid upload size")
    with tempfile.TemporaryDirectory() as scratch:
        receive.unpack("portal", payload, Path(scratch))
        files = receive.web_files(Path(scratch))
    target = output.open("xb")
    try:
        with target:
            if target.write(payload) != len(payload):
                raise OSError("Incomplete preview archive")
    except BaseException:
        output.unlink(missing_ok=True)
        raise
    for name, data in sorted(files.items()):
        print(hashlib.sha256(data).hexdigest(), name)
    print(hashlib.sha256(payload).hexdigest(), output.name)


if __name__ == "__main__":
    if len(sys.argv) != 1:
        sys.exit("Run in a new private output directory without arguments")
    package(Path(__file__).resolve().parents[3] / "apps", Path("test.tar"))
