"""Offline configuration checks. Do not start a listener or modify an OS account."""
from pathlib import Path
import os
import shutil
import subprocess
import sys
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import patch

import prepare
import receive
from test_receive import archive, ui

HERE = Path(__file__).resolve().parent
HETZNER = HERE.parent
PRIVATE = "/etc/relavium-portal-preview"


class Setup(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.base = Path(temp.name).resolve()
        owner = patch.object(prepare, "ROOT_UID", os.getuid())
        owner.start()
        self.addCleanup(owner.stop)
        self.account = SimpleNamespace(pw_uid=os.getuid(), pw_gid=os.getgid())
        for app in prepare.APPS:
            root = self.base / app
            original = root / "original"
            original.mkdir(parents=True)
            (root / "current").symlink_to("original")
            if app == "portal":
                receive.unpack(app, archive(ui()), original)
            else:
                index = original / ("index.html" if app == "website" else "catalog/index.html")
                index.parent.mkdir(exist_ok=True)
                index.write_text("preview")

    def inspect(self, app):
        return prepare.inspect_root(self.base / app, self.account, vars(receive))

    def test_initial_setup_interrupted_and_repeated(self):
        for app in prepare.APPS:
            root = self.base / app
            before = self.inspect(app)
            self.assertEqual(before, root / "original")
            with patch.object(prepare.os, "chown"):
                with patch.object(Path, "replace", side_effect=InterruptedError), self.assertRaises(InterruptedError):
                    prepare.initialize(root, self.account, before)
                self.assertEqual(os.readlink(root / "current"), "original")
                for name in ("ci", "baseline"):
                    self.assertFalse(os.path.lexists(root / name))
                prepare.initialize(root, self.account, before)
                prepare.initialize(root, self.account, before)
            self.assertEqual(os.readlink(root / "current"), "ci/active")
            self.assertEqual(self.inspect(app), before)
            self.assertEqual((root / "baseline").resolve(), before)

    def test_refuse_partial_setup_and_incompatible_baselines(self):
        root = self.base / "portal"
        baseline = root / "baseline"
        baseline.mkdir()
        with self.assertRaises(ValueError):
            self.inspect("portal")
        baseline.rmdir()
        baseline.touch()
        with self.assertRaises(ValueError):
            self.inspect("portal")
        baseline.unlink()
        (root / "ci").symlink_to("missing")
        with self.assertRaises(ValueError):
            self.inspect("portal")
        (root / "ci").unlink()
        for app, name in zip(prepare.APPS, ("index.html", "catalog/index.html",
                                            "portal/index.html")):
            (self.base / app / "original" / name).write_bytes(b"")
            with self.subTest(app=app), self.assertRaises(ValueError):
                self.inspect(app)

    def test_existing_identity(self):
        name = "test-portal"
        user = dict(pw_name=name, pw_uid=800, pw_gid=801, pw_dir=prepare.HOME, pw_shell="/bin/sh")
        group = SimpleNamespace(gr_name=name, gr_mem=[])
        with patch.object(prepare.grp, "getgrgid", return_value=group), \
                patch.object(prepare.os, "getgrouplist", return_value=[801]) as groups, \
                patch.object(prepare.subprocess, "check_output", return_value=name+" L") as status:
            prepare.check_account(name, SimpleNamespace(**user))
            for change in ({"pw_uid": 0}, {"pw_uid": 1000}, {"pw_gid": 0}, {"pw_dir": "/root"},
                           {"pw_shell": "/bin/bash"}):
                account = SimpleNamespace(**{**user, **change})
                with self.subTest(change=change), self.assertRaises(ValueError):
                    prepare.check_account(name, account)
            account = SimpleNamespace(**user)
            groups.return_value = [801, 20]
            with self.assertRaises(ValueError):
                prepare.check_account(name, account)
            groups.return_value = [801]
            status.return_value = name+" P"
            with self.assertRaises(ValueError):
                prepare.check_account(name, account)
            status.return_value = name+" L"
            group.gr_name = "caddy"
            with self.assertRaises(ValueError):
                prepare.check_account(name, account)


class Service(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name).resolve()
        self.env = dict(PATH=str(self.root), HOME=str(self.root))
        self.logs = self.root / "actions"

    def stub(self, command, content=":"):
        script = self.root / command
        script.write_text('#!/bin/sh\nset -eu\necho "${0##*/} $*" >>actions\n' + content + '\n')
        script.chmod(0o700)

    def test_scoped_listener_and_service_paths(self):
        config = (HERE / "sshd.conf").read_text()
        prepare.check_listener(config)
        for bad in ["", "ListenAddress 0.0.0.0", "ListenAddress ::", config+"ListenAddress ::"]:
            with self.assertRaises(ValueError):
                prepare.check_listener(bad)
        self.assertEqual([line for line in config.splitlines() if line.startswith("AllowUsers")],
                         ["AllowUsers test-website test-catalog"])
        self.assertEqual(prepare.APPS, ("website", "catalog", "portal"))
        private = (HERE / "portal-sshd.conf").read_text()
        prepare.check_listener(private)
        self.assertIn("ListenAddress 10.203.77.1\n", private)
        self.assertIn("Port 2225\n", private)
        self.assertIn("AllowUsers test-portal@10.203.77.2\n", private)
        self.assertIn("AuthorizedKeysFile /etc/ssh/portal-test/%u.keys", private)
        unit = (HERE / "portal-test-sshd.service").read_text()
        self.assertIn("BindsTo=wg-quick@wg-portal.service", unit)
        self.assertIn("ExecStart=/usr/sbin/sshd -D -e -f /etc/ssh/portal-test/sshd.conf\n", unit)
        self.assertIn("ExecStartPre=/usr/sbin/sshd -t -f /etc/ssh/portal-test/sshd.conf\n", unit)
        for listener in (config, private):
            self.assertIn("PidFile none", listener.splitlines())
        receiver = "/usr/bin/python3 -I /usr/local/libexec/test-deploy/portal/receive.py"
        self.assertIn("ForceCommand exec /usr/bin/timeout 150s " + receiver, private.splitlines())
        runbook = HETZNER.parents[1] / "docs/runbooks/helsinki-preview.md"
        self.assertIn("sudo -u test-portal env -i " + receiver + " rollback", runbook.read_text())
        self.assertIn("ListenAddress 127.0.0.1", config)
        self.assertIn("StrictModes yes", config)
        self.assertIn("MaxStartups 5:30:12", config)
        self.assertIn("RestartSec=5", (HERE / "test-deploy-sshd.service").read_text())
        portal = (HETZNER / "relavium-portal-preview.service").read_text()
        self.assertIn("WorkingDirectory="+PRIVATE, portal)
        self.assertIn("--config "+PRIVATE+"/Caddyfile ", portal)
        self.assertNotIn("/portal/current", portal)
        for unit in (portal, (HERE / "uptimefinch-sandbox.conf").read_text()):
            paths = " ".join(line.split("=", 1)[1] for line in unit.splitlines()
                             if line.startswith("InaccessiblePaths=")).split()
            for path in ("website", "catalog", "uptimefinch-commercial"):
                self.assertIn("-/opt/relavium-previews/"+path, paths)
            for path in ("uptimefinch-helsinki", "uptimefinch-helsinki-workforce"):
                self.assertIn("-/var/lib/"+path, paths)
            self.assertIn("-/usr/local/libexec/test-deploy", paths)
        self.assertNotIn("-"+PRIVATE, portal)

    def test_install_blocks_active_listener_and_applies_private_config_only(self):
        # Isolate every host command. Only read-only text utilities use the real binaries.
        for command in ("awk", "grep", "sort", "cut", "wc", "dirname"):
            (self.root / command).symlink_to(shutil.which(command))
        for command in ("install", "ssh-keygen", "sshd", "caddy", "python3"):
            self.stub(command)
        self.stub("id", "echo 0")
        self.stub("stat", 'echo "${CONFIG_MODE:-0:0:644}"')
        self.stub("systemctl", """
case "$1" in
 is-active) if [ "$2" = portal-test-sshd.service ]; then echo "$PRIVATE_STATE"; else echo "$ACTIVE"; fi ;;
 list-unit-files) echo test-deploy-sshd.service ;;
 is-enabled) echo "$ENABLED" ;;
esac""")
        script = self.root / "install.sh"
        source = (HERE / "install.sh").read_text()
        for prefix in ("/usr/bin/", "/usr/sbin/"):
            source = source.replace(prefix, "")
        script.write_text(source.replace(PRIVATE, str(self.root / "private")))
        for name in ("receive.py", "website-deploy.py", "catalog-deploy.py",
                     "relavium-portal-preview.service",
                     "test-deploy-sshd.service"):
            (self.root / name).write_text("fixture")
        (self.root / "keys").mkdir()
        for i, app in enumerate(prepare.APPS):
            (self.root / f"keys/test-{app}.keys").write_text(f"restrict ssh-ed25519 dummy{i} local\n")

        def invoke(state, enabled, mode="0:0:644", private="inactive"):
            self.logs.write_text("")
            return subprocess.run(["/bin/bash", str(script)], cwd=self.root, timeout=5,
                                  capture_output=True, text=True, env=dict(self.env, ACTIVE=state,
                                  ENABLED=enabled, PRIVATE_STATE=private, CONFIG_MODE=mode))
        for state, enabled in [("active", "enabled"), ("inactive", "enabled"), ("activating", "disabled")]:
            self.assertNotEqual(invoke(state, enabled).returncode, 0)
            self.assertNotIn("install -", self.logs.read_text())
        self.assertNotEqual(invoke("inactive", "disabled", private="active").returncode, 0)
        self.assertNotIn("install -", self.logs.read_text())
        self.assertNotEqual(invoke("inactive", "disabled", "800:0:644").returncode, 0)
        self.assertNotIn("try-restart", self.logs.read_text())
        result = invoke("inactive", "disabled")
        self.assertEqual(result.returncode, 0, result.stderr)
        log = self.logs.read_text()
        self.assertIn("install -o root -g root -m 0644 Caddyfile "+str(self.root / "private"), log)
        self.assertLess(log.index("caddy validate"), log.index("install -"))
        self.assertLess(log.index("systemctl daemon-reload"), log.index("systemctl try-restart"))
        self.assertIn("systemctl try-restart relavium-portal-preview.service", log)
        self.assertNotIn("systemctl enable", log)
        self.assertNotIn("systemctl start", log)
        self.assertNotIn("uptimefinch", log)
        self.assertIn("sshd.conf keys/test-website.keys keys/test-catalog.keys /etc/ssh/test-deploy/", log)

    def test_operator_tunnel_requires_private_pins(self):
        (self.root / "python3").symlink_to(sys.executable)
        self.stub("ssh")
        key, known = self.root / "identity", self.root / "known"
        for path in (key, known):
            path.write_text("fixture")
            path.chmod(0o600)
        self.env.update(RELAVIUM_PREVIEW_OPERATOR="operator@test.invalid",
                        RELAVIUM_PREVIEW_IDENTITY=str(key), RELAVIUM_PREVIEW_KNOWN_HOSTS=str(known))

        def tunnel():
            return subprocess.run(["/bin/sh", str(HETZNER / "portal.command")], env=self.env,
                                  cwd=self.root, timeout=5, capture_output=True, text=True)
        for path in (known, key):
            path.chmod(0o644)
            self.assertNotEqual(tunnel().returncode, 0)
            path.chmod(0o600)
        self.assertFalse(self.logs.exists())
        result = tunnel()
        self.assertEqual(result.returncode, 0, result.stderr)
        args = self.logs.read_text()
        for option in ("BatchMode=yes", "PasswordAuthentication=no", "KbdInteractiveAuthentication=no",
                       "StrictHostKeyChecking=yes", "GlobalKnownHostsFile=/dev/null"):
            self.assertIn(option, args)
