"""Run with python3 -B -m unittest in the receiver directory. No network or SSH."""
import hashlib
from contextlib import redirect_stdout
import io
import json
import os
import signal
from pathlib import Path
import tarfile
import tempfile
import unittest
from unittest.mock import Mock, patch

import package_preview
import receive


def archive(files):
    out = io.BytesIO()
    with tarfile.open(fileobj=out, mode="w") as tar:
        for name, content in files:
            entry = tarfile.TarInfo(name)
            if content is None:
                entry.type = tarfile.SYMTYPE
                entry.linkname = "index.html"
                tar.addfile(entry)
            else:
                entry.size = len(content)
                tar.addfile(entry, io.BytesIO(content))
    return out.getvalue()


def ui(script=b"fixture"):
    for name in ("portal", "admin"):
        title = f"<title>Relavium · {name.title()}</title>"
        yield name + "/index.html", (title + '<script src="/assets/index-1.js"></script>'
                                     '<link href="/assets/index-1.css">').encode()
        yield name + "/assets/index-1.js", script
        yield name + "/assets/index-1.css", b"body{}"


def reader(generation=1, revision=1):
    page = "page-11111111-2222-3333-4444-555555555555"
    route = {"id": "review", "generation": generation}
    binding = {**route, "envId": "relavium-review", "pageId": page,
                   "hostname": "relavium-review.localhost", "publicKey": "example"}
    path = f"fixture/snapshots/relavium-review/{page}"
    snapshot = json.dumps({"revision": revision, "pageKey": "example", "bindings": [route]}).encode()
    digest = hashlib.sha256(snapshot).hexdigest()
    return [
        ("reader.mjs", b"// synthetic reader"),
        ("fixture/clock", b"1796119200000"),
        ("fixture/public-bindings/relavium-review.localhost.json", json.dumps(binding).encode()),
        ("fixture/bulletins/relavium-bulletin.localhost.json", b'{"title":"Example"}'),
        (f"{path}/current.json", json.dumps({"revision": 1, "digest": digest}).encode()),
        (f"{path}/revision-1-{digest}.json", snapshot),
    ]


def set_preview_modes(root):
    # Mirror the baseline inside the private temporary parent, independent of the caller's umask.
    for node in (root, *root.rglob("*")):
        if not node.is_symlink():
            node.chmod(0o755 if node.is_dir() else 0o644)


class Receipt(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name) / "previews" / "product"
        self.root.mkdir(parents=True)
        self.ci = self.root / "ci"
        self.ci.mkdir()
        (self.root / "original").mkdir()
        (self.root / "baseline").symlink_to("original")
        (self.root / "current").symlink_to("ci/active")
        (self.ci / "active").symlink_to("../original")
        (self.root / "Caddyfile").write_text("fixed")
        lib = patch.object(receive, "LIB", self.root)
        lib.start()
        self.addCleanup(lib.stop)
        receive.unpack("portal", archive(ui(b"baseline")), self.root / "original")
        set_preview_modes(self.root.parent)

    def publish(self, script=b"fixture"):
        data = archive(ui(script))
        receive.publish("portal", self.root, data, "a" * 40, hashlib.sha256(data).hexdigest())

    def test_reject_invalid_payloads(self):
        for extra in (("../other", b"x"), ("/absolute", b"x"), ("portal/config", b"x"), ("portal/assets/index-2.js", None),
                      ("portal/index.html", b"duplicate"), ("Caddyfile", b"not allowed")):
            with self.subTest(name=extra[0]), tempfile.TemporaryDirectory() as path:
                data, dest = archive([*ui(), extra]), Path(path)
                with self.assertRaises(ValueError):
                    receive.unpack("portal", data, dest)
        store = archive([("fixture/store.sqlite", b"x")])
        with self.assertRaises(ValueError):
            receive.unpack("uptimefinch", store, self.root)
        data = archive(ui())
        with self.assertRaisesRegex(ValueError, "Transport digest"):
            receive.publish("portal", self.root, data, "a" * 40, "0" * 64)
        with self.assertRaisesRegex(ValueError, "Invalid upload size"):
            receive.unpack("portal", bytes(receive.MAX + 1), self.root)

    def test_tar_metadata_and_non_regular_members(self):
        for kind in (tarfile.DIRTYPE, tarfile.LNKTYPE, tarfile.REGTYPE):
            with self.subTest(kind=kind):
                out = io.BytesIO()
                with tarfile.open(fileobj=out, mode="w", format=tarfile.PAX_FORMAT) as tar:
                    entry = tarfile.TarInfo("portal/index.html")
                    entry.type = kind
                    if kind == tarfile.REGTYPE:
                        entry.pax_headers = {"comment": "extra"}
                        entry.size = 1
                    tar.addfile(entry, io.BytesIO(b"x"))
                payload = out.getvalue()
                with self.assertRaisesRegex(ValueError, "Invalid test bundle entry"):
                    receive.unpack("portal", payload, self.root)

    def test_repeatable_archive_matches_six_file_evidence(self):
        apps = self.root / "apps"
        for name, data in ui():
            app, relative = name.split("/", 1)
            dest = apps / app / "dist" / relative
            dest.parent.mkdir(parents=True, exist_ok=True)
            dest.write_bytes(data)
        (apps / "admin/dist/artifact.json").write_bytes(b"excluded")
        first = self.root / "test.tar"
        second = self.root / "other.tar"
        with redirect_stdout(io.StringIO()) as summary:
            package_preview.package(apps, first)
        self.assertEqual(set(summary.getvalue().splitlines()),
                         {hashlib.sha256(data).hexdigest() + " " + name
                          for name, data in [*ui(), (first.name, first.read_bytes())]})
        os.utime(dest, (100, 100))
        dest.chmod(0o600)
        with redirect_stdout(io.StringIO()):
            package_preview.package(apps, second)
        self.assertEqual(first.read_bytes(), second.read_bytes())
        with tarfile.open(first) as tar:
            self.assertCountEqual(tar.getnames(), dict(ui()))
        with self.assertRaises(FileExistsError):
            package_preview.package(apps, first)
        self.assertEqual(first.read_bytes(), second.read_bytes())
        failed = self.root / "failed.tar"
        with patch.object(receive, "MAX", len(first.read_bytes()) - 1), self.assertRaisesRegex(
                ValueError, "Invalid upload size"):
            package_preview.package(apps, failed)
        self.assertFalse(failed.exists())
        real_open = Path.open

        def short_write(path, mode, *args, **kwargs):
            file = real_open(path, mode, *args, **kwargs)
            if path == failed:
                write = file.write
                file.write = lambda data: write(data[:10])
            return file

        with patch.object(Path, "open", short_write), self.assertRaises(OSError):
            package_preview.package(apps, failed)
        self.assertFalse(failed.exists())
        dest.unlink()
        with self.assertRaisesRegex(ValueError, "Incomplete UI"):
            package_preview.package(apps, self.root / "failed.tar")
        self.assertFalse((self.root / "failed.tar").exists())

    def test_operator_only_switch(self):
        self.assertIsNone(receive.COMMAND.fullmatch("rollback"))
        self.assertIsNone(receive.COMMAND.fullmatch("publish website " + "a" * 64))
        with self.assertRaises(ValueError):
            receive.resolve_release(self.root, "../../outside")

    def test_cleanup_with_no_active_preserves_the_original_failure(self):
        (self.ci / "active").unlink()
        with patch.object(receive, "unpack", side_effect=ValueError("bad archive")), self.assertRaisesRegex(
                ValueError, "bad archive"):
            self.publish()
        self.assertEqual(list(self.ci.glob("release-*")), [])

    def test_reject_unsafe_external_unpacker_entries_before_chmod(self):
        external = self.root / "outside"
        external.write_bytes(b"synthetic")
        external.chmod(0o600)
        digest = hashlib.sha256(b"static").hexdigest()
        for make in (lambda path: os.link(external, path), os.mkfifo, lambda path: path.symlink_to(external)):
            def unsafe(data, dest, make=make):
                make(dest / "index.html")
            with patch.object(receive.runpy, "run_path", return_value={"inspect_archive": unsafe}), \
                    patch.object(receive.os, "fchmod") as chmod, self.assertRaisesRegex(ValueError, "Invalid staged"):
                receive.publish("website", self.root, b"static", "b" * 40, digest)
            chmod.assert_not_called()
            self.assertEqual(external.stat().st_mode & 0o777, 0o600)
            self.assertEqual(os.readlink(self.ci / "active"), "../original")
            self.assertFalse(list(self.ci.glob("release-*")))

    @patch.object(receive, "check")
    @patch.object(receive, "verify_edge")
    def test_repair_only_a_missing_previous_target_locally(self, edge, check):
        prior = "release-" + "a" * 40 + "-missing"
        previous = self.ci / "previous"
        receive.point(previous, prior)
        with self.assertRaisesRegex(ValueError, "Release missing"):
            self.publish()
        with (patch.object(receive, "BASE") as base, patch.object(receive.os, "umask"),
              patch.object(receive.pwd, "getpwuid", return_value=Mock(pw_name="test-portal")),
              patch.object(receive.signal, "signal"),
              patch.object(receive.sys, "argv", ["receive", "repair-previous"]),
              patch.dict(os.environ, {"SSH_ORIGINAL_COMMAND": "repair-previous"})):
            base.__truediv__.return_value = self.root
            with self.assertRaises(ValueError):
                receive.main()
            del os.environ["SSH_ORIGINAL_COMMAND"]
            for invalid in ("../other", "../original", "unknown"):
                receive.point(previous, invalid)
                with self.assertRaises(ValueError):
                    receive.main()
            receive.point(previous, prior)
            (self.ci / prior).symlink_to("deleted")
            with self.assertRaisesRegex(ValueError, "still exists"):
                receive.main()
            (self.ci / prior).unlink()
            edge.side_effect = ValueError("unhealthy")
            with self.assertRaisesRegex(ValueError, "unhealthy"):
                receive.main()
            self.assertEqual(os.readlink(previous), prior)
            edge.side_effect = None
            receive.main()
            self.assertFalse(os.path.lexists(previous))
            self.assertEqual(os.readlink(self.ci / "active"), "../original")
            self.assertEqual(check.call_count, 2)
            self.publish()
            self.assertEqual(os.readlink(previous), "../original")

    def test_wrong_ui_origin(self):
        for portal, admin in (("Admin", "Portal"), ("Portal", "Portal"), ("Admin", "Admin")):
            files = [(p, data.replace(b"Portal", portal.encode()) if p.startswith("portal/")
                      else data.replace(b"Admin", admin.encode())) for p, data in ui()]
            with tempfile.TemporaryDirectory() as tmp:
                data, dest = archive(files), Path(tmp)
                with self.assertRaisesRegex(ValueError, "Wrong preview origin"):
                    receive.unpack("portal", data, dest)

    def test_reader_needs_current_and_matching_snapshot(self):
        for files in (reader()[:4], reader()[:5], reader()[:5] + [(reader()[-1][0], b"{}")],
                      reader(2)[:4] + reader()[4:], reader(revision=True)):
            with tempfile.TemporaryDirectory() as tmp:
                data, dest = archive(files), Path(tmp)
                with self.assertRaises((ValueError, FileNotFoundError)):
                    receive.unpack("uptimefinch", data, dest)
        for index, field, content in [(1, "", b"0"), (2, "hostname", "wrong"), (4, "revision", False)]:
            files = reader()
            name, raw = files[index]
            files[index] = name, (json.dumps({**json.loads(raw), field: content}).encode() if field else content)
            with self.subTest(name=name), tempfile.TemporaryDirectory() as tmp:
                data, dest = archive(files), Path(tmp)
                with self.assertRaises(ValueError):
                    receive.unpack("uptimefinch", data, dest)

    @patch.object(receive, "verify_edge")
    @patch.object(receive, "get", side_effect=[
        ValueError("Stale reader binding"), b"old", b"TEST ", b'{"page":"example","revision":1,"components":[]}',
        b"History", b"Bulletin", b""])
    @patch.object(receive.subprocess, "run")
    def test_uptimefinch_reader(self, run, get, edge):
        receive.unpack("uptimefinch", archive(reader()), self.root / "original")
        data = archive(reader(2))
        with patch.object(receive.time, "sleep") as delay:
            receive.publish("uptimefinch", self.root, data, "a" * 40, hashlib.sha256(data).hexdigest())
        self.assertEqual(delay.call_count, 2)
        edge.assert_called_once_with("uptimefinch")
        run.assert_called_once_with(
            ["/usr/bin/sudo", "-n", "/usr/bin/systemctl", "restart", "uptimefinch-preview.service"],
            check=True, timeout=25,
        )
        self.assertEqual([c.args[0] for c in get.call_args_list], [18792] * 7)
        self.assertEqual(get.call_args_list[0].kwargs,
                         {"binding": receive.reader_identity(self.root / "current")[0]})
        get.assert_any_call(18792, "relavium-review.localhost", "/bulletin", reader=True)
        get.assert_called_with(18792, "relavium-review.localhost", "/staff/login", 404,
                               binding=receive.reader_identity(self.root / "current")[0])

    @patch.object(receive, "verify_edge")
    @patch.object(receive.http.client, "HTTPConnection")
    @patch.object(receive.subprocess, "run")
    def test_stale_reader_restarts_previous_release(self, run, connection, edge):
        receive.unpack("uptimefinch", archive(reader()), self.root / "original")
        old, _, _ = receive.reader_identity(self.root / "original")
        response = connection.return_value.getresponse.return_value
        response.getheader.side_effect = {
            "X-UptimeFinch-Preview": "synthetic", "X-UptimeFinch-Binding": old
        }.get
        response.read.side_effect = [b"TEST ", b'{"page":"example","revision":1,"components":[]}',
                                     b"History", b"Bulletin", b""]
        # All readiness attempts see the old binding. Only the restored release may serve it.
        connection.return_value.getresponse.side_effect = [
            *([response] * 34), Mock(status=404, read=Mock(return_value=b""),
                                    getheader={"X-UptimeFinch-Preview": "synthetic"}.get)]
        response.status = 200
        data = archive(reader(2))
        digest = hashlib.sha256(data).hexdigest()
        with patch.object(receive.time, "sleep"), self.assertRaisesRegex(ValueError, "Stale reader binding"):
            receive.publish("uptimefinch", self.root, data, "b" * 40, digest)
        self.assertEqual(run.call_count, 2)
        self.assertEqual(os.readlink(self.ci / "active"), "../original")
        edge.assert_not_called()

    @patch.object(receive, "verify_edge")
    @patch.object(receive, "get")
    @patch.object(receive.subprocess, "run")
    def test_reader_cancellation_and_recovery(self, run, get, edge):
        receive.unpack("uptimefinch", archive(reader()), self.root / "original")
        data = archive(reader(2))
        digest = hashlib.sha256(data).hexdigest()
        healthy = [b"TEST ", b'{"page":"example","revision":1,"components":[]}', b"History", b"Bulletin", b""]
        get.side_effect = [InterruptedError(), *healthy]
        with self.assertRaises(InterruptedError):
            receive.publish("uptimefinch", self.root, data, "b" * 40, digest)
        self.assertEqual(run.call_count, 2)
        self.assertEqual(os.readlink(self.ci / "active"), "../original")
        self.assertFalse((self.ci / "previous").is_symlink())
        edge.assert_not_called()
        get.side_effect = [*healthy, *healthy]
        receive.publish("uptimefinch", self.root, data, "b" * 40, digest)
        next((self.root / "current/fixture/snapshots").rglob("current.json")).unlink()
        receive.activate("uptimefinch", self.root, "../original", rollback=True)
        self.assertEqual(run.call_count, 4)
        self.assertEqual(os.readlink(self.ci / "active"), "../original")
        self.assertFalse(os.path.lexists(self.ci / "previous"))

    @patch.object(receive.http.client, "HTTPSConnection")
    def test_edge_checks_only_the_publishing_product(self, connect):
        response = connect.return_value.getresponse.return_value
        response.status = 401
        response.getheader.side_effect = {
            "WWW-Authenticate": 'Basic realm="Test"',
            "Cache-Control": "private, no-store",
            "X-Robots-Tag": "noindex, nofollow",
            "X-UptimeFinch-Proxy": "loopback-v1",
        }.get
        expected = {
            "website": ["test-www.relavium.ai"],
            "catalog": ["test-catalog.relavium.ai"],
            "portal": ["test-portal.relavium.ai", "test-admin.relavium.ai",
                       "test-api.relavium.ai", "test-gateway.relavium.ai"],
            "uptimefinch": ["test-status.uptimefinch.com", "test-management.uptimefinch.com",
                            "test-admin.uptimefinch.com"],
        }
        self.assertEqual(set(receive.HOSTS), set(expected))
        for app, hosts in expected.items():
            connect.reset_mock()
            receive.verify_edge(app)
            self.assertCountEqual([c.args[0] for c in connect.call_args_list], hosts)
            self.assertEqual(connect.return_value.close.call_count, len(hosts))
        response.status = 200
        with self.assertRaisesRegex(ValueError, "Test login unavailable"):
            receive.verify_edge("uptimefinch")

    @patch.object(receive.http.client, "HTTPConnection")
    def test_reader_marker(self, connection):
        response = connection.return_value.getresponse.return_value
        response.status = 200
        response.read.return_value = b"TEST "
        for headers in ({}, {"X-UptimeFinch-Preview": "live"}, {"X-Previous-Preview": "synthetic"}):
            response.getheader.side_effect = headers.get
            with self.assertRaisesRegex(ValueError, "Unexpected preview reader"):
                receive.get(18792, "relavium-review.localhost", "/?lang=tr", reader=True)
        response.getheader.side_effect = {"X-UptimeFinch-Preview": "synthetic"}.get
        self.assertEqual(receive.get(18792, "relavium-review.localhost", "/?lang=tr", reader=True), b"TEST ")
        response.status = 404
        receive.get(18792, receive.READER_HOST, "/staff/login", 404, binding="current")
        response.getheader.side_effect = {}.get
        with self.assertRaisesRegex(ValueError, "Unexpected preview reader"):
            receive.get(18792, receive.READER_HOST, "/staff/login", 404, binding="current")
        response.getheader.side_effect = {"X-UptimeFinch-Preview": "synthetic", "X-UptimeFinch-Binding": "old"}.get
        with self.assertRaisesRegex(ValueError, "Stale reader binding"):
            receive.get(18792, receive.READER_HOST, "/staff/login", 404, binding="current")

    @patch.object(receive, "verify_edge")
    @patch.object(receive, "check")
    def test_publish_then_reverse(self, check, edge):
        self.publish()
        self.assertFalse((self.root / "current/Caddyfile").exists())
        self.assertEqual(os.readlink(self.ci / "previous"), "../original")
        damaged = (self.ci / "active").resolve()
        (self.root / "current/admin/assets/index-1.js").unlink()
        receive.activate("portal", self.root, os.readlink(self.ci / "previous"), rollback=True)
        self.assertTrue((self.root / "current").samefile(self.root / "original"))
        self.assertTrue(damaged.is_dir())
        self.assertFalse(os.path.lexists(self.ci / "previous"))
        self.assertEqual(check.call_count, 2)
        self.assertEqual(edge.call_count, 2)
        with (patch.object(receive, "BASE") as base,
              patch.object(receive.pwd, "getpwuid") as lookup,
              patch.object(receive.signal, "signal"),
              patch.object(receive.os, "umask"),
              patch.object(receive, "check_portal") as origins,
              patch.object(receive.sys, "argv", ["receive"]),
              patch.dict(os.environ, {"SSH_ORIGINAL_COMMAND": "probe"}),
              redirect_stdout(io.StringIO()) as output):
            base.__truediv__.return_value = self.root
            lookup.return_value.pw_name = "test-portal"
            receive.main()
        origins.assert_called_once_with(self.root / "original")
        self.assertEqual(output.getvalue(), "portal ready ../original previous=none\n")

    @patch.object(receive, "verify_edge", side_effect=ValueError("no test login"))
    @patch.object(receive, "check")
    def test_failed_challenge_restores_old_files(self, check, _edge):
        with self.assertRaises(ValueError):
            self.publish()
        self.assertEqual(os.readlink(self.ci / "active"), "../original")
        self.assertEqual(check.call_count, 2)
        self.assertEqual(list(self.ci.glob("release-*")), [])

    @patch.object(receive, "verify_edge")
    @patch.object(receive, "check", side_effect=[InterruptedError(), None])
    def test_interruption_rolls_back(self, _check, _edge):
        with self.assertRaises(InterruptedError):
            self.publish()
        self.assertEqual(os.readlink(self.ci / "active"), "../original")

    @patch.object(receive, "verify_edge")
    @patch.object(receive, "check")
    def test_interruption_after_previous_update(self, _check, _edge):
        real = receive.point

        def replace_then_interrupt(link, destination):
            real(link, destination)
            if link.name == "previous" and destination == active:
                raise InterruptedError()

        for previous in (None, "../original"):
            active = os.readlink(self.ci / "active")
            with patch.object(receive, "point", replace_then_interrupt), self.assertRaises(InterruptedError):
                self.publish(b"different")
            self.assertEqual(os.readlink(self.ci / "active"), active)
            if previous:
                self.assertEqual(os.readlink(self.ci / "previous"), previous)
            else:
                self.assertFalse((self.ci / "previous").is_symlink())
                self.publish()

    @patch.object(receive, "verify_edge")
    @patch.object(receive, "get")
    def test_retry_checks_both_origins_without_replacing_rollback(self, get, edge):
        def served(port, host, path, status=200):
            app = {18788: "portal", 18789: "admin"}[port]
            if host == "wrong.localhost":
                self.assertEqual((path, status), ("/", 404))
                return b""
            self.assertEqual(host, f"{app}.localhost:{port}")
            if path in ("/artifact.json", "/Caddyfile"):
                self.assertEqual(status, 404)
                return b""
            return (self.root / "current" / app / (path[1:] or "index.html")).read_bytes()

        get.side_effect = served
        self.publish()
        active = os.readlink(self.ci / "active")
        self.publish()
        self.assertEqual(get.call_count, 24)
        self.assertEqual(edge.call_count, 2)
        self.assertEqual(os.readlink(self.ci / "active"), active)
        self.assertEqual(os.readlink(self.ci / "previous"), "../original")
        self.assertEqual(list(self.ci.glob("release-*")), [self.ci / active])
        extra = self.root / "original/admin/extra.txt"
        extra.write_text("synthetic")
        extra.chmod(0o644)
        with self.assertRaisesRegex(ValueError, "Unexpected UI entry"):
            receive.activate("portal", self.root, "../original", rollback=True)
        extra.unlink()
        for file in ("assets/index-1.js", "index.html", "assets/index-1.css", "assets", ""):
            path = self.root / "original/admin" / file
            if path.is_dir():
                path.rmdir()
            else:
                path.unlink()
            with self.assertRaises(ValueError):
                receive.activate("portal", self.root, "../original", rollback=True)
            self.assertEqual(os.readlink(self.ci / "active"), active)
        self.assertEqual(get.call_count, 24)

    @patch.object(receive, "verify_edge")
    @patch.object(receive, "check")
    def test_missing_active_allows_only_a_distinct_local_rollback(self, check, _edge):
        self.publish()
        old = os.readlink(self.ci / "active")
        (self.ci / old).rename(self.root / "unavailable")
        with self.assertRaisesRegex(ValueError, "Release missing"):
            self.publish(b"changed")
        outer = self.root / "current"
        receive.point(outer, "ci/" + old)
        with self.assertRaisesRegex(ValueError, "operator override"):
            receive.activate("portal", self.root, "../original", rollback=True)
        receive.point(outer, "ci/active")
        with self.assertRaisesRegex(ValueError, "distinct rollback"):
            receive.activate("portal", self.root, old, rollback=True)
        receive.activate("portal", self.root, "../original", rollback=True)
        self.assertTrue(outer.samefile(self.root / "original"))
        self.assertFalse((self.ci / "previous").is_symlink())
        self.assertEqual(check.call_count, 2)

    @patch.object(receive, "verify_edge")
    @patch.object(receive, "check")
    def test_second_signal_waits_for_both_pointers(self, _check, _edge):
        self.publish()
        original = receive.point
        active = os.readlink(self.ci / "active")
        previous = os.readlink(self.ci / "previous")
        for sig in (signal.SIGTERM, signal.SIGHUP):
            restored = []
            def interrupt(link, target, sig=sig, restored=restored):
                if link.name == "active" and target == active:
                    signal.raise_signal(sig)
                original(link, target)
                if link.name == "previous" and target == active:
                    signal.raise_signal(sig)
                if link.name == "previous" and target == previous:
                    restored.append(target)
            with patch.object(receive, "point", interrupt), self.assertRaises(InterruptedError):
                self.publish(b"different")
            self.assertEqual(restored, [previous])
            self.assertEqual(os.readlink(self.ci / "active"), active)
            self.assertEqual(os.readlink(self.ci / "previous"), previous)

    @patch.object(receive.http.client, "HTTPSConnection")
    def test_edge_requires_all_headers_and_no_cookies(self, connect):
        result = connect.return_value.getresponse.return_value
        result.status = 401
        headers = {"WWW-Authenticate": "Basic realm=Test", "Cache-Control": "no-store",
                   "X-Robots-Tag": "noindex", "X-UptimeFinch-Proxy": "loopback-v1"}
        for field in [*headers, "Set-Cookie"]:
            result.getheader.side_effect = {**headers, field: "unexpected"}.get
            with self.subTest(field=field), self.assertRaisesRegex(ValueError, "Test login|reader proxy"):
                receive.verify_edge("uptimefinch")
        self.assertEqual(result.close.call_count, 5)

    @patch.object(receive.http.client, "HTTPConnection")
    def test_oversized_response_is_closed(self, connect):
        response = connect.return_value.getresponse.return_value
        response.status = 200
        response.read.return_value = b"too long"
        with patch.object(receive, "MAX", 7), self.assertRaisesRegex(ValueError, "Oversized"):
            receive.get(18788, "portal.localhost", "/")
        response.close.assert_called_once()

    @patch.object(receive.http.client, "HTTPConnection")
    @patch.object(receive, "verify_edge")
    def test_slow_response_has_total_deadline_and_restores_both_links(self, edge, connect):
        with patch.object(receive, "check"):
            self.publish()
        active = os.readlink(self.ci / "active")
        old_handler = signal.getsignal(signal.SIGALRM)
        response = connect.return_value.getresponse.return_value
        response.status = 200

        def trickle(_size):
            self.assertGreater(signal.getitimer(signal.ITIMER_REAL)[0], 0)
            signal.raise_signal(signal.SIGALRM)

        response.read.side_effect = trickle
        probe = receive.check

        def check_new(app, root, release):
            if release.name == active:
                self.assertGreater(signal.getitimer(signal.ITIMER_REAL)[0], 0)
                return
            probe(app, root, release)

        with (patch.object(receive, "check", side_effect=check_new) as checks,
              self.assertRaises(receive.VerificationTimeout)):
            self.publish(b"changed")
        self.assertEqual(checks.call_count, 2)
        self.assertEqual(edge.call_count, 1)
        self.assertEqual(os.readlink(self.ci / "active"), active)
        self.assertEqual(os.readlink(self.ci / "previous"), "../original")
        response.close.assert_called_once()
        self.assertEqual(signal.getitimer(signal.ITIMER_REAL), (0, 0))
        self.assertEqual(signal.getsignal(signal.SIGALRM), old_handler)

    def test_empty_static_pair(self):
        for app in ("website", "catalog"):
            with tempfile.TemporaryDirectory(dir=self.ci) as stage:
                release = Path(stage)
                receive.point(self.ci / "active", release.name)
                (release / "assets").mkdir()
                release.chmod(0o755)
                (release / "assets").chmod(0o755)
                with self.assertRaisesRegex(ValueError, "Missing static entry"):
                    receive.check(app, self.root, release)

    @patch.object(receive, "verify_edge")
    @patch.object(receive.pwd, "getpwnam", return_value=Mock(pw_uid=99999, pw_gid=99999, pw_name="caddy"))
    @patch.object(receive.os, "getgrouplist", return_value=[os.getgid()])
    def test_static_unpack_and_baseline_rollback(self, groups, _caddy, _edge):
        for app in ("website", "catalog"):
            with self.subTest(app=app):
                script = self.root / f"{app}-deploy.py"
                function = "inspect_archive" if app == "website" else "unpack"
                script.write_text(f"def {function}(data, dest):\n    (dest / 'index.html').write_bytes(data)\n")
                entry = Path("catalog/index.html" if app == "catalog" else "index.html")
                baseline = self.root / "original" / entry
                baseline.parent.mkdir(exist_ok=True)
                baseline.write_bytes(b"static")
                baseline.parent.chmod(0o755)
                baseline.chmod(0o644)
                data = b"updated"
                receive.publish(app, self.root, data, "e" * 40, hashlib.sha256(data).hexdigest())
                active = os.readlink(self.ci / "active")
                live = self.root / "current" / entry
                self.assertEqual(live.read_bytes(), data)
                self.assertEqual(live.stat().st_mode & 0o777, 0o644)
                live.chmod(0o600)
                with self.assertRaisesRegex(ValueError, "Unreadable asset"):
                    receive.check_static(app, self.root, self.ci / active)
                live.chmod(0o644)
                for directory in (self.root.parent, self.root, self.ci):
                    directory.chmod(0o700)
                    with self.assertRaisesRegex(ValueError, "Untraversable preview path"):
                        receive.check_static(app, self.root, self.ci / active)
                    directory.chmod(0o755)
                baseline.write_bytes(b"")
                with self.assertRaisesRegex(ValueError, "Unreadable asset"):
                    receive.activate(app, self.root, "../original", rollback=True)
                self.assertEqual(os.readlink(self.ci / "active"), active)
                baseline.write_bytes(b"valid")
                baseline.chmod(0o640)
                groups.return_value = [baseline.stat().st_gid + 1]
                with self.assertRaisesRegex(ValueError, "Unreadable asset"):
                    receive.activate(app, self.root, "../original", rollback=True)
                self.assertEqual(os.readlink(self.ci / "active"), active)
                groups.return_value = [baseline.stat().st_gid]
                live.write_bytes(b"")
                receive.activate(app, self.root, "../original", rollback=True)
                self.assertEqual(live.read_bytes(), b"valid")
                self.assertFalse(os.path.lexists(self.ci / "previous"))

    @patch.object(receive, "check")
    @patch.object(receive, "verify_edge")
    def test_retention_preserves_pointers_and_skips_links(self, _edge, _check):
        self.publish(b"oldest")
        first = os.readlink(self.ci / "active")
        os.utime(self.ci / first, (1, 1))
        extra = []
        for i in range(4):
            path = self.ci / ("release-" + "c" * 40 + f"-extra{i}")
            path.mkdir()
            os.utime(path, (2 + i, 2 + i))
            extra.append(path)
        link = self.ci / ("release-" + "d" * 40 + "-symlink")
        link.symlink_to("../original")
        self.publish(b"newest")
        self.assertTrue((self.ci / first).is_dir())
        self.assertEqual(os.readlink(self.ci / "previous"), first)
        self.assertEqual([p.exists() for p in extra], [False, False, True, True])
        self.assertTrue(link.is_symlink())
        with self.assertRaisesRegex(ValueError, "Release missing"):
            receive.resolve_release(self.root, link.name)

    @patch.object(receive.http.client, "HTTPConnection")
    def test_wrong_asset_or_exposed_configuration(self, connect):
        response = connect.return_value.getresponse.return_value
        response.status = 200
        response.read.return_value = b"mismatch"
        release = self.root / "original"
        with self.assertRaisesRegex(ValueError, "Wrong web content"):
            receive.check_portal(release)
        response.read.side_effect = list(receive.web_files(release).values())[:3]
        with self.assertRaisesRegex(ValueError, "Unexpected origin response"):
            receive.check_portal(release)

    @patch.object(receive, "check_portal")
    @patch.object(receive, "verify_edge")
    @patch.object(receive, "BASE")
    @patch.object(receive.pwd, "getpwuid")
    @patch.object(receive.signal, "signal")
    @patch.object(receive.os, "umask")
    def test_command_gates(self, _umask, _signal, lookup, base, verify, check):
        base.__truediv__.return_value = self.root
        entry = lookup.return_value
        with patch.dict(os.environ, {"SSH_ORIGINAL_COMMAND": "probe"}), patch.object(receive.sys, "argv", ["receive"]):
            entry.pw_name = "other"
            with self.assertRaisesRegex(ValueError, "Unknown receiver"):
                receive.main()
            entry.pw_name = "test-uptimefinch"
            with self.assertRaisesRegex(ValueError, "Retired publishing"):
                receive.main()
            entry.pw_name = "test-portal"
            with redirect_stdout(io.StringIO()) as probe:
                receive.main()
            self.assertEqual(probe.getvalue(), "portal ready ../original previous=none\n")
            check.assert_called_once_with(self.root / "original")
            _umask.assert_called_with(0o077)
            verify.assert_called_once_with("portal")
            check.side_effect = ValueError("wrong content")
            with self.assertRaisesRegex(ValueError, "wrong content"):
                receive.main()
            check.side_effect = None
            for invalid in ("../original", "../other", "release-" + "d" * 40 + "-missing"):
                receive.point(self.ci / "previous", invalid)
                with self.assertRaises(ValueError):
                    receive.main()
            (self.ci / "previous").unlink()
            receive.point(self.root / "current", "original")
            with self.assertRaisesRegex(ValueError, "operator override"):
                receive.main()
            receive.point(self.root / "current", "ci/active")
            verify.assert_called_once_with("portal")
            with (self.ci / ".lock").open("a") as held:
                receive.fcntl.flock(held, receive.fcntl.LOCK_EX)
                with self.assertRaises(BlockingIOError):
                    receive.main()
            os.environ["SSH_ORIGINAL_COMMAND"] = "rollback"
            with self.assertRaisesRegex(ValueError, "Expected publish"):
                receive.main()
            receive.sys.argv.append("rollback")
            with self.assertRaisesRegex(ValueError, "Expected local rollback"):
                receive.main()
            receive.sys.argv.pop()
            os.environ["SSH_ORIGINAL_COMMAND"] = "publish " + "a" * 40 + " " + "0" * 64
            with (patch.object(receive.sys, "stdin", Mock(buffer=io.BytesIO(b"fixture"))),
                  self.assertRaisesRegex(ValueError, "Transport digest")):
                receive.main()
            entry.pw_name = "test-uptimefinch"
            with self.assertRaisesRegex(ValueError, "Retired publishing"):
                receive.main()
            entry.pw_name = "test-portal"
            os.environ.pop("SSH_ORIGINAL_COMMAND")
            receive.sys.argv.append("rollback")
            self.publish()
            receive.main()
            self.assertEqual(os.readlink(self.ci / "active"), "../original")

    @patch.object(receive, "verify_edge")
    @patch.object(receive, "check")
    def test_first_signal_at_recovery_entry(self, _check, edge):
        self.publish()
        active = os.readlink(self.ci / "active")
        restore = receive.restore_links
        edge.side_effect = ValueError("edge verification failed")

        def interrupted_restore(*args):
            signal.raise_signal(signal.SIGHUP)
            restore(*args)
            signal.raise_signal(signal.SIGTERM)

        with (patch.object(receive, "restore_links", interrupted_restore),
              self.assertRaises(InterruptedError)):
            self.publish(b"different")
        self.assertEqual(os.readlink(self.ci / "previous"), "../original")
        self.assertEqual(os.readlink(self.ci / "active"), active)
