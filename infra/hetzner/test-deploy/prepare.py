"""Validate the four operator baselines before creating users or switching links."""
import grp
import ipaddress
from itertools import chain
import os
from pathlib import Path
import pwd
import re
import runpy
import subprocess
import tempfile

HOME = "/var/empty/test-deploy"
APPS = ("website", "catalog", "portal", "uptimefinch")
ROOT_UID = 0
ACTIVE = "ci/active"


def check_account(name, account):
    group = grp.getgrgid(account.pw_gid)
    status = subprocess.check_output(["passwd", "-S", name], text=True).split()
    if not (account.pw_name == group.gr_name == name and not group.gr_mem
            and 0 < account.pw_uid < 1000 and 0 < account.pw_gid < 1000
            and account.pw_dir == HOME and account.pw_shell == "/bin/sh"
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
    elif app == "uptimefinch":
        receiver["reader_identity"](release)
    else:
        entry = release / ("index.html" if app == "website" else "catalog/index.html")
        if not entry.is_file() or not entry.stat().st_size:
            raise ValueError("Missing static entry point")


def inspect_root(root, account, receiver):
    if root.is_symlink() or root.stat().st_uid != ROOT_UID or root.stat().st_mode & 0o022:
        raise ValueError("Expected an operator-owned preview root")
    current, ci, baseline = root / "current", root / "ci", root / "baseline"
    target = os.readlink(current)
    if target == ACTIVE:
        if (not account or ci.is_symlink() or ci.stat().st_uid != account.pw_uid
                or ci.stat().st_gid != account.pw_gid or ci.stat().st_mode & 0o022):
            raise ValueError("Unexpected receiver directory")
        original = os.readlink(baseline)
        receiver["resolve_release"](root, os.readlink(ci / "active"))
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
    prepare(Path("/opt/relavium-previews"))
