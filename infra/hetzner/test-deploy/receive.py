"""Helsinki test releases. The OS account fixes the destination and archive format."""
from contextlib import closing, contextmanager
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
import stat
import subprocess
import sys
import tarfile
import tempfile
import time

BASE = Path("/opt/relavium-previews")
LIB = Path(__file__).resolve().parent
ACTIVE = "ci/active"
PREVIOUS = "ci/previous"
INDEX = "index.html"
READER_PORT = 18792
READER_HOST = "relavium-review.localhost"
MAX = 16 * 1024 * 1024
VERIFY_SECONDS = 60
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


def web_files(release):
    """Use the same six-file contract for a new upload, an installed pair and rollback."""
    files = {}
    for ui in ("portal", "admin"):
        root = release / ui
        assets = root / "assets"
        require(root.is_dir() and assets.is_dir() and not root.is_symlink()
                and not assets.is_symlink(), "Missing UI root")
        require({p.name for p in root.iterdir()} == {INDEX, "assets"}, "Unexpected UI entry")
        paths = [root / INDEX, *assets.iterdir()]
        require(len(paths) == 3, "Incomplete UI")
        for file in paths:
            name = file.relative_to(release).as_posix()
            require(WEB.fullmatch(name) and not file.is_symlink() and file.is_file()
                    and 0 < file.stat().st_size <= MAX, "Invalid UI file")
            files[name] = file.read_bytes()
        html = files[f"{ui}/index.html"].decode()
        require(f"<title>Relavium · {ui.title()}</title>" in html, "Wrong preview origin")
        for ext, attr in ((".js", "src"), (".css", "href")):
            names = [p.name for p in paths if p.suffix == ext]
            require(len(names) == 1 and f'{attr}="/assets/{names[0]}"' in html, "Incomplete UI")
    return files


def reader_identity(release):
    fixture = release / "fixture"
    for name in ("reader.mjs", "fixture/clock", "fixture/bulletins/relavium-bulletin.localhost.json"):
        file = release / name
        require(file.is_file() and not file.is_symlink() and file.stat().st_size, "Missing reader files")
    clock = (fixture / "clock").read_text()
    require(clock.isascii() and clock.isdigit() and 0 < int(clock) < 2**53, "Invalid example clock")
    binding = json.loads((fixture / "public-bindings" / f"{READER_HOST}.json").read_bytes())
    require(binding["hostname"] == READER_HOST and binding["envId"] == "relavium-review"
            and re.fullmatch(r"page-[0-9a-f-]{36}", binding["pageId"]), "Wrong reader binding")
    snapshots = fixture / "snapshots" / "relavium-review" / binding["pageId"]
    pointer = json.loads((snapshots / "current.json").read_bytes())
    revision, digest = pointer["revision"], pointer["digest"]
    require(type(revision) is int and revision > 0 and re.fullmatch("[0-9a-f]{64}", digest),
            "Invalid reader pointer")
    raw = (snapshots / f"revision-{revision}-{digest}.json").read_bytes()
    require(hashlib.sha256(raw).hexdigest() == digest, "Wrong reader snapshot")
    snapshot = json.loads(raw)
    require(snapshot["revision"] == revision and snapshot["pageKey"] == binding["publicKey"]
            and {"id": binding["id"], "generation": binding["generation"]} in snapshot["bindings"],
            "Wrong reader revision or page")
    # Match UptimeFinch bindingIdentity and its exact compact JSON encoding.
    identity = [binding[k] for k in ("hostname", "envId", "pageId", "id", "generation")]
    if binding.get("trial"):
        identity.append(binding["trial"])
    encoded = json.dumps(identity, ensure_ascii=False, separators=(",", ":")).encode()
    return hashlib.sha256(encoded).hexdigest(), binding["publicKey"], revision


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
    # Historical reader snapshots use PAX for long paths. The UI pair uses plain USTAR.
    metadata = set() if app == "portal" else {"path"}
    seen = set()
    with tarfile.open(fileobj=io.BytesIO(data), mode="r:") as archive:
        for item in archive:
            require(item.type in (tarfile.REGTYPE, tarfile.AREGTYPE) and not item.issparse()
                    and item.pax_headers.keys() <= metadata and 0 < item.size <= len(data)
                    and allowed.fullmatch(item.name)
                    and item.name not in seen and len(seen) < 64, "Invalid test bundle entry")
            seen.add(item.name)
            content = archive.extractfile(item).read()
            require(len(content) == item.size, "Incomplete member")
            path = dest / item.name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(content)
    if app == "portal":
        web_files(dest)
    else:
        for filename in seen:
            if filename.endswith(".json"):
                json.loads((dest / filename).read_bytes())
        reader_identity(dest)


def get(port, host, path, status=200, *, reader=False, binding=None):
    conn = http.client.HTTPConnection("127.0.0.1", port, timeout=3)
    try:
        conn.request("GET", path, headers={"Host": host, "Accept-Encoding": "identity"})
        with closing(conn.getresponse()) as response:
            require(response.status == status, "Unexpected origin response")
            if reader or binding:
                require(response.getheader("X-UptimeFinch-Preview") == "synthetic",
                        "Unexpected preview reader")
            if binding:
                require(response.getheader("X-UptimeFinch-Binding") == binding, "Stale reader binding")
            body = response.read(MAX + 1)
            require(len(body) <= MAX, "Oversized origin response")
            return body
    finally:
        conn.close()


class VerificationTimeout(RuntimeError):
    """Keep deadline expiry outside the reader's retryable socket errors."""


@contextmanager
def verification_deadline():
    # The receiver is a single-threaded process. Bound the entire check, including
    # trickling headers/bodies and reader retries. Never arm a timer around link writes.
    def expire(*_):
        raise VerificationTimeout("Preview verification timed out")

    previous = signal.signal(signal.SIGALRM, expire)
    try:
        signal.setitimer(signal.ITIMER_REAL, VERIFY_SECONDS)
        yield
    finally:
        signal.setitimer(signal.ITIMER_REAL, 0)
        signal.signal(signal.SIGALRM, previous)


def check_portal(release):
    files = web_files(release)
    for ui, port in (("portal", 18788), ("admin", 18789)):
        host = f"{ui}.localhost:{port}"
        for name, content in files.items():
            if name.startswith(ui + "/"):
                name = name.removeprefix(ui + "/")
                path = "/" if name == INDEX else "/" + name
                require(get(port, host, path) == content, "Wrong web content")
        get(port, host, "/artifact.json", 404)
        get(port, host, "/Caddyfile", 404)
        get(port, "wrong.localhost", "/", 404)


def check_reader(release):
    binding, page, revision = reader_identity(release)
    subprocess.run(["/usr/bin/sudo", "-n", "/usr/bin/systemctl", "restart",
                    "uptimefinch-preview.service"], check=True, timeout=25)
    host = READER_HOST
    for attempt in range(30):
        try:
            require(b"TEST " in get(READER_PORT, host, "/?lang=tr", binding=binding), "Missing preview banner")
            status = json.loads(get(READER_PORT, host, "/v1/status", binding=binding))
            require(isinstance(status, dict) and status.get("page") == page and status.get("revision") == revision
                    and isinstance(status.get("components"), list), "Invalid reader")
            require(get(READER_PORT, host, "/history", binding=binding).strip(), "Empty history")
            require(get(READER_PORT, host, "/bulletin", reader=True).strip(), "Empty bulletin")
            get(READER_PORT, host, "/staff/login", 404)
            return
        except InterruptedError:
            # Cancellation from the receiver's signal handler must restore the old release.
            raise
        except (OSError, http.client.HTTPException, ValueError):
            if attempt == 29:
                raise
            time.sleep(0.3)


def check_static(app, root, release):
    # Baselines can be group-readable. CI releases must be readable by system Caddy.
    ci = release.parent == root / "ci"
    if not ci:
        user = pwd.getpwnam("caddy")
        groups = set(os.getgrouplist(user.pw_name, user.pw_gid))

    def allowed(info, bit):
        if ci:
            return info.st_mode & bit
        if info.st_uid == user.pw_uid:
            return info.st_mode & (bit << 6)
        shift = 3 if info.st_gid in groups else 0
        return info.st_mode & (bit << shift)

    stack = [release]
    while stack:
        path = stack.pop()
        info = path.lstat()
        if stat.S_ISDIR(info.st_mode):
            require(allowed(info, 0o001), "Untraversable directory")
            stack.extend(path.iterdir())
        else:
            require(stat.S_ISREG(info.st_mode) and info.st_size
                    and allowed(info, 0o004), "Unreadable asset")
    entry = INDEX if app == "website" else "catalog/index.html"
    require((release / entry).is_file(), "Missing static entry point")


def check(app, root, release):
    require((root / "current").samefile(release), "Wrong test pointer")
    if app == "portal":
        check_portal(release)
    elif app == "uptimefinch":
        check_reader(release)
    else:
        check_static(app, root, release)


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
            with closing(conn.getresponse()) as result:
                require(result.status == 401 and result.getheader("WWW-Authenticate", "").startswith("Basic ")
                        and "no-store" in result.getheader("Cache-Control", "")
                        and "noindex" in result.getheader("X-Robots-Tag", "")
                        and result.getheader("Set-Cookie") is None, "Test login unavailable")
                if hostname == "test-status.uptimefinch.com":
                    require(result.getheader("X-UptimeFinch-Proxy") == "loopback-v1", "Wrong reader proxy")
        finally:
            conn.close()


def sync_directory(path):
    fd = os.open(path, os.O_RDONLY | os.O_DIRECTORY)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)


def point(link, target):
    with tempfile.TemporaryDirectory(dir=link.parent) as temp:
        pointer = Path(temp) / "pointer"
        pointer.symlink_to(target)
        pointer.replace(link)
        sync_directory(link.parent)


def resolve_release(root, name):
    baseline = os.readlink(root / "baseline")
    require(re.fullmatch(r"[a-zA-Z0-9_-]+", baseline), "Invalid baseline")
    if name == "../" + baseline:
        path = root / baseline
    else:
        require(RELEASE.fullmatch(name), "Unknown release name")
        path = root / "ci" / name
    require(path.is_dir() and not path.is_symlink(), "Release missing")
    return path


def inspect_pointers(root):
    require(not root.is_symlink() and not (root / "ci").is_symlink()
            and os.readlink(root / "current") == ACTIVE, "Unexpected operator override")
    active = os.readlink(root / ACTIVE)
    release = resolve_release(root, active)
    previous = root / PREVIOUS
    prior = os.readlink(previous) if os.path.lexists(previous) else None
    if prior is not None:
        require(prior != active, "Duplicate release pointers")
        resolve_release(root, prior)
    return active, release, prior


def interrupted(*_):
    raise InterruptedError("Upload interrupted")


@contextmanager
def activation_signals():
    # Only raise at activation checkpoints. A first signal can also arrive after
    # an unrelated failure, before either release pointer has been restored.
    pending = False

    def defer(*_):
        nonlocal pending
        pending = True

    def checkpoint():
        if pending:
            interrupted()

    handlers = {}
    try:
        for sig in (signal.SIGTERM, signal.SIGHUP):
            handlers[sig] = signal.signal(sig, defer)
        yield checkpoint
    finally:
        for sig, handler in handlers.items():
            signal.signal(sig, handler)


def restore_links(current, old, previous, prior):
    try:
        point(current, old)
    finally:
        if prior is None:
            previous.unlink(missing_ok=True)
            sync_directory(previous.parent)
        else:
            point(previous, prior)


def activation_targets(root, name, rollback):
    if rollback:
        old = os.readlink(root / ACTIVE)
        prior = os.readlink(root / PREVIOUS)
        require(name == prior and name != old, "No distinct rollback target")
        outer = root / "current"
        require(outer.is_symlink() and os.readlink(outer) == ACTIVE, "Unexpected operator override")
        require(old == "../" + os.readlink(root / "baseline") or RELEASE.fullmatch(old),
                "Unknown active release")
        release = resolve_release(root, old) if (root / ACTIVE).exists() else None
        return old, release, prior
    return inspect_pointers(root)


def portal_reverse_target(release):
    # Keep any damaged files for inspection without selecting them for reversal.
    if release is None:
        return None
    try:
        web_files(release)
    except (ValueError, FileNotFoundError, PermissionError, NotADirectoryError):
        return None
    return release


def activate(app, root, name, *, rollback=False):
    old, old_release, prior = activation_targets(root, name, rollback)
    new_release = resolve_release(root, name)
    if app == "portal":
        proposed = web_files(new_release)
        if rollback:
            old_release = portal_reverse_target(old_release)
        elif proposed == web_files(old_release):
            with verification_deadline():
                check(app, root, old_release)
                verify_edge(app)
            print(f"{app} unchanged active={old} previous={prior or 'none'}", flush=True)
            return False
    if app in ("website", "catalog") and rollback:
        check_static(app, root, new_release)
    if app == "uptimefinch":
        reader_identity(new_release)
        if not rollback:
            reader_identity(old_release)
    switch_release(app, root, name, new_release, old, old_release, prior)
    print(f"{app} active={name} previous={old if old_release else 'unavailable'}", flush=True)
    return True


def switch_release(app, root, name, new_release, old, old_release, prior):
    current = root / ACTIVE
    previous = root / PREVIOUS
    with activation_signals() as checkpoint:
        try:
            point(current, name)
            checkpoint()
            with verification_deadline():
                check(app, root, new_release)
                checkpoint()
                verify_edge(app)
            checkpoint()
            if old_release is None:
                previous.unlink()
                sync_directory(previous.parent)
            else:
                point(previous, old)
            checkpoint()
        except BaseException:
            try:
                restore_links(current, old, previous, prior)
            finally:
                if old_release is not None:
                    with verification_deadline():
                        check(app, root, old_release)
            checkpoint()
            raise


def publish(app, root, data, commit, digest):
    require(hashlib.sha256(data).hexdigest() == digest, "Transport digest mismatch")
    ci = root / "ci"
    stage = Path(tempfile.mkdtemp(prefix=f"release-{commit}-", dir=ci))
    try:
        unpack(app, data, stage)
        for entry in reversed(list(stage.rglob("*"))):
            require(not entry.is_symlink(), "Invalid link")
            entry.chmod(0o755 if entry.is_dir() else 0o644)
            if entry.is_dir():
                sync_directory(entry)
            else:
                with entry.open("rb") as asset:
                    os.fsync(asset.fileno())
        stage.chmod(0o755)
        sync_directory(stage)
        sync_directory(ci)
        changed = activate(app, root, stage.name)
    except BaseException:
        if os.readlink(ci / "active") != stage.name:
            shutil.rmtree(stage)
        raise
    if not changed:
        shutil.rmtree(stage)
        return
    # Keep three most recent releases plus both pointers and the operator baseline.
    keep = {os.readlink(ci / name) for name in ("active", "previous")}
    versions = sorted((p for p in ci.iterdir() if RELEASE.fullmatch(p.name) and not p.is_symlink()),
                      key=lambda p: p.stat().st_mtime, reverse=True)
    for retired in versions[3:]:
        if retired.name not in keep:
            shutil.rmtree(retired, ignore_errors=True)


def main():
    os.umask(0o077)
    user = pwd.getpwuid(os.getuid()).pw_name
    app = user.removeprefix("test-")
    require(user == "test-" + app and app in HOSTS, "Unknown receiver identity")
    local_rollback = sys.argv[1:] == ["rollback"] and "SSH_ORIGINAL_COMMAND" not in os.environ
    # Keep operator recovery for existing snapshots while the retired publisher stays disabled.
    require(app != "uptimefinch" or local_rollback, "Retired publishing route")
    root = BASE / app
    require(not root.is_symlink() and not (root / "ci").is_symlink(), "Unexpected layout")
    for sig in (signal.SIGTERM, signal.SIGHUP):
        signal.signal(sig, interrupted)
    with open(root / "ci/.lock", "a", opener=lambda p, flags: os.open(p, flags | os.O_NOFOLLOW)) as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        if sys.argv[1:]:
            require(local_rollback, "Expected local rollback")
            activate(app, root, os.readlink(root / PREVIOUS), rollback=True)
            return
        command = os.environ.get("SSH_ORIGINAL_COMMAND", "")
        if command == "probe":
            active, release, prior = inspect_pointers(root)
            with verification_deadline():
                if app == "portal":
                    if prior is not None:
                        web_files(resolve_release(root, prior))
                    check_portal(release)
                verify_edge(app)
            print(f"{app} ready {active} previous={prior or 'none'}")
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
