"""Offline checks of the operator scripts using disposable commands and filesystem fixtures."""
import hashlib
import json
from pathlib import Path
import os
import subprocess
import tempfile
import unittest

HETZNER = Path(__file__).resolve().parents[1]


def workflow_jobs():
    source = HETZNER.parents[1] / ".github/workflows/helsinki-test.yml"
    try:
        import yaml
    except ImportError:
        # GitHub's Ubuntu image provides yq independently of the selected Python.
        return json.loads(subprocess.check_output(["yq", "-o=json", ".jobs", source], timeout=5))
    return yaml.safe_load(source.read_text())["jobs"]


class Operator(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.env = dict(PATH=f"{self.root}:/usr/bin:/bin", HOME=temp.name, TMPDIR=temp.name,
                        RELAVIUM_PREVIEW_CREDENTIALS=temp.name)
        for app in ("portal", "admin", "api", "gateway"):
            path = self.root / f"{app}.netrc"
            path.write_text(f"machine test-{app}.relavium.ai login fixture password synthetic\n")
            path.chmod(0o600)

    def stub(self, name, body):
        command = self.root / name
        command.write_text("#!/bin/sh\nset -eu\n" + body + "\n")
        command.chmod(0o700)

    def execute(self, script, *args):
        return subprocess.run(["sh", str(script), *args], env=self.env, cwd=self.root,
                              capture_output=True, text=True, timeout=10)

    def test_credential_checks_precede_all_requests(self):
        self.stub("curl", "touch attempted; exit 1")
        login = self.root / "gateway.netrc"
        for target, mode in [(self.root, 0o755), (login, 0o644)]:
            target.chmod(mode)
            result = self.execute(HETZNER / "check-preview.sh")
            self.assertEqual(result.returncode, 2)
            self.assertIn("owner-only", result.stderr)
            target.chmod(0o700 if target == self.root else 0o600)
        login.unlink()
        self.assertEqual(self.execute(HETZNER / "check-preview.sh").returncode, 2)
        for bad in ("", "machine", "machine test-admin.relavium.ai login user password synthetic",
                    "machine test-gateway.relavium.ai login user",
                    "machine test-gateway.relavium.ai login user login another password synthetic",
                    "machine test-gateway.relavium.ai login user password synthetic\n" * 2):
            login.write_text(bad)
            login.chmod(0o600)
            result = self.execute(HETZNER / "check-preview.sh")
            self.assertEqual(result.returncode, 2)
            self.assertNotIn("synthetic", result.stderr)
        login.unlink()
        login.symlink_to("admin.netrc")
        self.assertEqual(self.execute(HETZNER / "check-preview.sh").returncode, 2)
        self.assertFalse((self.root / "attempted").exists())

    def test_netrc_punctuation_survives_validation(self):
        self.stub("curl", "touch attempted; exit 28")
        for value in ("synthetic#example", "synthetic'example"):
            with self.subTest(value=value):
                (self.root / "portal.netrc").write_text(
                    f"machine test-portal.relavium.ai\nlogin user\npassword {value}\n")
                result = self.execute(HETZNER / "check-preview.sh")
                self.assertTrue((self.root / "attempted").is_file(), result.stderr)
                self.assertNotIn(value, result.stderr)
                (self.root / "attempted").unlink()

    def test_comparison_distinguishes_difference_from_failed_read(self):
        self.stub("node", "exit 0")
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
        local = self.root / "apps/portal/dist/index.html"
        local.parent.mkdir(parents=True)
        local.write_text("older document")
        for code, detail in [(1, "index differs"), (2, "comparison inconclusive")]:
            if code == 2:
                local.unlink()
            result = self.execute(HETZNER / "check-preview.sh", "--compare")
            self.assertEqual(result.returncode, code, result.stderr)
            self.assertIn(detail, result.stderr)
        self.stub("curl", "exit 28")
        self.assertEqual(self.execute(HETZNER / "check-preview.sh", "--compare").returncode, 2)

    def test_resource_report_covers_each_service_and_reports_missing_counters(self):
        for command in ("nproc", "free", "df"):
            self.stub(command, "exit 0")
        self.stub("systemctl", 'echo "$@"')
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
        self.assertIn("portal-test-sshd.service test-deploy-sshd.service", result.stdout)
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
        self.jobs = workflow_jobs()
        self.sha = "a" * 40
        self.repo = "HodeTech/relavium-portal"
        self.env = dict(PATH=os.environ["PATH"], RUNNER_TEMP=temp.name, READY="true",
                        GITHUB_STEP_SUMMARY=str(self.root / "summary"),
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
        self.pr_run = dict(id=100, run_number=12, run_attempt=1, event="pull_request",
                           head_branch="development", head_repository=dict(full_name=self.repo),
                           head_sha="b" * 40, pull_requests=[dict(number=1)],
                           display_title="Portal PR 1 - " + "b" * 40,
                           status="completed", conclusion="success")
        self.push = dict(self.pr_run, head_sha=self.sha, head_branch="Master", event="push", pull_requests=[])
        policy = dict(custom_branch_policies=True, protected_branches=False)
        self.results = dict(event=dict(repository=dict(private=True)),
                            repository=dict(id=1501264610, private=True),
                            environment=dict(deployment_branch_policy=policy),
                            targets=dict(total_count=1, branch_policies=[dict(name="Master", type="branch")]),
                            validation=dict(workflow_runs=[self.pr_run]),
                            pulls=[self.pr], checks=dict(check_runs=[self.check]),
                            runs=dict(workflow_runs=[self.push]))

    def step(self, name):
        return next(step for job in self.jobs.values() for step in job["steps"]
                    if step.get("name", "").startswith(name))

    def script(self, name):
        return self.step(name)["run"]

    def test_workflow_policy_and_secret_scope(self):
        deploy = self.jobs["deploy"]
        self.assertEqual(deploy["needs"], "build")
        self.assertEqual(deploy["environment"], dict(name="helsinki-test",
                         deployment="${{ inputs.operation == 'publish' }}"))
        self.assertEqual(deploy["concurrency"], {"group": "helsinki-test", "cancel-in-progress": False})
        self.assertEqual(deploy["permissions"], {"contents": "read", "actions": "read",
                                                "pull-requests": "read", "checks": "read"})
        self.assertEqual(set(deploy["if"].strip().split(" && ")), {
            "github.event_name == 'workflow_dispatch'", "github.repository == 'HodeTech/relavium-portal'",
            "github.ref == 'refs/heads/Master'", "github.run_attempt == 1", "inputs.approved_sha == github.sha",
            "github.event.repository.private == true", "github.actor == 'cemililik'",
            "github.triggering_actor == 'cemililik'"})
        self.assertEqual(self.step("Require the merged PR")["env"]["READY"], "${{ vars.HELSINKI_TEST_READY }}")
        transport = self.step("Use only the approved")
        self.assertEqual(transport["id"], "transfer")
        for name in ("Flag a concurrent update", "Check the public HTTPS"):
            self.assertEqual(self.step(name)["if"],
                "always() && (steps.transfer.outcome == 'success' || steps.transfer.outcome == 'failure')")
        for key, value in (("OPERATION", "inputs.operation"), ("TUNNEL_KEY", "secrets.TEST_TUNNEL_KEY"),
                           ("TEST_KEY", "secrets.TEST_DEPLOY_KEY"), ("DIGEST", "needs.build.outputs.digest")):
            self.assertEqual(transport["env"][key], "${{ " + value + " }}")
        self.assertNotIn("apt-get", str(deploy))
        self.assertNotIn("actions/checkout", str(deploy))
        for job in self.jobs.values():
            for step in job["steps"]:
                if "uses" in step:
                    self.assertRegex(step["uses"], r"@[0-9a-f]{40}$")
                if step != transport:
                    self.assertNotIn("secrets.", str(step))

    def permits(self, name, responses=None, **env):
        for key, value in (self.results | (responses or {})).items():
            if key in ("runs", "validation") and isinstance(value, list):
                value = "\n".join(json.dumps(page) for page in value)
            else:
                value = json.dumps(value)
            (self.root / key).write_text(value)
        script = self.script(name)
        stub = """
gh() {
  case "$2" in
    */pulls|*/check-runs*|*/runs*) [[ "$3" == "--paginate" ]] || exit 91;;
  esac
  case "$2" in
    repos/"$GITHUB_REPOSITORY") cat "$RUNNER_TEMP/repository";;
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

    def test_closed_pr_requires_its_own_run(self):
        step = "Require the merged PR"
        failed = dict(self.pr_run, conclusion="failure")
        for title in (None, "Portal PR 2 - " + "b" * 40, "Portal PR 1 - " + "c" * 40):
            unrelated = dict(self.pr_run, display_title=title, pull_requests=[], run_number=15)
            for runs in ([unrelated], [failed, unrelated]):
                self.assertFalse(self.permits(step, dict(validation=dict(workflow_runs=runs))))
            latest = dict(failed, run_number=16, display_title=title)
            self.assertFalse(self.permits(step, dict(validation=dict(workflow_runs=[self.pr_run, latest]))))
            matching = dict(self.pr_run, pull_requests=[])
            self.assertTrue(self.permits(step, dict(validation=dict(workflow_runs=[unrelated, matching]))))

    def test_release_eligibility(self):
        step = "Require the merged PR"
        self.assertTrue(self.permits(step))
        self.assertTrue(self.permits(step, READY="probe"))
        self.assertFalse(self.permits(step, READY="probe", OPERATION="publish"))
        self.assertTrue(self.permits(step, OPERATION="publish"))
        for links in (None, [], [dict(number=1)]):
            run = dict(self.pr_run, pull_requests=links)
            self.assertTrue(self.permits(step, dict(validation=dict(workflow_runs=[run]))))
        for key, run in (("validation", self.pr_run), ("runs", self.push)):
            for field, value in (("head_branch", "other"), ("head_repository", dict(full_name="another")),
                                 ("status", "in_progress"), ("event", "other")):
                self.assertFalse(self.permits(step, {key:dict(workflow_runs=[dict(run, **{field:value})])}))
            newer = dict(run, run_number=13, id=101)
            for reverse in (True, False):
                for status in ("success", "failure", None):
                    pages = [dict(workflow_runs=[run]), dict(workflow_runs=[dict(newer, conclusion=status)])]
                    if reverse:
                        pages.reverse()
                    self.assertEqual(self.permits(step, {key:pages}), status == "success")
        for change in [dict(READY="false"), dict(GITHUB_RUN_ATTEMPT="2"),
                       dict(HEAD_SHA="c" * 40), dict(EXPECTED="0" * 64)]:
            self.assertFalse(self.permits(step, **change))
        for response in [
            dict(repository=dict(id=1501264610, private=False)),
            dict(repository=dict(id=1, private=True)),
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
            dict(validation=dict(workflow_runs=[dict(self.pr_run, run_attempt=2, conclusion="failure"), self.pr_run])),
            dict(checks=dict(check_runs=[dict(self.check, details_url=self.check["details_url"] + "1")])),
            dict(checks=dict(check_runs=[dict(self.check, app=dict(id=1))])),
            dict(checks=dict(check_runs=[dict(self.check, conclusion="failure")])),
            dict(runs=dict(workflow_runs=[dict(head_sha=self.sha, conclusion="failure")])),
            dict(runs=dict(workflow_runs=[dict(head_sha="b" * 40, conclusion="success")]))
        ]:
            with self.subTest(response=response):
                self.assertFalse(self.permits(step, response))

    def test_transport_stops_before_extraction_on_wrong_digest(self):
        stub = """
curl() { echo test > wireguard-tools_1.0.20210914-1ubuntu4_amd64.deb; }
dpkg-deb() { touch extracted; }
"""
        result = subprocess.run(["bash", "-c", stub + self.script("Prepare the private transport")],
                                env=self.env, capture_output=True, text=True, timeout=5)
        self.assertNotEqual(result.returncode, 0)
        self.assertFalse((self.root / "extracted").exists())

    def test_private_transport(self):
        # Stub every network and privilege boundary. Log commands using synthetic inputs only.
        script = r"""
gh() {
  if [[ "$2" == "repos/$GITHUB_REPOSITORY" ]]; then
    echo "{\"id\":1501264610,\"private\":${PRIVATE:-true}}"
  else
    echo "${HEAD_SHA:-$GITHUB_SHA}"
  fi
}
sudo() {
  echo "$*" >> "$RUNNER_TEMP/calls"
  [[ "$1" != */wg || -z "${BROKEN:-}" ]] || return 1
}
timeout() { echo "$1 $2" >> "$RUNNER_TEMP/calls"; shift 2; "$@"; }
ssh() {
  echo "$*" >> "$RUNNER_TEMP/calls"
  [[ -z "${GH_TOKEN:-}${TEST_KEY:-}${TUNNEL_KEY:-}" ]] || exit 1
  cat > "$RUNNER_TEMP/upload"
  if [[ "${!#}" == probe ]]; then
    if [[ -n "${FAIL_PROBE:-}" ]]; then return "$FAIL_PROBE"; fi
    if [[ -n "${TAMPER:-}" ]]; then echo changed > test.tar; fi
    echo "${PROBE:-portal ready ../1143552 previous=none}"
  else
    if [[ -n "${FAIL_PUBLISH:-}" ]]; then return "$FAIL_PUBLISH"; fi
    echo "${RESULT:-portal active=release-$GITHUB_SHA-abcdef previous=../1143552}"
  fi
}
""" + self.script("Use only the approved")
        env = dict(self.env, DEPLOY_HOST="192.0.2.77", KNOWN_HOSTS="fixture", TEST_KEY="fixture",
                   TUNNEL_KEY="fixture", SERVER_KEY="fixture", GH_TOKEN="fixture",
                   DIGEST=hashlib.sha256(b"test data").hexdigest(), TMPDIR=str(self.root))
        legacy = "portal ready ../1143552"
        mismatch = f"portal active=release-{self.sha}-abcdef previous=../different"
        unchanged = dict(OPERATION="publish", RESULT="portal unchanged active=../1143552 previous=none")
        for change in [{}, dict(OPERATION="publish"), unchanged, dict(PROBE=legacy), dict(TUNNEL_KEY=""),
                       dict(FAIL_PROBE="124"), dict(FAIL_PROBE="255", OPERATION="publish"),
                       dict(FAIL_PUBLISH="124", OPERATION="publish"), dict(FAIL_PUBLISH="255", OPERATION="publish"),
                       dict(BROKEN="yes"), dict(HEAD_SHA="c" * 40), dict(OPERATION="rollback"),
                       dict(PRIVATE="false"), dict(DIGEST="d" * 64), dict(OPERATION="publish", PROBE=legacy),
                       dict(OPERATION="publish", TAMPER="yes"), dict(PROBE="malformed"),
                       dict(OPERATION="publish", RESULT=mismatch), dict(OPERATION="publish", RESULT="unknown")]:
            with self.subTest(change=change):
                (self.root / "release/test.tar").write_text("test data")
                summary = self.root / "summary"
                summary.write_text("")
                calls = self.root / "calls"
                calls.write_text("")
                result = subprocess.run(["bash", "-c", script], env=env | change, capture_output=True,
                                        text=True, timeout=5)
                log = calls.read_text()
                self.assertNotIn("2224", log)
                if "link add" in log:
                    self.assertTrue(log.endswith("ip link del wg-portal\n"))
                if "FAIL_PROBE" in change:
                    self.assertNotEqual(result.returncode, 0)
                    self.assertEqual(log.count(" probe\n"), 1)
                    self.assertNotIn(" publish ", log)
                    self.assertIn("No upload attempted", summary.read_text())
                    continue
                if change.get("RESULT") in ("unknown", mismatch) or "FAIL_PUBLISH" in change:
                    self.assertNotEqual(result.returncode, 0)
                    self.assertEqual(log.count(" publish "), 1)
                    self.assertIn("outcome unknown", summary.read_text())
                    continue
                if change not in ({}, dict(OPERATION="publish"), unchanged):
                    self.assertNotEqual(result.returncode, 0)
                    self.assertNotIn(" publish ", log)
                    if not ({"PROBE", "TAMPER"} & change.keys()):
                        self.assertNotIn("test-portal@", log)
                    continue
                self.assertEqual(result.returncode, 0, result.stderr)
                self.assertIn("allowed-ips 10.203.77.1/32", log)
                self.assertIn("ip route add 10.203.77.1/32 dev wg-portal", log)
                self.assertIn("-p 2225", log)
                self.assertIn("StrictHostKeyChecking=yes", log)
                self.assertIn("ServerAliveInterval=15", log)
                self.assertIn("--kill-after=5s 90s", log)
                publish = change.get("OPERATION") == "publish"
                command = f'publish {self.sha} {env["DIGEST"]}' if publish else "probe"
                self.assertIn("test-portal@10.203.77.1 " + command, log)
                self.assertEqual((self.root / "upload").read_text(), "test data" if publish else "")
                self.assertIn("Receiver probe", summary.read_text())
                if publish:
                    self.assertIn("--kill-after=5s 310s", log)
                    self.assertIn(change.get("RESULT", "previous=../1143552"), summary.read_text())

    def test_concurrent_update(self):
        script = 'gh() { echo "$HEAD_SHA"; }\n' + self.script("Flag a concurrent update")
        for operation in ("probe", "publish"):
            for sha in (self.sha, "c" * 40):
                result = subprocess.run(["bash", "-c", script], capture_output=True, text=True,
                                        env=dict(self.env, OPERATION=operation, HEAD_SHA=sha), timeout=5)
                self.assertEqual(result.returncode, int(sha != self.sha), result.stderr)
                self.assertEqual("access check" in result.stdout, sha != self.sha and operation == "probe")
                self.assertEqual("previous releases" in result.stdout, sha != self.sha and operation == "publish")
