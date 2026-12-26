"""Offline configuration checks. Do not start a listener or modify an OS account."""
from pathlib import Path
import os
import re
import shutil
import subprocess
import sys
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import patch

import prepare
import receive
from test_operator import workflow_jobs
from test_receive import archive, set_preview_modes, ui

HERE = Path(__file__).resolve().parent
HETZNER = HERE.parent
PRIVATE = "/etc/relavium-portal-preview"


class Setup(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.base = Path(temp.name).resolve() / "previews"
        self.base.mkdir()
        for mock in (patch.object(receive.pwd, "getpwnam",
                                  return_value=SimpleNamespace(pw_name="caddy", pw_uid=99999, pw_gid=99999)),
                     patch.object(receive.os, "getgrouplist", return_value=[99999])):
            mock.start()
            self.addCleanup(mock.stop)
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
        set_preview_modes(self.base)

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
        user = {"pw_name": name, "pw_uid": 800, "pw_gid": 801, "pw_dir": prepare.HOME, "pw_shell": "/bin/sh"}
        group = SimpleNamespace(gr_name=name, gr_mem=[])
        with patch.object(prepare.grp, "getgrgid", return_value=group), \
                patch.object(prepare.pwd, "getpwall", return_value=[]) as accounts, \
                patch.object(prepare.os, "getgrouplist", return_value=[801]) as groups, \
                patch.object(prepare.subprocess, "check_output", return_value=name+" L") as status:
            prepare.check_account(name, SimpleNamespace(**user))
            for change in ({"pw_uid": 0}, {"pw_uid": 1000}, {"pw_gid": 0}, {"pw_dir": "/root"},
                           {"pw_shell": "/bin/bash"}):
                account = SimpleNamespace(**{**user, **change})
                with self.subTest(change=change), self.assertRaises(ValueError):
                    prepare.check_account(name, account)
            account = SimpleNamespace(**user)
            accounts.return_value = [SimpleNamespace(pw_name="other", pw_uid=802, pw_gid=801)]
            with self.assertRaises(ValueError):
                prepare.check_account(name, account)
            accounts.return_value = []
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

    def test_unreadable_preview_paths_block_initial_and_repeat_setup(self):
        for app in prepare.APPS:
            root = self.base / app
            release = root / "original"
            entry = next(release.rglob("index.html"))
            for node in (self.base, root, release, entry.parent, entry):
                original = node.stat().st_mode
                for mode in ((0o700, 0o750) if node.is_dir() else (0o600, 0o640)):
                    with self.subTest(app=app, node=node, mode=mode):
                        node.chmod(mode)
                        with self.assertRaises(ValueError):
                            self.inspect(app)
                        node.chmod(original)
                        self.assertFalse((root / "ci").exists())
            with patch.object(prepare.os, "chown"):
                prepare.initialize(root, self.account, self.inspect(app))
            (root / "ci").chmod(0o700)
            with self.assertRaises(ValueError):
                self.inspect(app)

    def test_refuse_stale_shared_listener_files(self):
        previous = Path.cwd()
        os.chdir(self.base)
        self.addCleanup(os.chdir, previous)
        keys = Path("listener")
        prepare.check_shared_keys(keys)
        keys.mkdir(mode=0o700)
        for name in ("test-website.keys", "test-catalog.keys", "sshd.conf"):
            (keys / name).touch(mode=0o600)
        prepare.check_shared_keys(keys)
        for name in ("test-portal.keys", "retired.keys", "sshd.conf.save"):
            (keys / name).touch(mode=0o600)
            with self.assertRaises(ValueError):
                prepare.check_shared_keys(keys)
            (keys / name).unlink()

    def test_private_destinations_and_empty_home(self):
        previous = Path.cwd()
        os.chdir(self.base)
        self.addCleanup(os.chdir, previous)
        home = Path("empty")
        prepare.check_home(home)
        home.mkdir(mode=0o700)
        prepare.check_home(home)
        file = home / "file"
        file.touch(mode=0o600)
        prepare.check_destination(file)
        with self.assertRaises(ValueError):
            prepare.check_home(home)
        file.unlink()
        file.symlink_to("absent")
        with self.assertRaises(ValueError):
            prepare.check_destination(file)
        alias = Path("alias")
        alias.symlink_to(home)
        with self.assertRaises(ValueError):
            prepare.check_destination(alias / "config")
        home.chmod(0o777)
        with self.assertRaises(ValueError):
            prepare.check_destination(home / "config")
        self.base.chmod(0o777)
        with self.assertRaises(ValueError):
            self.inspect("portal")


class Service(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name).resolve()
        self.env = {"PATH": str(self.root), "HOME": str(self.root)}
        self.logs = self.root / "actions"

    def stub(self, command, content=":"):
        script = self.root / command
        script.write_text('#!/bin/sh\nset -eu\necho "${0##*/} $*" >>actions\n' + content + '\n')
        script.chmod(0o700)

    def test_scoped_listener_and_service_paths(self):
        config = (HERE / "sshd.conf").read_text()
        prepare.check_listener(config)
        self.assertEqual(prepare.check_listener(config.replace("ListenAddress", "listenaddress")), "127.0.0.1")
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
            for directive in ("PidFile none", "DisableForwarding yes", "PermitTTY no", "PermitUserRC no",
                              "PermitUserEnvironment no", "AuthenticationMethods publickey",
                              "PasswordAuthentication no", "KbdInteractiveAuthentication no", "MaxSessions 1",
                              "StrictModes yes", "PermitRootLogin no", "MaxStartups 5:30:12"):
                self.assertEqual([line for line in listener.splitlines()
                                  if line.startswith(directive.split()[0] + " ")], [directive])
        receiver = "/usr/bin/python3 -I /usr/local/libexec/test-deploy/portal/receive.py"
        force = "ForceCommand exec /usr/bin/timeout --kill-after=135s 150s "
        self.assertIn(force + receiver, private.splitlines())
        self.assertIn(force + receiver.replace("/portal/", "/"), config.splitlines())
        runbook = HETZNER.parents[1] / "docs/runbooks/helsinki-preview.md"
        self.assertIn("sudo -u test-portal env -i " + receiver + " rollback", runbook.read_text())
        self.assertIn("ListenAddress 127.0.0.1", config)
        for service in (unit, (HERE / "test-deploy-sshd.service").read_text()):
            for setting in ("RestartSec=5", "ProtectSystem=full", "ProtectHome=yes", "PrivateTmp=yes",
                            "NoNewPrivileges=yes", "TasksMax=64", "MemoryMax=512M",
                            "RestrictAddressFamilies=AF_UNIX AF_INET AF_INET6 AF_NETLINK"):
                self.assertIn(setting, service.splitlines())
        portal = (HETZNER / "relavium-portal-preview.service").read_text()
        self.assertIn("WorkingDirectory="+PRIVATE, portal)
        self.assertIn("--config "+PRIVATE+"/Caddyfile ", portal)
        self.assertNotIn("/portal/current", portal)
        sandbox = (HERE / "uptimefinch-sandbox.conf").read_text()
        self.assertIn("SystemCallFilter=~connect", sandbox.splitlines())
        for unit in (portal, sandbox):
            paths = " ".join(line.split("=", 1)[1] for line in unit.splitlines()
                             if line.startswith("InaccessiblePaths=")).split()
            for path in ("website", "catalog", "uptimefinch-commercial", "statustide"):
                self.assertIn("-/opt/relavium-previews/"+path, paths)
            for path in ("uptimefinch-helsinki", "uptimefinch-helsinki-workforce"):
                self.assertIn("-/var/lib/"+path, paths)
            self.assertIn("-/usr/local/libexec/test-deploy", paths)
        self.assertIn("-/opt/relavium-previews/portal", sandbox)
        self.assertIn("-/opt/relavium-previews/uptimefinch ", portal)
        self.assertIn("-/etc/caddy", portal)
        self.assertIn("-"+PRIVATE, sandbox)
        self.assertNotIn("-"+PRIVATE, portal)

    def test_private_and_edge_routes(self):
        private = (HETZNER / "Caddyfile").read_text()
        for rule in ("admin off", "bind 127.0.0.1", "@wrong not host {args[0]}.localhost",
                     "respond @wrong 404", "root * /opt/relavium-previews/portal/current/{args[0]}",
                     "connect-src 'none'", "frame-ancestors 'none'"):
            self.assertIn(rule, private)
        listeners = re.findall(r"^(\w+)://:(\d+) \{\n\timport preview (\w+)\n\}$", private, re.M)
        self.assertCountEqual(listeners, [("http", "18788", "portal"), ("http", "18789", "admin")])
        edge = (HETZNER / "portal-test.caddy").read_text()
        self.assertEqual(edge.count("reverse_proxy "), 2)
        for app in ("portal", "admin", "api", "gateway"):
            block = edge.split(f"test-{app}.relavium.ai {{", 1)[1].split("\n}", 1)[0]
            for rule in ("no-store", "noindex", "basic_auth bcrypt",
                         f"import /etc/caddy/private/{app}-test.users"):
                self.assertIn(rule, block)
            if app in ("api", "gateway"):
                self.assertIn(" 503", block)
                self.assertNotIn("reverse_proxy", block)
                continue
            port = 18788 if app == "portal" else 18789
            for rule in (f"reverse_proxy 127.0.0.1:{port}", f"header_up Host {app}.localhost:{port}",
                         "header_up -Authorization", "header_up -Cookie"):
                self.assertIn(rule, block)

    @unittest.skipUnless(Path("/usr/sbin/sshd").is_file() and shutil.which("ssh-keygen"),
                         "Native SSH configuration check needs sshd and ssh-keygen")
    def test_native_ssh_policy(self):
        # Match the effective private listener against the independent runner routes.
        transport = next(s["run"] for s in workflow_jobs()["deploy"]["steps"] if s.get("id") == "transfer")
        server, = re.findall(r"allowed-ips ([0-9.]+)/32\b", transport)
        peer, = re.findall(r"ip address add ([0-9.]+)/32 dev wg-portal", transport)
        self.assertNotEqual(server, peer)
        key = self.root / "synthetic"
        subprocess.run(["ssh-keygen", "-q", "-t", "ed25519", "-N", "", "-f", key],
                       check=True, timeout=10)
        for portal in (True, False):
            name = "portal-sshd.conf" if portal else "sshd.conf"
            config = self.root / name
            source = (HERE / name).read_text().replace("/etc/ssh/ssh_host_ed25519_key", str(key))
            config.write_text(source)
            result = subprocess.run(["/usr/sbin/sshd", "-t", "-f", config], timeout=10,
                                    text=True, capture_output=True)
            if "Missing privilege separation directory" in result.stderr:
                self.skipTest("Native sshd requires a pre-existing privilege separation directory")
            self.assertEqual(result.returncode, 0, result.stderr)
            expected = (server, peer) if portal else None
            prepare.check_ssh_policy(config, portal_hosts=expected)
            if portal:
                with self.assertRaises(ValueError):
                    prepare.check_ssh_policy(config, portal_hosts=(peer, server))
            for old, new in (("AllowUsers ", "AllowUsers test-portal "),
                             ("ForceCommand exec", "ForceCommand echo"),
                             ("%u.keys", "unexpected.keys"), ("PermitTTY no", "PermitTTY yes"),
                             ("DisableForwarding yes", "DisableForwarding no"),
                             ("PasswordAuthentication no", "PasswordAuthentication yes"),
                             ("StrictModes yes", "StrictModes no")):
                config.write_text(source.replace(old, new))
                with self.subTest(portal=portal, setting=old), self.assertRaises(ValueError):
                    prepare.check_ssh_policy(config, portal_hosts=expected)

    @unittest.skipUnless(shutil.which("caddy"), "Native private configuration check needs Caddy")
    def test_native_caddy(self):
        subprocess.run(["caddy", "validate", "--config", HETZNER / "Caddyfile", "--adapter", "caddyfile"],
                       env={"HOME": str(self.root), "PATH": os.environ["PATH"]}, check=True, timeout=10)

    @unittest.skipUnless(shutil.which("systemd-analyze") and Path("/usr/bin/caddy").exists()
                         and Path("/usr/sbin/sshd").exists(),
                         "Native unit verification needs systemd-analyze and the installed service binaries")
    def test_native_units(self):
        subprocess.run(["systemd-analyze", "--man=no", "verify", HETZNER / "previews.slice",
                        HETZNER / "relavium-portal-preview.service", HERE / "test-deploy-sshd.service",
                        HERE / "portal-test-sshd.service"], check=True, timeout=15)

    def test_install_blocks_active_listener_and_applies_private_config_only(self):
        # Isolate every host command. Only read-only text utilities use the real binaries.
        for command in ("awk", "grep", "sort", "cut", "wc", "dirname"):
            (self.root / command).symlink_to(shutil.which(command))
        for command in ("install", "ssh-keygen", "sshd", "caddy"):
            self.stub(command)
        self.stub("python3", f'if [ "$3" = "-" ]; then exec "{sys.executable}" "$@"; fi')
        self.stub("id", "echo 0")
        self.stub("stat", 'echo "${CONFIG_MODE:-0:0:644}"')
        self.stub("systemctl", """
case "$1" in
 is-active) exit 3 ;;
 list-unit-files) exit 1 ;;
 show)
   case "$4" in
     LoadState) echo "$LOAD" ;;
     ActiveState) if [ "$2" = portal-test-sshd.service ]; then echo "$PRIVATE_STATE"; else echo "$ACTIVE"; fi ;;
     UnitFileState) echo "$ENABLED" ;;
     FragmentPath)
       echo "FragmentPath=/etc/systemd/system/previews.slice
CPUQuotaPerSecUSec=2s
MemoryHigh=2621440000
MemoryMax=$LIMIT
MemorySwapMax=0
TasksMax=192" ;;
     *) exit 1 ;;
   esac ;;
esac""")
        script = self.root / "install.sh"
        source = (HERE / "install.sh").read_text()
        for prefix in ("/usr/bin/", "/usr/sbin/"):
            source = source.replace(prefix, "")
        # Model the private scratch directory as the root of the operator tree.
        source = source.replace("Path.cwd()", 'Path(".")').replace("operator = 0", "operator = os.getuid()")
        script.write_text(source.replace(PRIVATE, str(self.root / "private")))
        script.chmod(0o700)
        for name in ("receive.py", "prepare.py", "website-deploy.py", "catalog-deploy.py",
                     "previews.slice", "sshd.conf", "Caddyfile",
                     "relavium-portal-preview.service",
                     "test-deploy-sshd.service"):
            (self.root / name).write_text("fixture")
            (self.root / name).chmod(0o600)
        (self.root / "keys").mkdir(mode=0o700)
        for i, app in enumerate(prepare.APPS):
            (self.root / f"keys/test-{app}.keys").write_text(f"restrict ssh-ed25519 dummy{i} local\n")
            (self.root / f"keys/test-{app}.keys").chmod(0o600)

        def invoke(state, enabled, mode="0:0:644", private="inactive", load="loaded", limit="3221225472"):
            self.logs.write_text("")
            return subprocess.run(["/bin/bash", str(script)], cwd=self.root, timeout=5,
                                  capture_output=True, text=True, env={**self.env, "ACTIVE": state,
                                  "ENABLED": enabled, "PRIVATE_STATE": private, "CONFIG_MODE": mode, "LOAD": load, "LIMIT": limit})
        for state, enabled in [("active", "enabled"), ("inactive", "enabled"), ("activating", "disabled")]:
            self.assertNotEqual(invoke(state, enabled).returncode, 0)
            self.assertNotIn("install -", self.logs.read_text())
        self.assertNotEqual(invoke("inactive", "disabled", private="active").returncode, 0)
        self.assertNotIn("install -", self.logs.read_text())
        self.assertNotEqual(invoke("inactive", "disabled", "800:0:644").returncode, 0)
        self.assertNotIn("try-restart", self.logs.read_text())
        self.assertNotEqual(invoke("inactive", "", load="error").returncode, 0)
        self.assertNotIn("install -", self.logs.read_text())
        self.assertNotEqual(invoke("inactive", "disabled", limit="infinity").returncode, 0)
        self.assertNotIn("try-restart", self.logs.read_text())
        fresh = invoke("inactive", "", load="not-found")
        self.assertEqual(fresh.returncode, 0, fresh.stderr)
        self.assertIn("Portal preview inactive", fresh.stdout)
        self.assertIn("systemctl enable --now relavium-portal-preview.service", (HERE / "README.md").read_text())
        result = invoke("inactive", "disabled")
        self.assertEqual(result.returncode, 0, result.stderr)
        log = self.logs.read_text()
        self.assertIn("install -o root -g root -m 0644 Caddyfile "+str(self.root / "private"), log)
        self.assertLess(log.index("caddy validate"), log.index("install -"))
        self.assertIn("install -o root -g root -m 0644 test-deploy-sshd.service "
                      "relavium-portal-preview.service previews.slice /etc/systemd/system/", log)
        self.assertLess(log.index("systemctl daemon-reload"), log.index("systemctl show previews.slice"))
        self.assertLess(log.index("systemctl daemon-reload"), log.index("systemctl try-restart"))
        self.assertIn("systemctl try-restart relavium-portal-preview.service", log)
        self.assertNotIn("systemctl enable", log)
        self.assertNotIn("systemctl start", log)
        self.assertNotIn("uptimefinch", log)
        self.assertIn("sshd.conf keys/test-website.keys keys/test-catalog.keys /etc/ssh/test-deploy/", log)
        for item in (self.root, self.root / "keys", self.root / "prepare.py", self.root / "keys/test-portal.keys"):
            mode = item.stat().st_mode
            item.chmod(mode | 0o020)
            with self.subTest(item=item):
                self.assertNotEqual(invoke("inactive", "disabled").returncode, 0)
                self.assertNotIn("systemctl", self.logs.read_text())
            item.chmod(mode)
        os.link(self.root / "receive.py", self.root / "alias")
        self.assertNotEqual(invoke("inactive", "disabled").returncode, 0)
        (self.root / "alias").unlink()
        (self.root / "receive.py").rename(self.root / "real.py")
        (self.root / "receive.py").symlink_to(self.root / "real.py")
        self.assertNotEqual(invoke("inactive", "disabled").returncode, 0)
        self.assertNotIn("systemctl", self.logs.read_text())
        (self.root / "real.py").replace(self.root / "receive.py")
        (self.root / "previews.slice").unlink()
        self.assertNotEqual(invoke("inactive", "", load="not-found").returncode, 0)
        self.assertNotIn("install -", self.logs.read_text())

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
