"""Validate the active operator baselines before creating users or switching links."""
import grp
import ipaddress
from itertools import chain
import os
from pathlib import Path
import pwd
import re
import runpy
import stat
import subprocess
import sys
import tempfile

HOME = "/var/empty/test-deploy"
APPS = ("website", "catalog", "portal")
ROOT_UID = 0
ACTIVE = "ci/active"


def check_destination(path, *, directory=False):
    """All existing components must be operator-controlled, including dangling links."""
    for part in (*reversed(path.parents), path):
        try:
            info = part.lstat()
        except FileNotFoundError:
            return
        expected = stat.S_ISDIR if directory or part != path else stat.S_ISREG
        if not expected(info.st_mode) or info.st_uid != ROOT_UID or info.st_mode & 0o022:
            raise ValueError(f"Unexpected installation path {part}")


def check_home(home):
    check_destination(home, directory=True)
    if home.exists() and any(home.iterdir()):
        raise ValueError("Expected an empty receiver home")


def check_account(name, account):
    group = grp.getgrgid(account.pw_gid)
    status = subprocess.check_output(["passwd", "-S", name], text=True).split()
    if not (account.pw_name == group.gr_name == name and not group.gr_mem
            and 0 < account.pw_uid < 1000 and 0 < account.pw_gid < 1000
            and account.pw_dir == HOME and account.pw_shell == "/bin/sh"
            and all(p.pw_name == name or (p.pw_uid != account.pw_uid and p.pw_gid != account.pw_gid)
                    for p in pwd.getpwall())
            and os.getgrouplist(name, account.pw_gid) == [account.pw_gid]
            and status[:2] == [name, "L"]):
        raise ValueError(f"Unexpected identity or unlocked password for {name}")


def check_listener(source):
    settings = [line.split("#", 1)[0].strip() for line in source.splitlines()]
    addresses = [line for line in settings if line.lower().startswith("listenaddress")]
    if len(addresses) != 1 or not addresses[0].startswith("ListenAddress "):
        raise ValueError("Require one explicit SSH listener address")
    if ipaddress.ip_address(addresses[0].split(" ", 1)[1].strip()).is_unspecified:
        raise ValueError("Require one explicit SSH listener address")


def check_baseline(app, release, receiver):
    if not release.is_dir():
        raise ValueError("Missing baseline directory")
    for path in chain((release,), release.rglob("*")):
        info = path.lstat()
        if (path.is_symlink() or info.st_uid != ROOT_UID or info.st_mode & 0o022 or
                not (path.is_dir() or path.is_file())):
            raise ValueError(f"Expected an operator-owned {app} baseline")
    if app == "portal":
        receiver["web_files"](release)
    else:
        entry = release / ("index.html" if app == "website" else "catalog/index.html")
        if not entry.is_file() or not entry.stat().st_size:
            raise ValueError("Missing static entry point")


def check_root_ownership(root):
    for parent in (root.parent, root):
        info = parent.lstat()
        if not stat.S_ISDIR(info.st_mode) or info.st_uid != ROOT_UID or info.st_mode & 0o022:
            raise ValueError("Expected an operator-owned preview root")


def inspect_root(root, account, receiver):
    check_root_ownership(root)
    current, ci, baseline = root / "current", root / "ci", root / "baseline"
    if current.lstat().st_uid != ROOT_UID:
        raise ValueError("Unexpected current link owner")
    target = os.readlink(current)
    if target == ACTIVE:
        if (not account or not stat.S_ISDIR(ci.lstat().st_mode) or ci.stat().st_uid != account.pw_uid
                or ci.stat().st_gid != account.pw_gid or ci.stat().st_mode & 0o022):
            raise ValueError("Unexpected receiver directory")
        if baseline.lstat().st_uid != ROOT_UID:
            raise ValueError("Unexpected baseline link owner")
        original = os.readlink(baseline)
        receiver["inspect_pointers"](root)
    else:
        if os.path.lexists(ci) or os.path.lexists(baseline):
            raise ValueError("Inspect partial preview setup before retry")
        original = target
    if not re.fullmatch("[a-zA-Z0-9_-]+", original):
        raise ValueError("Expected a local baseline directory")
    check_baseline(root.name, root / original, receiver)
    return current.resolve(strict=True)


def initialize(root, account, before):
    current, ci, baseline = root / "current", root / "ci", root / "baseline"
    if os.readlink(current) == ACTIVE:
        return
    # Stage in a private parent. Only replace current once both links resolve.
    with tempfile.TemporaryDirectory(dir=root) as temp:
        stage = Path(temp)
        directory = stage / "ci"
        directory.mkdir(mode=0o755)
        (directory / "active").symlink_to("../" + before.name)
        directory.chmod(0o755)
        os.chown(directory, account.pw_uid, account.pw_gid)
        permissions = root.stat().st_mode & 0o7777
        baseline.symlink_to(before.name)
        try:
            root.chmod(permissions | 0o001)
            directory.rename(ci)
            if (ci / "active").resolve(strict=True) != before:
                raise ValueError("Unexpected initial pointer")
            candidate = stage / "current"
            candidate.symlink_to(ACTIVE)
            candidate.replace(current)
        finally:
            if os.readlink(current) != ACTIVE:
                if ci.exists():
                    ci.rename(directory)
                baseline.unlink()
                root.chmod(permissions)
    if current.resolve(strict=True) != before:
        raise ValueError("Preview target changed")


def prepare(base):
    check_listener(Path("sshd.conf").read_text())
    receiver = runpy.run_path("receive.py")
    baselines = {}
    for app in APPS:
        user = "test-" + app
        try:
            account = pwd.getpwnam(user)
        except KeyError:
            account = None
        if account:
            check_account(user, account)
        baselines[app] = inspect_root(base / app, account, receiver)
    for app, before in baselines.items():
        user = "test-" + app
        try:
            account = pwd.getpwnam(user)
        except KeyError:
            subprocess.run(["useradd", "--system", "--user-group", "--no-create-home",
                            "--home-dir", HOME, "--shell", "/bin/sh", user], check=True)
            account = pwd.getpwnam(user)
        check_account(user, account)
        initialize(base / app, account, before)
        print(f"{app} release unchanged")


if __name__ == "__main__":
    for destination in sys.argv[1:]:
        check_destination(Path(destination))
    check_home(Path(HOME))
    check_destination(Path("/opt/relavium-previews"), directory=True)
    prepare(Path("/opt/relavium-previews"))
