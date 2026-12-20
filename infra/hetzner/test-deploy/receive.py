"""Helsinki test releases. The OS account fixes the destination and archive format."""
import fcntl
import hashlib
import http.client
import io
import json
import os
from pathlib import Path
import pwd
import re
import runpy
import shutil
import signal
import subprocess
import sys
import tarfile
import tempfile
import time

BASE = Path("/opt/relavium-previews")
LIB = Path(__file__).resolve().parent
READER_PORT = 18792
MAX = 16 * 1024 * 1024
RELEASE = re.compile(r"release-[0-9a-f]{40}-[a-z0-9_]{6,12}")
COMMAND = re.compile(r"publish ([0-9a-f]{40}) ([0-9a-f]{64})")
WEB = re.compile(r"(portal|admin)/(index\.html|assets/index-[a-zA-Z0-9_-]+\.(?:css|js))")
READER = re.compile(
    r"reader\.mjs|fixture/(?:clock|(?:bulletins|public-bindings)/"
    r"(?:relavium|learnstack)-(?:review|bulletin)\.localhost\.json|"
    r"snapshots/(?:relavium|learnstack)-review/page-[0-9a-f-]{36}/"
    r"(?:current|revision-\d+-[0-9a-f]{64})\.json)"
)


def require(condition, message):
    if not condition:
        raise ValueError(message)


def unpack(app, data, dest):
    require(0 < len(data) <= MAX, "Invalid upload size")
    # Separate, operator-installed copies. Never call the live publication entry points.
    if app == "website":
        runpy.run_path(str(LIB / "website-deploy.py"))["inspect_archive"](data, dest)
        return
    if app == "catalog":
        root = dest / "catalog"
        root.mkdir()
        runpy.run_path(str(LIB / "catalog-deploy.py"))["unpack"](data, root)
        return
    require(app in ("portal", "uptimefinch"), "Unknown application")
    allowed = WEB if app == "portal" else READER
    seen = set()
    with tarfile.open(fileobj=io.BytesIO(data), mode="r:") as archive:
        for item in archive:
            require(item.type in (tarfile.REGTYPE, tarfile.AREGTYPE) and not item.issparse()
                    and 0 < item.size <= len(data) and allowed.fullmatch(item.name)
                    and item.name not in seen and len(seen) < 64, "Invalid test bundle entry")
            seen.add(item.name)
            content = archive.extractfile(item).read()
            require(len(content) == item.size, "Incomplete member")
            path = dest / item.name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(content)
    if app == "portal":
        for ui in ("portal", "admin"):
            html = (dest / ui / "index.html").read_text()
            for ext in ("js", "css"):
                files = list((dest / ui / "assets").glob("*." + ext))
                require(len(files) == 1 and f'"/assets/{files[0].name}"' in html, "Incomplete UI")
        # A deployment never supplies a Caddy configuration.
        shutil.copyfile(LIB / "Caddyfile", dest / "Caddyfile")
    else:
        require({"reader.mjs", "fixture/clock", "fixture/public-bindings/relavium-review.localhost.json",
                 "fixture/bulletins/relavium-bulletin.localhost.json"} <= seen, "Missing reader files")
        require((dest / "fixture/clock").read_text().isdigit(), "Invalid example clock")
        for filename in seen:
            if filename.endswith(".json"):
                json.loads((dest / filename).read_bytes())


def get(port, host, path, status=200, *, reader=False):
    conn = http.client.HTTPConnection("127.0.0.1", port, timeout=3)
    try:
        conn.request("GET", path, headers={"Host": host, "Accept-Encoding": "identity"})
        response = conn.getresponse()
        require(response.status == status, "Unexpected origin response")
        if reader:
            require(response.getheader("X-UptimeFinch-Preview") == "synthetic",
                    "Unexpected preview reader")
        return response.read(MAX + 1)
    finally:
        conn.close()


def check(app, root, release):
    current = root / "current"
    require(current.samefile(release), "Wrong test pointer")
    if app == "portal":
        for ui, port in (("portal", 18788), ("admin", 18789)):
            host = f"{ui}.localhost:{port}"
            for file in (release / ui).rglob("*"):
                if file.is_file() and not file.name.startswith("._"):
                    name = file.relative_to(release / ui).as_posix()
                    path = "/" if name == "index.html" else "/" + name
                    require(get(port, host, path) == file.read_bytes(), "Wrong web content")
            get(port, host, "/artifact.json", 404)
    elif app == "uptimefinch":
        subprocess.run(["/usr/bin/sudo", "-n", "/usr/bin/systemctl", "restart",
                        "uptimefinch-preview.service"], check=True, timeout=25)
        host = "relavium-review.localhost"
        for attempt in range(30):
            try:
                require(b"TEST " in get(READER_PORT, host, "/?lang=tr", reader=True), "Missing preview banner")
                break
            except (OSError, http.client.HTTPException):
                if attempt == 29:
                    raise
                time.sleep(0.3)
        require("components" in json.loads(get(READER_PORT, host, "/v1/status")), "Invalid reader")
        get(READER_PORT, host, "/history")
        get(READER_PORT, host, "/staff/login", 404)
    else:
        # Original operator snapshots can be traversed only by the Caddy group.
        if release.parent == root / "ci":
            for file in release.rglob("*"):
                if file.is_file():
                    require(file.stat().st_mode & 0o004 and file.stat().st_size, "Unreadable asset")


HOSTS = {
    "website": ("test-www.relavium.ai",),
    "catalog": ("test-catalog.relavium.ai",),
    "portal": ("test-portal.relavium.ai", "test-admin.relavium.ai",
               "test-api.relavium.ai", "test-gateway.relavium.ai"),
    "uptimefinch": ("test-status.uptimefinch.com", "test-management.uptimefinch.com",
                    "test-admin.uptimefinch.com"),
}


def verify_edge(app):
    for hostname in HOSTS[app]:
        conn = http.client.HTTPSConnection(hostname, timeout=4)
        try:
            conn.request("GET", "/")
            result = conn.getresponse()
            require(result.status == 401 and result.getheader("WWW-Authenticate", "").startswith("Basic ")
                    and "no-store" in result.getheader("Cache-Control", "")
                    and "noindex" in result.getheader("X-Robots-Tag", ""), "Test login unavailable")
        finally:
            conn.close()


def point(link, target):
    with tempfile.TemporaryDirectory(dir=link.parent) as temp:
        pointer = Path(temp) / "pointer"
        pointer.symlink_to(target)
        pointer.replace(link)


def resolve_release(root, name):
    if name == "../" + os.readlink(root / "baseline"):
        return (root / "ci" / name).resolve(strict=True)
    require(RELEASE.fullmatch(name), "Unknown release name")
    path = root / "ci" / name
    require(path.is_dir() and not path.is_symlink(), "Release missing")
    return path


def activate(app, root, name):
    current = root / "ci/active"
    previous = root / "ci/previous"
    old = os.readlink(current)
    old_release = resolve_release(root, old)
    new_release = resolve_release(root, name)
    require((root / "current").samefile(old_release), "Unexpected operator override")
    try:
        point(current, name)
        check(app, root, new_release)
        verify_edge(app)
        point(previous, old)
    except BaseException:
        point(current, old)
        check(app, root, old_release)
        raise
    print(f"{app} active={name} previous={old}", flush=True)


def publish(app, root, data, commit, digest):
    require(hashlib.sha256(data).hexdigest() == digest, "Transport digest mismatch")
    ci = root / "ci"
    stage = Path(tempfile.mkdtemp(prefix=f"release-{commit}-", dir=ci))
    try:
        unpack(app, data, stage)
        for entry in stage.rglob("*"):
            require(not entry.is_symlink(), "Invalid link")
            entry.chmod(0o755 if entry.is_dir() else 0o644)
        stage.chmod(0o755)
        activate(app, root, stage.name)
    except BaseException:
        if os.readlink(ci / "active") != stage.name:
            shutil.rmtree(stage)
        raise
    # Keep three most recent releases plus both pointers and the operator baseline.
    keep = {os.readlink(ci / name) for name in ("active", "previous")}
    versions = sorted((p for p in ci.iterdir() if RELEASE.fullmatch(p.name) and not p.is_symlink()),
                      key=lambda p: p.stat().st_mtime, reverse=True)
    for retired in versions[3:]:
        if retired.name not in keep:
            shutil.rmtree(retired, ignore_errors=True)


def interrupted(*_):
    raise InterruptedError("Upload interrupted")


def main():
    os.umask(0o022)
    user = pwd.getpwuid(os.getuid()).pw_name
    app = user.removeprefix("test-")
    require(user == "test-" + app and app in HOSTS, "Unknown receiver identity")
    root = BASE / app
    for sig in (signal.SIGTERM, signal.SIGHUP):
        signal.signal(sig, interrupted)
    with (root / "ci/.lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        if sys.argv[1:] == ["rollback"] and "SSH_ORIGINAL_COMMAND" not in os.environ:
            activate(app, root, os.readlink(root / "ci/previous"))
            return
        command = os.environ.get("SSH_ORIGINAL_COMMAND", "")
        if command == "probe":
            active = os.readlink(root / "ci/active")
            require((root / "current").samefile(resolve_release(root, active)), "Unexpected layout")
            verify_edge(app)
            print(f"{app} ready {active}")
            return
        match = COMMAND.fullmatch(command)
        require(match is not None, "Expected publish with source and digest")
        data = sys.stdin.buffer.read(MAX + 1)
        publish(app, root, data, *match.groups())


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        # Do not echo uploaded paths, content, commands or network responses to Actions.
        print(f"Test deployment failed ({type(exc).__name__})", file=sys.stderr)
        sys.exit(1)
