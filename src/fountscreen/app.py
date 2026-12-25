"""Desktop window (pywebview / Edge WebView2) and application lifecycle.

This is the only module that imports ``webview``; ``fountscreen.main`` imports it lazily so the unit tests
never load a GUI. The page talks to Python through ``window.pywebview.api`` (the ``Api`` class in
``api.py``); there is no Python-to-JS channel.

The window is created with ``text_select=True`` and ``load_css`` is never used: both of pywebview's
style injections are blocked by the strict CSP.
"""

from __future__ import annotations

import ctypes
import subprocess
import sys
import threading
from pathlib import Path

import webview

from .api import Api, Dialogs
from .appcore import (Debouncer, append_log, background_color, block_new_window, close_decision,
                      describe_error, make_navigation_guard, mutex_name, parse_args, record_resize,
                      system_prefers_dark, windows_single_instance)
from .paths import APP_NAME, assets_dir, local_dir, set_preview, workspace_default
from .progress import ProgressError, ProgressStore
from .server import AppServer
from .settings import Settings
from .workspace import Workspace, WorkspaceError

FOUNTAIN_FILTER = ("Fountain scripts (*.fountain;*.txt)",)
PDF_FILTER = ("PDF documents (*.pdf)",)

NOT_BUILT = "The course is not built, run `npm run content:build`."

NO_WEBVIEW2 = (f"{APP_NAME} cannot open: the Microsoft Edge WebView2 Runtime is missing or cannot be used."
               "\n\nInstall the Microsoft Edge WebView2 Runtime, then start the app again.")
WEBVIEW_FAILED = (f"{APP_NAME} could not open its window.\n\nThe likely cause is a damaged Microsoft Edge "
                  "WebView2 Runtime, or an app data folder that cannot be written. Repair the Runtime, "
                  "restart the computer, then try again.")
SERVER_FAILED = (f"{APP_NAME} could not start its local page server.\n\nSecurity software may be blocking "
                 "it. Restart the computer, then try again.")
CRASHED = f"{APP_NAME} has to close because of an unexpected error."

# MessageBoxW flags/results
_MB_OK, _MB_YESNO, _MB_ICONERROR, _MB_ICONWARNING, _MB_ICONINFO = 0x0, 0x4, 0x10, 0x30, 0x40
_MB_DEFBUTTON2, _MB_TASKMODAL = 0x100, 0x2000
_IDYES = 6


def _message_box(hwnd: int, text: str, title: str, flags: int) -> int:
    """The pressed button, or 0 when the box could not be shown."""
    try:
        return ctypes.windll.user32.MessageBoxW(hwnd, text, title, flags)
    except Exception:
        return 0


def _log(text: str) -> "Path | None":
    """Details of a failure, to stderr and (a windowed build has no console) to the log."""
    print(text, file=sys.stderr)
    try:
        folder = local_dir() / "logs"
    except OSError:
        return None
    return append_log(folder, text)


def _destroy_later(window) -> None:
    """``destroy`` waits for the window to be shown, so the GUI thread must not call it itself."""
    threading.Thread(target=window.destroy, daemon=True).start()


class ServerUnavailable(Exception):
    """The loopback server could not be bound."""


def _first(result) -> "str | None":
    """pywebview returns a path, a sequence of paths, or None; normalise to one path or None."""
    if not result:
        return None
    value = result if isinstance(result, str) else result[0]
    return str(value) if value else None


def _reveal(path: str) -> None:
    target = Path(path)
    if target.exists():
        subprocess.Popen(["explorer.exe", "/select,", str(target)])


class FountScreenApp:
    def __init__(self, settings: Settings, progress: ProgressStore, workspace: Workspace, *,
                 preview: bool = False, content_root: "Path | None" = None) -> None:
        self.settings = settings
        self.preview = preview
        self.window: "webview.Window | None" = None
        self._guarded = False
        self._closed = False
        self._prompting = False
        self._close_allowed = False
        self.failure: "str | None" = None  # why the window was closed without being usable
        self._save_settings = Debouncer(1.0, settings.save)
        # No `on_unsaved`: it may arrive after `set_unsaved` returned, so closing asks the bridge itself.
        self.api = Api(
            settings, progress, workspace,
            Dialogs(open_file=self._open_dialog, save_file=self._save_dialog,
                    choose_folder=self._folder_dialog),
            reveal=_reveal, content_root=content_root, preview=preview)
        try:
            self.server = AppServer(content_root)
        except OSError as e:
            raise ServerUnavailable from e

    # -- native dialogs (called from the bridge thread) ---------------------------------------------
    def _start_dir(self) -> str:
        folder = Path(self.settings.workspace_dir) if self.settings.workspace_dir else workspace_default()
        return str(folder) if folder.is_dir() else ""

    def _open_dialog(self) -> "str | None":
        return _first(self.window.create_file_dialog(
            webview.FileDialog.OPEN, directory=self._start_dir(), file_types=FOUNTAIN_FILTER))

    def _save_dialog(self, suggested_name: str) -> "str | None":
        # The path is returned as chosen: the bridge adds a missing extension and refuses to replace a
        # file the dialog did not ask about.
        pdf = suggested_name.lower().endswith(".pdf")
        return _first(self.window.create_file_dialog(
            webview.FileDialog.SAVE, directory=self._start_dir(), save_filename=suggested_name,
            file_types=PDF_FILTER if pdf else FOUNTAIN_FILTER))

    def _folder_dialog(self) -> "str | None":
        return _first(self.window.create_file_dialog(
            webview.FileDialog.FOLDER, directory=self._start_dir()))

    # -- events -------------------------------------------------------------------------------------
    def _on_before_show(self) -> None:
        """Runs on the GUI thread after the WebView2 control exists and before it loads anything."""
        try:
            native = self.window.native
            browser = native.browser
            # pywebview subscribes `browser.on_new_window_request` later; its own version loads the
            # target in this window.
            if not hasattr(browser, "on_new_window_request"):
                raise AttributeError("on_new_window_request")
            browser.on_new_window_request = block_new_window
            native.webview.NavigationStarting += make_navigation_guard(self.server.origin)
            native.webview.CoreWebView2InitializationCompleted += self._on_webview_ready
            self._guarded = True
        except Exception as e:
            print(f"The navigation guard could not be installed: {e}", file=sys.stderr)

    def _on_webview_ready(self, _sender, args) -> None:
        """Runs on the GUI thread. A failed initialisation would leave a blank window for good."""
        # Closing the window while it is still starting aborts the initialisation: not a failure.
        if args.IsSuccess or self._close_allowed:
            return
        self.failure = WEBVIEW_FAILED
        try:
            error = args.InitializationException
            _log(f"WebView2 initialisation failed: {error.GetType().Name} (HResult {error.HResult})")
        except Exception:
            _log("WebView2 initialisation failed.")
        _destroy_later(self.window)

    def _on_shown(self) -> None:
        if not self._guarded:
            # Without the guard the page could leave the app origin: refuse to keep running.
            self.failure = NO_WEBVIEW2
            self.window.destroy()

    def _on_closing(self) -> "bool | None":
        """Runs on the GUI thread; returning False cancels the close (and answers an OS shutdown query
        with "no")."""
        if self.failure:
            return None  # no usable page, so nothing to lose
        # The prompt pumps messages, so another close request can arrive inside it: it is refused, and
        # the open prompt alone decides.
        if self._prompting:
            return False
        self._prompting = True
        try:
            decision = close_decision(self.api._has_unsaved, self._confirm_discard)
            self._close_allowed = decision is None
            return decision
        finally:
            self._prompting = False

    def _confirm_discard(self) -> bool:
        answer = _message_box(self._hwnd(), "You have unsaved work. Close anyway?", APP_NAME,
                              _MB_YESNO | _MB_DEFBUTTON2 | _MB_ICONWARNING | _MB_TASKMODAL)
        return answer == _IDYES

    def _hwnd(self) -> int:
        try:
            return int(self.window.native.Handle.ToInt64())
        except Exception:
            return 0

    def _on_resized(self, width: int, height: int) -> None:
        # pywebview runs each event on its own thread, so the maximized/restored events can arrive in
        # any order; the window's current state is read here instead.
        if self._closed:
            return
        try:
            state = int(self.window.native.WindowState)
        except Exception:
            return
        if record_resize(self.settings, state, width, height):
            self._save_settings.call()

    def _initial_size(self) -> tuple[int, int]:
        w, h = self.settings.window["width"], self.settings.window["height"]
        try:
            screen = webview.screens[0]
            w = min(w, int(screen.width * 0.95))
            h = min(h, int(screen.height * 0.92))
        except Exception:
            pass
        return max(w, 640), max(h, 420)

    # -- lifecycle ----------------------------------------------------------------------------------
    def _shutdown(self) -> None:
        """Flush what is pending and release resources; safe to call twice. Progress is written
        synchronously on every update, so only settings can be pending."""
        if self._closed:
            return
        self._closed = True
        try:
            self._save_settings.cancel()
            self.settings.save()
            self.api._close()
        finally:
            self.server.stop()

    def run(self, debug: bool = False) -> "str | None":
        """Show the window until it closes. A message for the user when it could not be used."""
        try:
            self.server.start()
            width, height = self._initial_size()
            webview.settings["OPEN_EXTERNAL_LINKS_IN_BROWSER"] = False
            self.window = webview.create_window(
                f"{APP_NAME} (preview)" if self.preview else APP_NAME,
                url=self.server.page_url(),
                js_api=self.api,
                width=width,
                height=height,
                maximized=bool(self.settings.window["maximized"]),
                min_size=(640, 420),
                text_select=True,
                zoomable=False,
                background_color=background_color(self.settings.theme, system_prefers_dark()),
            )
            self.window.events.before_show += self._on_before_show
            self.window.events.shown += self._on_shown
            self.window.events.closing += self._on_closing
            self.window.events.resized += self._on_resized
            icon = assets_dir() / "icon.ico"
            webview.start(
                gui="edgechromium",
                debug=debug,
                private_mode=False,
                storage_path=str(local_dir() / "webview"),
                icon=str(icon) if icon.is_file() else None,
            )
            return self.failure
        finally:
            self._shutdown()


def _start(args) -> "str | None":
    """Load the data and run the window. A message for the user when the window could not be used."""
    content_root = args.content_dir
    if not ((content_root or assets_dir() / "content") / "manifest.json").is_file():
        print(NOT_BUILT, file=sys.stderr)  # the window still opens; the page shows the same notice
    settings = Settings.load()
    progress = ProgressStore()
    if args.reset_progress:
        _reset_progress(progress)
    workspace = Workspace(Path(settings.workspace_dir) if settings.workspace_dir else workspace_default())
    try:
        workspace.ensure()
    except WorkspaceError as e:
        print(f"Workspace not ready: {e}", file=sys.stderr)  # the bridge reports errors per call
    app = FountScreenApp(settings, progress, workspace, preview=args.preview, content_root=content_root)
    return app.run(debug=args.debug)


def _reset_progress(progress: ProgressStore) -> None:
    if progress.notice:
        print(progress.notice, file=sys.stderr)  # what loading found, before anything is cleared
    try:
        progress.reset("all")
    except ProgressError as e:
        print(f"Progress was not reset: {str(e).removeprefix('Progress was not reset: ')}", file=sys.stderr)
        return
    progress.dismiss_notice()  # it described the progress that is now gone
    copy = progress.reset_copy
    kept = (f"A safety copy of the saved file was kept as {copy.name}." if copy
            else "There was no saved progress file to copy.")
    print(f"Progress was reset. {kept}", file=sys.stderr)


def run_app(argv: "list[str] | None" = None) -> int:
    args = parse_args(argv)
    set_preview(args.preview)  # before anything resolves a path
    try:
        guard = windows_single_instance(mutex_name(args.preview))
        if not guard.acquire():
            print(f"{APP_NAME} is already running.", file=sys.stderr)
            _message_box(0, f"{APP_NAME} is already running.", APP_NAME,
                         _MB_OK | _MB_ICONINFO | _MB_TASKMODAL)
            return 0
        try:
            failure = _start(args)
        finally:
            guard.release()
    except ServerUnavailable as e:
        _log(describe_error(e))
        failure = SERVER_FAILED
    except Exception as e:
        log = _log(describe_error(e))
        failure = CRASHED + (f"\n\nDetails are in {log}" if log else "")
    if failure is None:
        return 0
    # Shown last: the window, the server and the mutex are already released.
    print(failure, file=sys.stderr)
    _message_box(0, failure, APP_NAME, _MB_OK | _MB_ICONERROR | _MB_TASKMODAL)
    return 1
