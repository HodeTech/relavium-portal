"""Offline checks of the operator scripts using disposable commands and filesystem fixtures."""
import json
from pathlib import Path
import os
import subprocess
import tempfile
import textwrap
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
        for name in ("portal", "uptimefinch", "uptimefinch-commercial"):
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
    """Run the workflow guards verbatim against synthetic API replies."""

    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.source = (HETZNER.parents[1] / ".github/workflows/helsinki-test.yml").read_text()
        self.sha = "a" * 40
        self.repo = "HodeTech/relavium-portal"
        self.env = dict(PATH=os.environ["PATH"], RUNNER_TEMP=temp.name, READY="true",
                        GITHUB_EVENT_PATH=str(self.root / "event"), OPERATION="probe",
                        GITHUB_REPOSITORY=self.repo, GITHUB_REPOSITORY_ID="1501264610",
                        GITHUB_ACTOR="cemililik", GITHUB_ACTOR_ID="10156320",
                        GITHUB_TRIGGERING_ACTOR="cemililik", GITHUB_RUN_ATTEMPT="1",
                        GITHUB_REF="refs/heads/Master", GITHUB_SHA=self.sha, APPROVED=self.sha,
                        EXPECTED="e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855")
        (self.root / "release").mkdir()
        (self.root / "release/test.tar").touch()
        self.pr = dict(number=1, merged_at="2026-12-21", merge_commit_sha=self.sha,
                       head=dict(repo=dict(full_name=self.repo), ref="development", sha="b" * 40),
                       base=dict(repo=dict(full_name=self.repo), ref="Master"))
        self.check = dict(app=dict(id=12526), name="SonarCloud Code Analysis", conclusion="success",
                          details_url="https://sonarcloud.io/dashboard?id=HodeTech_relavium-platform&pullRequest=1")
        self.pr_run = dict(head_sha="b" * 40, pull_requests=[dict(number=1)], conclusion="success")
        policy = dict(custom_branch_policies=True, protected_branches=False)
        self.results = dict(event=dict(repository=dict(private=True)),
                            environment=dict(deployment_branch_policy=policy),
                            targets=dict(total_count=1, branch_policies=[dict(name="Master", type="branch")]),
                            validation=dict(workflow_runs=[self.pr_run]),
                            pulls=[self.pr], checks=dict(check_runs=[self.check]),
                            runs=dict(workflow_runs=[dict(head_sha=self.sha, conclusion="success")]))

    def script(self, name):
        step = self.source.split("      - name: " + name, 1)[1].split("\n      - ", 1)[0]
        return textwrap.dedent(step.split("        run: |\n", 1)[1])

    def permits(self, name, responses=None, **env):
        for key, value in (self.results | (responses or {})).items():
            (self.root / key).write_text(json.dumps(value))
        script = self.script(name)
        stub = """
gh() {
  case "$2" in
    */environments/helsinki-test) cat "$RUNNER_TEMP/environment";;
    */deployment-branch-policies) cat "$RUNNER_TEMP/targets";;
    */commits/"$GITHUB_SHA"/pulls) cat "$RUNNER_TEMP/pulls";;
    */commits/bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb/check-runs*) cat "$RUNNER_TEMP/checks";;
    */runs*event=pull_request*head_sha=bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb*) cat "$RUNNER_TEMP/validation";;
    */runs*event=push*branch=Master*head_sha="$GITHUB_SHA"*) cat "$RUNNER_TEMP/runs";;
    */git/ref/heads/Master) echo "${HEAD_SHA:-$GITHUB_SHA}";;
    *) exit 90;;
  esac
}
"""
        result = subprocess.run(["bash", "-c", stub + script], env=self.env | env,
                                capture_output=True, text=True, timeout=8)
        self.assertNotEqual(result.returncode, 90, result.stderr)
        return result.returncode == 0

    def test_owner_dispatch(self):
        step = "Require a new owner"
        self.assertTrue(self.permits(step))
        self.assertTrue(self.permits(step, OPERATION="publish"))
        self.assertFalse(self.permits(step, dict(event=dict(repository=dict(private=False)))))
        for key, value in dict(GITHUB_REPOSITORY="another", GITHUB_REPOSITORY_ID="0",
                               GITHUB_ACTOR="another", GITHUB_ACTOR_ID="0",
                               GITHUB_TRIGGERING_ACTOR="another", GITHUB_RUN_ATTEMPT="2",
                               OPERATION="rollback", APPROVED="b" * 40).items():
            with self.subTest(key=key):
                self.assertFalse(self.permits(step, **{key: value}))
        for ref in ("refs/heads/development", "refs/heads/master", "refs/tags/Master"):
            self.assertFalse(self.permits(step, GITHUB_REF=ref))

    def test_release_eligibility(self):
        step = "Require the merged PR"
        self.assertTrue(self.permits(step))
        self.assertTrue(self.permits(step, READY="probe"))
        self.assertFalse(self.permits(step, READY="probe", OPERATION="publish"))
        self.assertTrue(self.permits(step, OPERATION="publish"))
        for change in [dict(READY="false"), dict(GITHUB_RUN_ATTEMPT="2"),
                       dict(HEAD_SHA="c" * 40), dict(EXPECTED="0" * 64)]:
            self.assertFalse(self.permits(step, **change))
        for response in [
            dict(environment={}),
            dict(targets=dict(self.results["targets"], total_count=2)),
            dict(targets=dict(total_count=1, branch_policies=[dict(name="Master", type="tag")])),
            dict(targets=dict(total_count=1, branch_policies=[dict(name="development", type="branch")])),
            dict(pulls=[]), dict(pulls=[dict(self.pr, merged_at=None)]),
            dict(pulls=[dict(self.pr, merge_commit_sha="b" * 40)]),
            dict(pulls=[dict(self.pr, head=dict(self.pr["head"], repo=dict(full_name="fork")))]),
            dict(pulls=[dict(self.pr, head=dict(self.pr["head"], ref="test"))]),
            dict(validation=dict(workflow_runs=[])),
            dict(validation=dict(workflow_runs=[dict(self.pr_run, pull_requests=[dict(number=11)])])),
            dict(validation=dict(workflow_runs=[dict(self.pr_run, conclusion="failure"), self.pr_run])),
            dict(checks=dict(check_runs=[dict(self.check, details_url=self.check["details_url"] + "1")])),
            dict(checks=dict(check_runs=[dict(self.check, app=dict(id=1))])),
            dict(checks=dict(check_runs=[dict(self.check, conclusion="failure")])),
            dict(runs=dict(workflow_runs=[dict(head_sha=self.sha, conclusion="failure")])),
            dict(runs=dict(workflow_runs=[dict(head_sha="b" * 40, conclusion="success")]))
        ]:
            with self.subTest(response=response):
                self.assertFalse(self.permits(step, response))

    def test_private_transport(self):
        # Stub every network and privilege boundary. Log commands using synthetic inputs only.
        script = r"""
gh() { echo "${HEAD_SHA:-$GITHUB_SHA}"; }
sudo() {
  echo "$*" >> "$RUNNER_TEMP/calls"
  [[ "$1" != wg || -z "${BROKEN:-}" ]] || return 1
}
ssh() {
  echo "$*" >> "$RUNNER_TEMP/calls"
  cat > "$RUNNER_TEMP/upload"
}
""" + self.script("Use only the approved")
        env = dict(self.env, DEPLOY_HOST="192.0.2.77", KNOWN_HOSTS="fixture", TEST_KEY="fixture",
                   TUNNEL_KEY="fixture", SERVER_KEY="fixture", DIGEST="d" * 64, TMPDIR=str(self.root))
        (self.root / "release/test.tar").write_text("test data")
        for change in [{}, dict(OPERATION="publish"), dict(TUNNEL_KEY=""), dict(BROKEN="yes"),
                       dict(HEAD_SHA="c" * 40), dict(OPERATION="rollback")]:
            with self.subTest(change=change):
                calls = self.root / "calls"
                calls.write_text("")
                result = subprocess.run(["bash", "-c", script], env=env | change, capture_output=True,
                                        text=True, timeout=5)
                log = calls.read_text()
                self.assertNotIn("2224", log)
                if "link add" in log:
                    self.assertTrue(log.endswith("ip link del wg-portal\n"))
                if change and change != dict(OPERATION="publish"):
                    self.assertNotEqual(result.returncode, 0)
                    self.assertNotIn("test-portal@", log)
                    continue
                self.assertEqual(result.returncode, 0, result.stderr)
                self.assertIn("allowed-ips 10.203.77.1/32", log)
                self.assertIn("ip route add 10.203.77.1/32 dev wg-portal", log)
                self.assertIn("-p 2225", log)
                self.assertIn("StrictHostKeyChecking=yes", log)
                command = f'publish {self.sha} {env["DIGEST"]}' if change else "probe"
                self.assertIn("test-portal@10.203.77.1 " + command, log)
                self.assertEqual((self.root / "upload").read_text(), "test data" if change else "")

    def test_concurrent_update(self):
        script = 'gh() { echo "$HEAD_SHA"; }\n' + self.script("Flag a concurrent update")
        for operation in ("probe", "publish"):
            for sha in (self.sha, "c" * 40):
                result = subprocess.run(["bash", "-c", script], capture_output=True, text=True,
                                        env=dict(self.env, OPERATION=operation, HEAD_SHA=sha), timeout=5)
                self.assertEqual(result.returncode, int(sha != self.sha), result.stderr)
                self.assertEqual("access check" in result.stdout, sha != self.sha and operation == "probe")
                self.assertEqual("previous releases" in result.stdout, sha != self.sha and operation == "publish")
