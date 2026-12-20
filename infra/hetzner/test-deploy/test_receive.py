"""Run with python3 -B -m unittest in the receiver directory. No network or SSH."""
import hashlib
import io
import os
from pathlib import Path
import tarfile
import tempfile
import unittest
from unittest.mock import patch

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


def ui():
    for name in ("portal", "admin"):
        yield name + "/index.html", b'<script src="/assets/index-1.js"></script><link href="/assets/index-1.css">'
        yield name + "/assets/index-1.js", b"fixture"
        yield name + "/assets/index-1.css", b"body{}"


class Receipt(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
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

    def publish(self):
        data = archive(ui())
        receive.publish("portal", self.root, data, "a" * 40, hashlib.sha256(data).hexdigest())

    def test_reject_invalid_payloads(self):
        for extra in (("../other", b"x"), ("portal/config", b"x"), ("portal/assets/index-2.js", None),
                      ("portal/index.html", b"duplicate"), ("Caddyfile", b"not allowed")):
            with self.subTest(name=extra[0]), tempfile.TemporaryDirectory() as path:
                with self.assertRaises(ValueError):
                    receive.unpack("portal", archive([*ui(), extra]), Path(path))
        with self.assertRaises(ValueError):
            receive.unpack("uptimefinch", archive([("fixture/store.sqlite", b"x")]), self.root)
        with self.assertRaises(ValueError):
            receive.publish("portal", self.root, archive(ui()), "a" * 40, "0" * 64)

    def test_operator_only_switch(self):
        self.assertIsNone(receive.COMMAND.fullmatch("rollback"))
        self.assertIsNone(receive.COMMAND.fullmatch("publish website " + "a" * 64))
        with self.assertRaises(ValueError):
            receive.resolve_release(self.root, "../../outside")

    @patch.object(receive, "verify_edge")
    @patch.object(receive, "get", side_effect=[b"TEST ", b'{"components":[]}', b"", b""])
    @patch.object(receive.subprocess, "run")
    def test_uptimefinch_reader(self, run, get, edge):
        data = archive([
            ("reader.mjs", b"// synthetic reader"),
            ("fixture/clock", b"1796119200000"),
            ("fixture/public-bindings/relavium-review.localhost.json", b"{}"),
            ("fixture/bulletins/relavium-bulletin.localhost.json", b"{}"),
        ])
        receive.publish("uptimefinch", self.root, data, "a" * 40, hashlib.sha256(data).hexdigest())
        edge.assert_called_once_with("uptimefinch")
        run.assert_called_once_with(
            ["/usr/bin/sudo", "-n", "/usr/bin/systemctl", "restart", "uptimefinch-preview.service"],
            check=True, timeout=25,
        )
        self.assertEqual([c.args[0] for c in get.call_args_list], [18792] * 4)
        self.assertEqual(get.call_args_list[0].kwargs, {"reader": True})
        get.assert_called_with(18792, "relavium-review.localhost", "/staff/login", 404)

    @patch.object(receive.http.client, "HTTPSConnection")
    def test_edge_checks_only_the_publishing_product(self, connect):
        response = connect.return_value.getresponse.return_value
        response.status = 401
        response.getheader.side_effect = {
            "WWW-Authenticate": 'Basic realm="Test"',
            "Cache-Control": "private, no-store",
            "X-Robots-Tag": "noindex, nofollow",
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

    @patch.object(receive, "verify_edge")
    @patch.object(receive, "check")
    def test_publish_then_reverse(self, check, edge):
        self.publish()
        self.assertEqual((self.root / "current/Caddyfile").read_text(), "fixed")
        self.assertEqual(os.readlink(self.ci / "previous"), "../original")
        receive.activate("portal", self.root, os.readlink(self.ci / "previous"))
        self.assertTrue((self.root / "current").samefile(self.root / "original"))
        self.assertEqual(check.call_count, 2)
        self.assertEqual(edge.call_count, 2)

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
