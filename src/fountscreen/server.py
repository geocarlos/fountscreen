"""Loopback HTTP server that feeds the WebView.

URL layout (everything sits under a random per-process token):

    /<tok>/                the app page (assets/index.html)
    /<tok>/<file>          bundled assets (JS modules, CSS, fonts, icons)
    /<tok>/content/<file>  the compiled course; served from ``content_root`` (default
                           ``assets_dir()/content``; the launcher may pass another folder, preview only)

Documents never travel through the server: Python reads and writes them through the JS bridge.
Only the page carries the CSP (module scripts inherit it). Only GET and HEAD are answered; every other
method gets 501. The asset root and the content root are both guarded: token prefix, Host check,
percent-decoding before resolving, and a resolved-path containment check (symlinks out are refused).
"""

from __future__ import annotations

import mimetypes
import os
import secrets
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlsplit

from .paths import assets_dir

mimetypes.add_type("image/svg+xml", ".svg")
mimetypes.add_type("text/javascript", ".js")
mimetypes.add_type("text/javascript", ".mjs")
mimetypes.add_type("application/json", ".json")
mimetypes.add_type("font/woff2", ".woff2")
mimetypes.add_type("font/ttf", ".ttf")

CSP = ("default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; "
       "font-src 'self'; connect-src 'self'; media-src 'none'; object-src 'none'; "
       "frame-src 'none'; base-uri 'none'; form-action 'none'")

CONTENT_PREFIX = "content/"


class _HTTPServer(ThreadingHTTPServer):
    # The page asks for many modules at once; the default backlog of 5 can refuse some of them.
    request_queue_size = 128


class AppServer:
    def __init__(self, content_root: Path | str | None = None) -> None:
        self.token = secrets.token_urlsafe(16)
        self._content_root = Path(content_root) if content_root is not None else None
        handler = type("Handler", (_Handler,), {"app": self})
        self.httpd = _HTTPServer(("127.0.0.1", 0), handler)
        self.httpd.daemon_threads = True
        self.port = self.httpd.server_address[1]
        self.thread = threading.Thread(target=self.httpd.serve_forever, name="fountscreen-http", daemon=True)

    @property
    def content_root(self) -> Path:
        return self._content_root if self._content_root is not None else assets_dir() / "content"

    @property
    def origin(self) -> str:
        return f"http://127.0.0.1:{self.port}"

    @property
    def prefix(self) -> str:
        return f"/{self.token}"

    def page_url(self) -> str:
        return f"{self.origin}{self.prefix}/"

    def start(self) -> None:
        self.thread.start()

    def stop(self) -> None:
        """Stop serving and release the port. Safe before ``start()`` and when called twice."""
        if self.thread.is_alive():
            self.httpd.shutdown()  # would block forever if serve_forever never ran
            self.thread.join(timeout=5)
        self.httpd.server_close()


class _Handler(BaseHTTPRequestHandler):
    app: AppServer
    server_version = "FountScreen"
    protocol_version = "HTTP/1.1"

    def log_message(self, format, *args):  # silence console logging
        pass

    def handle(self) -> None:
        try:
            super().handle()
        except (ConnectionError, TimeoutError):  # client went away between requests
            pass

    def _common_headers(self) -> None:
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("Cross-Origin-Resource-Policy", "same-origin")
        self.send_header("Cache-Control", "no-store")

    def _send(self, status: int, body: bytes, ctype: str, *, csp: bool = False) -> None:
        self.send_response(status)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self._common_headers()
        if csp:
            self.send_header("Content-Security-Policy", CSP)
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def _not_found(self) -> None:
        self._send(404, b"not found", "text/plain; charset=utf-8")

    def _file(self, path: Path, *, csp: bool = False) -> None:
        try:
            data = path.read_bytes()
        except OSError:
            self._not_found()
            return
        ctype = mimetypes.guess_type(path.name)[0] or "application/octet-stream"
        if ctype.startswith("text/") or ctype in ("application/json", "image/svg+xml"):
            ctype += "; charset=utf-8"
        self._send(200, data, ctype, csp=csp)

    def _not_implemented(self) -> None:
        # Any request body is never read, so the connection must not be reused.
        body = b"not implemented"
        self.send_response(501)
        self.send_header("Content-Type", "text/plain; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Allow", "GET, HEAD")
        self._common_headers()
        self.send_header("Connection", "close")
        self.end_headers()
        self.wfile.write(body)
        self.close_connection = True

    do_POST = do_PUT = do_DELETE = do_PATCH = do_OPTIONS = _not_implemented

    def do_HEAD(self):
        self.do_GET()

    def do_GET(self):
        host = self.headers.get("Host", "")
        if host not in (f"127.0.0.1:{self.app.port}", f"localhost:{self.app.port}"):
            self._send(403, b"forbidden", "text/plain")
            return
        url = urlsplit(self.path)
        prefix = self.app.prefix + "/"
        if not url.path.startswith(prefix):
            self._not_found()
            return
        rel = unquote(url.path[len(prefix):])
        try:
            if rel in ("", "index.html"):
                # The page is re-read on every load so a dev reload (F5) picks up edits.
                self._file(assets_dir() / "index.html", csp=True)
            elif rel.startswith(CONTENT_PREFIX):
                self._guarded(self.app.content_root, rel[len(CONTENT_PREFIX):])
            else:
                self._guarded(assets_dir(), rel, index=True)
        except (ConnectionError, TimeoutError):
            pass

    def _guarded(self, root: Path, rel: str, *, index: bool = False) -> None:
        """Serve ``rel`` from ``root`` only if it resolves (symlinks followed) to a file inside it.

        With ``index`` (the asset root) the CSP is decided on the resolved target: any alias of
        ``index.html`` (case, ``./``, trailing dot, ``::$DATA``, 8.3 name) gets the CSP too."""
        csp = False
        try:
            base = root.resolve()
            target = (base / rel).resolve()
            ok = target.is_relative_to(base) and target.is_file()
            if ok and index:
                page = base / "index.html"
                csp = target == page.resolve() or (page.exists() and os.path.samefile(target, page))
        except (OSError, ValueError):  # NUL bytes, reserved names, unresolvable paths
            ok = False
        if not ok:
            self._not_found()
            return
        self._file(target, csp=csp)
