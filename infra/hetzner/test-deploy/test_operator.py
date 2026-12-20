"""Offline checks of the operator scripts using disposable commands and filesystem fixtures."""
import json
from pathlib import Path
import re
import subprocess
import tempfile
import unittest

HETZNER = Path(__file__).resolve().parents[1]


class Operator(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.env = dict(PATH=f"{self.root}:/usr/bin:/bin", HOME=temp.name, TMPDIR=temp.name,
                        RELAVIUM_PREVIEW_CREDENTIALS=temp.name)

    def stub(self, name, body):
        command = self.root / name
        command.write_text("#!/bin/sh\nset -eu\n" + body + "\n")
        command.chmod(0o700)

    def execute(self, script, *args):
        return subprocess.run(["sh", str(script), *args], env=self.env, cwd=self.root,
                              capture_output=True, text=True, timeout=10)

    def test_comparison_distinguishes_difference_from_failed_read(self):
        self.stub("node", "exit 0")
        (self.root / "portal.netrc").touch()
        self.stub("curl", """
status=401
while [ "$#" -gt 0 ]; do
  case "$1" in
    -D) shift; headers=$1 ;;
    -o) shift; body=$1 ;;
    --netrc-file) status=200 ;;
  esac
  shift
done
echo "X-Robots-Tag: noindex
Cache-Control: no-store
$CHALLENGE
Content-Security-Policy: connect-src 'none'" >"$headers"
echo '<title>Relavium · Portal</title>' >"$body"
echo "$status"
""")
        for challenge in ("", 'WWW-Authenticate: Bearer realm="Test"'):
            self.env["CHALLENGE"] = challenge
            result = self.execute(HETZNER / "check-preview.sh", "--compare")
            self.assertEqual(result.returncode, 2)
            self.assertIn("missing Basic challenge", result.stderr)
        self.env["CHALLENGE"] = 'WWW-Authenticate: Basic realm="Test"'
        for code, detail in [(1, "index differs"), (2, "comparison inconclusive")]:
            self.stub("cmp", f"exit {code}")
            result = self.execute(HETZNER / "check-preview.sh", "--compare")
            self.assertEqual(result.returncode, code, result.stderr)
            self.assertIn(detail, result.stderr)
        self.stub("curl", "exit 28")
        self.assertEqual(self.execute(HETZNER / "check-preview.sh", "--compare").returncode, 2)

    def test_resource_report_covers_each_service_and_reports_missing_counters(self):
        for command in ("nproc", "systemctl", "free", "df"):
            self.stub(command, "exit 0")
        script = self.root / "usage.sh"
        source = (HETZNER / "preview-usage.sh").read_text()
        for prefix in ("/sys/fs/cgroup", "/opt/relavium-previews", "/var/lib"):
            source = source.replace(prefix, "." + prefix)
        script.write_text(source)
        self.stub("hostname", "echo other-host")
        self.assertIn("Unexpected host", self.execute(script).stderr)
        self.stub("hostname", "echo catalog-prod-01")
        group = self.root / "sys/fs/cgroup/previews.slice"
        services = ("relavium-portal-preview", "uptimefinch-preview", "uptimefinch-test-management",
                    "uptimefinch-test-workforce", "older-reader")
        for directory in [group, *(group / f"{unit}.service" for unit in services)]:
            directory.mkdir(parents=True)
            for metric in ("cpu.stat", "memory.events", "memory.pressure", "pids.current", "pids.events"):
                (directory / metric).write_text("0\n")
        for name in ("portal", "uptimefinch", "uptimefinch-commercial", "statustide"):
            (self.root / "opt/relavium-previews" / name).mkdir(parents=True)
        for name in ("uptimefinch-helsinki", "uptimefinch-helsinki-workforce"):
            (self.root / "var/lib" / name).mkdir(parents=True)
        result = self.execute(script)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(result.stdout.count("/cpu.stat"), 6)
        self.assertEqual(result.stdout.count("/memory.pressure"), 6)
        self.assertIn("older-reader.service/memory.events", result.stdout)
        self.assertIn("uptimefinch-helsinki-workforce", result.stdout)
        (group / "uptimefinch-preview.service/cpu.stat").unlink()
        result = self.execute(script)
        self.assertEqual(result.returncode, 1)
        self.assertIn("Counter unavailable", result.stderr)
        (group / "uptimefinch-preview.service").rename(group / "extra.service")
        self.assertIn("Missing preview accounting", self.execute(script).stderr)

    def test_workstation_comparison_covers_both_roots_and_reservations(self):
        script = HETZNER / "check-preview.sh"
        self.stub("node", "exit 0")
        self.stub("curl", """
login=no
while [ "$#" -gt 0 ]; do
  case "$1" in
    -D) shift; headers=$1 ;;
    -o) shift; body=$1 ;;
    --netrc-file) shift; test -r "$1"; login=yes ;;
    https://*) url=$1 ;;
  esac
  shift
done
echo 'Cache-Control: private, no-store
X-Robots-Tag: noindex
WWW-Authenticate: Basic realm="Test"' >"$headers"
[ "$FAULT" = policy ] || echo "Content-Security-Policy: connect-src 'none'" >>"$headers"
if [ "$FAULT" = cookie ]; then echo "Set-Cookie: example" >>"$headers"; fi
if [ "$login" = no ]; then echo 401; exit 0; fi
case "$url" in
  *api.*|*gateway.*)
    echo 'Service not deployed yet' >"$body"
    if [ "$FAULT" = reserved ]; then echo 200; else echo 503; fi ;;
  */artifact.json|*/Caddyfile)
    if [ "$FAULT" = manifest ]; then echo 200; else echo 404; fi ;;
  */assets/*) echo example >"$body"; echo 200 ;;
  *) case "$url" in
       *-admin.*) title=Admin ;;
       *) title=Portal ;;
     esac
     if [ "$FAULT" = title ]; then title=Other; fi
     echo "<title>Relavium · $title</title>" >"$body"; echo 200 ;;
esac
""")
        for app in ("admin", "portal", "api", "gateway"):
            (self.root / f"{app}.netrc").touch()
        for app in ("admin", "portal"):
            root = self.root / "apps" / app / "dist"
            (root / "assets").mkdir(parents=True)
            (root / "index.html").write_text(f"<title>Relavium · {app.title()}</title>\n")
            for ext in ("css", "js"):
                (root / f"assets/index-a.{ext}").write_text("example\n")
        self.env["FAULT"] = ""
        result = self.execute(script, "--compare")
        self.assertEqual(result.returncode, 0, result.stderr)
        for app in ("portal", "admin"):
            self.assertIn(f"{app} 404 /Caddyfile", result.stdout)
        self.assertIn("gateway 503 /v1/status", result.stdout)
        for fault in ("cookie", "policy", "manifest", "title", "reserved"):
            self.env["FAULT"] = fault
            with self.subTest(fault=fault):
                self.assertEqual(self.execute(script, "--compare").returncode, 2)
        self.env["FAULT"] = ""
        (self.root / "admin.netrc").unlink()
        self.assertEqual(self.execute(script, "--compare").returncode, 2)


class Dispatch(unittest.TestCase):
    def test_environment_policy(self):
        source = (HETZNER.parents[1] / ".github/workflows/helsinki-test.yml").read_text()
        env, branch = re.findall(r"jq -e '([^']+)' >/dev/null", source)

        def permits(predicate, payload):
            result = subprocess.run(["jq", "-e", predicate], input=json.dumps(payload),
                                    capture_output=True, text=True, timeout=5)
            self.assertIn(result.returncode, (0, 1), result.stderr)
            return result.returncode == 0

        rule = dict(type="required_reviewers", prevent_self_review=True, reviewers=[{"id": 1}])
        policy = dict(deployment_branch_policy={"custom_branch_policies": True},
                      protection_rules=[rule])
        self.assertFalse(permits(env, policy))
        self.assertFalse(permits(env, dict(policy, can_admins_bypass=True)))
        policy["can_admins_bypass"] = False
        self.assertTrue(permits(env, policy))
        for rules in ([], [dict(rule, reviewers=[])], [dict(rule, prevent_self_review=False)]):
            self.assertFalse(permits(env, dict(policy, protection_rules=rules)))

        development = dict(name="development", type="branch")
        self.assertTrue(permits(branch, dict(total_count=1, branch_policies=[development])))
        for targets in ([], [dict(development, type="tag")], [dict(development, name="Master")],
                        [development, dict(development, name="*")]):
            self.assertFalse(permits(branch, dict(total_count=len(targets), branch_policies=targets)))
