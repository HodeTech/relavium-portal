"""Offline checks of the operator scripts using disposable commands and filesystem fixtures."""
from pathlib import Path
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
