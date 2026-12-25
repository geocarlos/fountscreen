import http.client
import os
import socket
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from fountscreen import server
from fountscreen.server import AppServer

PLAN_CSP = ("default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; "
            "font-src 'self'; connect-src 'self'; media-src 'none'; object-src 'none'; "
            "frame-src 'none'; base-uri 'none'; form-action 'none'")


def _symlink(link: Path, target: Path, *, directory: bool) -> bool:
    """Create a symlink, or for directories fall back to a Windows junction (needs no privilege)."""
    try:
        os.symlink(target, link, target_is_directory=directory)
        return True
    except (OSError, NotImplementedError):
        pass
    if directory and os.name == "nt":
        done = subprocess.run(["cmd", "/c", "mklink", "/J", str(link), str(target)],
                              capture_output=True, check=False)
        return done.returncode == 0 and link.exists()
    return False


class ServerTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls._tmp = tempfile.TemporaryDirectory()
        root = Path(cls._tmp.name)
        cls.root = root
        cls.assets = root / "assets"
        (cls.assets / "content").mkdir(parents=True)
        (cls.assets / "fonts").mkdir()
        (cls.assets / "content" / "m1.json").write_text('{"a": 1}', encoding="utf-8")
        (cls.assets / "index.html").write_text("<!doctype html><title>t</title>", encoding="utf-8")
        (cls.assets / "app.js").write_text("console.log(1)", encoding="utf-8")
        (cls.assets / "mod.mjs").write_text("export {}", encoding="utf-8")
        (cls.assets / "logo.svg").write_text("<svg/>", encoding="utf-8")
        (cls.assets / "fonts" / "a.woff2").write_bytes(b"wOF2")
        (cls.assets / "fonts" / "b.ttf").write_bytes(b"TTF")
        (root / "outside.txt").write_text("outside")
        cls.linked = _symlink(cls.assets / "link.txt", root / "outside.txt", directory=False)
        cls.linked_dir = _symlink(cls.assets / "linkdir", root, directory=True)

        # a separate content override folder with its own secrets next to it
        cls.override = root / "override"
        cls.override.mkdir()
        (cls.override / "c.json").write_text('{"o": 1}', encoding="utf-8")
        (root / "override-secret.txt").write_text("override-outside")

        cls._patch = mock.patch.object(server, "assets_dir", lambda: cls.assets)
        cls._patch.start()
        cls.app = AppServer()
        cls.app.start()

    @classmethod
    def tearDownClass(cls):
        cls.app.stop()
        cls.app.httpd.server_close()
        cls._patch.stop()
        cls._tmp.cleanup()

    def get(self, path: str, *, host: str | None = None, method: str = "GET", app: AppServer | None = None):
        app = app or self.app
        conn = http.client.HTTPConnection("127.0.0.1", app.port, timeout=5)
        try:
            conn.putrequest(method, path, skip_host=host is not None)
            if host is not None:
                conn.putheader("Host", host)
            conn.endheaders()
            r = conn.getresponse()
            return r.status, dict(r.getheaders()), r.read()
        finally:
            conn.close()

    def url(self, rest: str = "", app: AppServer | None = None) -> str:
        return f"{(app or self.app).prefix}/{rest}"

    def test_page_with_csp(self):
        status, headers, body = self.get(self.url())
        self.assertEqual(status, 200)
        self.assertIn(b"<title>t</title>", body)
        self.assertIn("text/html", headers["Content-Type"])
        self.assertEqual(headers["Cache-Control"], "no-store")
        self.assertEqual(self.get(self.url("index.html"))[0], 200)

    def test_page_url_matches(self):
        self.assertEqual(self.app.page_url(), f"http://127.0.0.1:{self.app.port}{self.url()}")

    def test_head_has_no_body(self):
        status, headers, body = self.get(self.url(), method="HEAD")
        self.assertEqual(status, 200)
        self.assertEqual(body, b"")
        self.assertGreater(int(headers["Content-Length"]), 0)

    def test_csp_string_is_exactly_the_plan_value(self):
        self.assertEqual(server.CSP, PLAN_CSP)
        self.assertEqual(self.get(self.url())[1]["Content-Security-Policy"], PLAN_CSP)
        self.assertNotIn("unsafe-inline", server.CSP)
        self.assertNotIn("unsafe-eval", server.CSP)
        self.assertNotIn("http:", server.CSP)
        self.assertNotIn("https:", server.CSP)
        self.assertIn("style-src 'self';", server.CSP)

    def test_index_aliases_never_served_without_csp(self):
        for rel in ("INDEX.HTML", "./index.html", "%2e/index.html", "index.html.", "index.html%20",
                    "index.html::$DATA", "index.html/", "INDEX~1.HTM", "fonts/../index.html"):
            with self.subTest(rel=rel):
                status, headers, _ = self.get(self.url(rel))
                if status == 200:
                    self.assertEqual(headers.get("Content-Security-Policy"), PLAN_CSP)
                else:
                    self.assertEqual(status, 404)
        # the common aliases that resolve on Windows are served with the CSP, not merely refused
        self.assertEqual(self.get(self.url("./index.html"))[1].get("Content-Security-Policy"), PLAN_CSP)

    def test_only_index_carries_csp(self):
        for path in ("app.js", "logo.svg", "content/m1.json", "fonts/a.woff2", "nothing"):
            with self.subTest(path=path):
                self.assertNotIn("Content-Security-Policy", self.get(self.url(path))[1])

    def test_security_headers_on_every_kind_of_response(self):
        for path in ("", "app.js", "nothing.js", "content/m1.json", "content/nope.json"):
            with self.subTest(path=path):
                _, headers, _ = self.get(self.url(path))
                self.assertEqual(headers["Cross-Origin-Resource-Policy"], "same-origin")
                self.assertEqual(headers["X-Content-Type-Options"], "nosniff")
                self.assertEqual(headers["Referrer-Policy"], "no-referrer")
                self.assertEqual(headers["Cache-Control"], "no-store")
        # token mismatch (404) also carries them
        self.assertEqual(self.get("/wrong/")[1]["Cross-Origin-Resource-Policy"], "same-origin")

    def test_mime_types(self):
        for path, ctype, body in (("app.js", "text/javascript", b"console.log(1)"),
                                  ("mod.mjs", "text/javascript", b"export {}"),
                                  ("logo.svg", "image/svg+xml", b"<svg/>"),
                                  ("content/m1.json", "application/json", b'{"a": 1}'),
                                  ("fonts/a.woff2", "font/woff2", b"wOF2"),
                                  ("fonts/b.ttf", "font/ttf", b"TTF")):
            with self.subTest(path=path):
                status, headers, data = self.get(self.url(path))
                self.assertEqual(status, 200)
                self.assertTrue(headers["Content-Type"].startswith(ctype), headers["Content-Type"])
                self.assertEqual(data, body)

    def test_registered_mime_types(self):
        import mimetypes
        self.assertEqual(mimetypes.guess_type("x.woff2")[0], "font/woff2")
        self.assertEqual(mimetypes.guess_type("x.ttf")[0], "font/ttf")
        self.assertEqual(mimetypes.guess_type("x.js")[0], "text/javascript")

    def test_non_get_methods_are_501(self):
        for method in ("POST", "PUT", "DELETE", "PATCH", "OPTIONS"):
            with self.subTest(method=method):
                status, headers, _ = self.get(self.url("app.js"), method=method)
                self.assertEqual(status, 501)
                self.assertEqual(headers["Allow"], "GET, HEAD")
                self.assertEqual(headers["Cross-Origin-Resource-Policy"], "same-origin")

    def test_missing_asset_is_404(self):
        self.assertEqual(self.get(self.url("nothing.js"))[0], 404)
        self.assertEqual(self.get(self.url("fonts/"))[0], 404)  # a directory

    def test_wrong_or_missing_token_is_404(self):
        self.assertEqual(self.get("/")[0], 404)
        self.assertEqual(self.get("/wrongtoken/app.js")[0], 404)
        self.assertEqual(self.get(self.app.prefix)[0], 404)  # no trailing slash

    def test_path_traversal_is_refused(self):
        for rel in ("../outside.txt", "..%2Foutside.txt", "%2e%2e/outside.txt", "fonts/../../outside.txt",
                    "..%5Coutside.txt", "%2e%2e%2foutside.txt", "..%00/outside.txt",
                    "content/../../outside.txt", "content/%2e%2e/%2e%2e/outside.txt"):
            with self.subTest(rel=rel):
                status, _, body = self.get(self.url(rel))
                self.assertEqual(status, 404)
                self.assertNotIn(b"outside", body)

    def test_symlink_out_of_root_is_refused(self):
        checks = [rel for rel, made in (("link.txt", self.linked), ("linkdir/outside.txt", self.linked_dir))
                  if made]
        if not checks:
            self.skipTest("symlinks cannot be created here")
        for rel in checks:
            with self.subTest(rel=rel):
                status, _, body = self.get(self.url(rel))
                self.assertEqual(status, 404)
                self.assertNotIn(b"outside", body)

    def test_host_header_must_be_loopback_with_port(self):
        port = self.app.port
        for host in (f"127.0.0.1:{port}", f"localhost:{port}"):
            self.assertEqual(self.get(self.url(), host=host)[0], 200)
        for host in ("evil.example", f"evil.example:{port}", "127.0.0.1", f"127.0.0.1:{port + 1}", ""):
            with self.subTest(host=host):
                self.assertEqual(self.get(self.url(), host=host)[0], 403)

    def test_a_burst_of_connections_waits_instead_of_being_refused(self):
        app = AppServer()  # not started: nothing accepts, so every connection stays in the backlog
        clients = []
        try:
            for _ in range(40):
                clients.append(socket.create_connection(app.httpd.server_address, timeout=2))
        finally:
            for client in clients:
                client.close()
            app.stop()

    def test_stop_before_start_is_prompt_and_releases_port(self):
        app = AppServer()
        port = app.port
        app.stop()
        app.stop()  # idempotent
        with self.assertRaises(OSError):
            http.client.HTTPConnection("127.0.0.1", port, timeout=2).request("GET", "/")

    def test_stop_twice_after_start_releases_port(self):
        app = AppServer()
        app.start()
        port = app.port
        app.stop()
        app.stop()
        with self.assertRaises(OSError):
            http.client.HTTPConnection("127.0.0.1", port, timeout=2).request("GET", "/")

    def test_tokens_differ_between_servers(self):
        other = AppServer()
        try:
            self.assertNotEqual(other.token, self.app.token)
        finally:
            other.httpd.server_close()


class ContentOverrideTests(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.root = Path(self._tmp.name)
        self.assets = self.root / "assets"
        self.assets.mkdir()
        (self.assets / "index.html").write_text("<!doctype html>", encoding="utf-8")
        (self.assets / "app.js").write_text("//app", encoding="utf-8")
        self.content = self.root / "course"
        self.content.mkdir()
        (self.content / "c.json").write_text('{"o": 1}', encoding="utf-8")
        (self.root / "secret.txt").write_text("secret")
        (self.root / "course-secret.txt").write_text("sibling")  # sibling with a shared name prefix
        patch = mock.patch.object(server, "assets_dir", lambda: self.assets)
        patch.start()
        self.addCleanup(patch.stop)
        self.app = AppServer(content_root=self.content)
        self.app.start()
        self.addCleanup(self._close)
        self.addCleanup(self._tmp.cleanup)

    def _close(self):
        self.app.stop()
        self.app.httpd.server_close()

    def get(self, rel: str, method: str = "GET"):
        conn = http.client.HTTPConnection("127.0.0.1", self.app.port, timeout=5)
        try:
            conn.request(method, f"{self.app.prefix}/{rel}")
            r = conn.getresponse()
            return r.status, r.read()
        finally:
            conn.close()

    def test_override_root_serves_content(self):
        self.assertEqual(self.get("content/c.json"), (200, b'{"o": 1}'))

    def test_default_root_is_assets_content(self):
        (self.assets / "content").mkdir()
        (self.assets / "content" / "d.json").write_text("{}", encoding="utf-8")
        default = AppServer()
        try:
            self.assertEqual(default.content_root, self.assets / "content")
        finally:
            default.httpd.server_close()

    def test_override_does_not_expose_assets_and_vice_versa(self):
        self.assertEqual(self.get("content/app.js")[0], 404)
        self.assertEqual(self.get("c.json")[0], 404)
        self.assertEqual(self.get("app.js")[0], 200)

    def test_override_cannot_escape_its_folder(self):
        for rel in ("content/../secret.txt", "content/..%2Fsecret.txt", "content/%2e%2e/secret.txt",
                    "content/..%5Csecret.txt", "content/../course-secret.txt",
                    "content/../../secret.txt", "content/../app.js"):
            with self.subTest(rel=rel):
                status, body = self.get(rel)
                self.assertEqual(status, 404)
                self.assertNotIn(b"secret", body)
                self.assertNotIn(b"sibling", body)

    def test_override_symlink_out_is_refused(self):
        if not _symlink(self.content / "link.txt", self.root / "secret.txt", directory=False):
            self.skipTest("symlinks cannot be created here")
        self.assertEqual(self.get("content/link.txt")[0], 404)

    def test_override_directory_symlink_out_is_refused(self):
        if not _symlink(self.content / "d", self.root, directory=True):
            self.skipTest("symlinks cannot be created here")
        self.assertEqual(self.get("content/d/secret.txt")[0], 404)

    def test_override_requires_token_and_host(self):
        conn = http.client.HTTPConnection("127.0.0.1", self.app.port, timeout=5)
        conn.request("GET", "/badtoken/content/c.json")
        self.assertEqual(conn.getresponse().status, 404)
        conn.close()
        conn = http.client.HTTPConnection("127.0.0.1", self.app.port, timeout=5)
        conn.putrequest("GET", f"{self.app.prefix}/content/c.json", skip_host=True)
        conn.putheader("Host", "evil.example")
        conn.endheaders()
        self.assertEqual(conn.getresponse().status, 403)
        conn.close()

    def test_override_writes_refused(self):
        self.assertEqual(self.get("content/c.json", method="POST")[0], 501)

    def test_missing_override_folder_is_404_not_a_crash(self):
        app = AppServer(content_root=self.root / "absent")
        app.start()
        try:
            conn = http.client.HTTPConnection("127.0.0.1", app.port, timeout=5)
            conn.request("GET", f"{app.prefix}/content/c.json")
            self.assertEqual(conn.getresponse().status, 404)
            conn.close()
        finally:
            app.stop()
            app.httpd.server_close()


if __name__ == "__main__":
    unittest.main()
