r"""GUI-free helpers behind ``app.py``.

Everything here is testable without pywebview or a window: command-line parsing, a debounce helper, the
single-instance mutex wrapper (Win32 calls injected), the navigation-guard predicate, the close decision,
window geometry and the window background colour. ``app.py`` is the only module that imports ``webview``.
"""

from __future__ import annotations

import argparse
import sys
import threading
import time
import traceback
from pathlib import Path
from typing import Any, Callable
from urllib.parse import urlsplit

from . import __version__
from .paths import APP_NAME
from .settings import Settings

MUTEX_NAME = "Local\\FountScreen.SingleInstance"
PREVIEW_MUTEX_NAME = "Local\\FountScreen.Preview.SingleInstance"
ERROR_ALREADY_EXISTS = 183

DARK_BACKGROUND = "#1e1f24"
LIGHT_BACKGROUND = "#FFFFFF"

# System.Windows.Forms.FormWindowState
WINDOW_NORMAL, WINDOW_MINIMIZED, WINDOW_MAXIMIZED = 0, 1, 2


# ----- command line ---------------------------------------------------------------------------------

def parse_args(argv: "list[str] | None" = None) -> argparse.Namespace:
    """``content_dir`` of the result is an absolute ``Path`` or ``None``."""
    parser = argparse.ArgumentParser(prog="fountscreen", description=f"{APP_NAME} {__version__}",
                                     allow_abbrev=False)
    parser.add_argument("--debug", action="store_true", help="enable WebView developer tools")
    parser.add_argument("--reset-progress", action="store_true",
                        help="clear all learner progress (a safety copy is kept) before starting")
    parser.add_argument("--preview", action="store_true",
                        help="open with every module unlocked, using separate progress, settings and scripts")
    parser.add_argument("--content-dir", metavar="PATH",
                        help="with --preview only: load the course from this folder (holds manifest.json)")
    parser.add_argument("--version", action="version", version=__version__)
    args = parser.parse_args(argv)
    if args.content_dir is not None:
        if not args.preview:
            parser.error("--content-dir is only accepted together with --preview")
        try:
            folder = Path(args.content_dir).resolve()
            usable = bool(args.content_dir) and (folder / "manifest.json").is_file()
        except (OSError, ValueError):
            usable = False
        if not usable:
            parser.error("--content-dir must be a folder containing a compiled manifest.json")
        args.content_dir = folder
    return args


# ----- startup failures -------------------------------------------------------------------------------

def describe_error(error: BaseException) -> str:
    """Exception types and code locations, with the causes. Messages are left out (they may quote file
    content); of an ``OSError`` only the system's own numbers and text are kept."""
    lines: list[str] = []
    seen: set[int] = set()
    current: "BaseException | None" = error
    while current is not None and id(current) not in seen:
        seen.add(id(current))
        line = type(current).__name__
        if isinstance(current, OSError):
            line += f" (errno {current.errno}, winerror {getattr(current, 'winerror', None)}: {current.strerror})"
        lines.append(line)
        lines.extend(f"  {f.filename}:{f.lineno} in {f.name}"
                     for f in traceback.extract_tb(current.__traceback__))
        current = current.__cause__ or current.__context__
    return "\n".join(lines)


def append_log(folder: Path, text: str) -> "Path | None":
    """Append a dated entry to ``startup.log``; None when it could not be written."""
    try:
        folder.mkdir(parents=True, exist_ok=True)
        target = folder / "startup.log"
        with target.open("a", encoding="utf-8", errors="backslashreplace") as f:
            f.write(f"{time.strftime('%Y-%m-%d %H:%M:%S')} {text}\n")
        return target
    except OSError:
        return None


# ----- debounce -------------------------------------------------------------------------------------

class Debouncer:
    """Run ``fn`` once, ``delay`` seconds after the last ``call()``. ``timer_factory`` is injectable."""

    def __init__(self, delay: float, fn: Callable[[], Any],
                 timer_factory: Callable[..., Any] = threading.Timer) -> None:
        self._delay = delay
        self._fn = fn
        self._factory = timer_factory
        self._timer: Any = None
        self._lock = threading.Lock()

    def call(self) -> None:
        with self._lock:
            if self._timer is not None:
                self._timer.cancel()
            timer = self._factory(self._delay, self._fn)
            timer.daemon = True
            self._timer = timer
            timer.start()

    def cancel(self) -> None:
        with self._lock:
            if self._timer is not None:
                self._timer.cancel()
                self._timer = None


# ----- single instance ------------------------------------------------------------------------------

class SingleInstance:
    """Named-mutex guard. A crash releases the mutex with the process, so it can never go stale.

    The Win32 functions are injected: ``create_mutex(name) -> handle | None``, ``last_error() -> int``,
    ``close_handle(handle)``.
    """

    def __init__(self, name: str, create_mutex: Callable[[str], Any], last_error: Callable[[], int],
                 close_handle: Callable[[Any], Any]) -> None:
        self._name = name
        self._create = create_mutex
        self._last_error = last_error
        self._close = close_handle
        self._handle: Any = None

    def acquire(self) -> bool:
        """True when this process is the only instance. If the mutex cannot be created at all the app
        still starts (a broken guard must not lock the learner out)."""
        handle = self._create(self._name)
        if not handle:
            return True
        if self._last_error() == ERROR_ALREADY_EXISTS:
            self._close(handle)
            return False
        self._handle = handle
        return True

    def release(self) -> None:
        if self._handle is not None:
            self._close(self._handle)
            self._handle = None


def mutex_name(preview: bool = False) -> str:
    """The single-instance mutex: preview has its own, so it can run beside the normal app."""
    return PREVIEW_MUTEX_NAME if preview else MUTEX_NAME


def windows_single_instance(name: str = MUTEX_NAME) -> SingleInstance:
    """``SingleInstance`` wired to kernel32 through ctypes (Windows only)."""
    import ctypes
    from ctypes import wintypes

    kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
    kernel32.CreateMutexW.argtypes = [wintypes.LPVOID, wintypes.BOOL, wintypes.LPCWSTR]
    kernel32.CreateMutexW.restype = wintypes.HANDLE
    kernel32.CloseHandle.argtypes = [wintypes.HANDLE]
    kernel32.CloseHandle.restype = wintypes.BOOL

    def create(n: str) -> Any:
        ctypes.set_last_error(0)
        return kernel32.CreateMutexW(None, False, n)

    return SingleInstance(name, create, ctypes.get_last_error, kernel32.CloseHandle)


# ----- navigation guard -----------------------------------------------------------------------------

def is_app_url(url: Any, origin: str) -> bool:
    """True for ``about:blank`` and for a URL on the app origin (scheme, host and port all equal).
    Anything else, including ``file:``, ``data:``, userinfo tricks and unparsable input, is refused."""
    if not isinstance(url, str):
        return False
    if url == "about:blank":
        return True
    try:
        got, want = urlsplit(url), urlsplit(origin)
        if got.username is not None or got.password is not None:
            return False
        return (bool(want.scheme) and got.scheme == want.scheme and got.hostname == want.hostname
                and got.port is not None and got.port == want.port)
    except ValueError:
        return False


def make_navigation_guard(origin: str) -> Callable[[Any, Any], None]:
    """WebView2 ``NavigationStarting`` handler: sets ``args.Cancel`` for every URL outside ``origin``."""
    def guard(_sender: Any, args: Any) -> None:
        try:
            allowed = is_app_url(str(args.Uri), origin)
        except Exception:
            allowed = False
        if not allowed:
            args.Cancel = True
    return guard


def block_new_window(_sender: Any, args: Any) -> None:
    """WebView2 ``NewWindowRequested`` handler: ``window.open`` does nothing at all. The app has no use
    for a second window, and loading the target in the main one would discard the page."""
    args.set_Handled(True)


# ----- window ---------------------------------------------------------------------------------------

def record_resize(settings: Settings, state: int, width: int, height: int) -> bool:
    """Note a resize in ``settings.window``; True when there is something to save. The size is kept
    only for a normal window, so restoring a maximised or minimised one finds the last real size."""
    if state == WINDOW_MAXIMIZED:
        settings.window["maximized"] = True
        return True
    if state == WINDOW_NORMAL:
        settings.set_window(int(width), int(height), False)
        return True
    return False


def background_color(theme: str, system_dark: bool) -> str:
    dark = system_dark if theme == "auto" else theme == "dark"
    return DARK_BACKGROUND if dark else LIGHT_BACKGROUND


def system_prefers_dark() -> bool:
    """Windows 'apps' theme; False when it cannot be read."""
    if sys.platform != "win32":
        return False
    try:
        import winreg
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER,
                            r"Software\Microsoft\Windows\CurrentVersion\Themes\Personalize") as key:
            return winreg.QueryValueEx(key, "AppsUseLightTheme")[0] == 0
    except OSError:
        return False


def close_decision(is_unsaved: Callable[[], bool], confirm_discard: Callable[[], bool]) -> "bool | None":
    """pywebview ``closing`` result: ``None`` lets the window close, ``False`` cancels it. Only unsaved
    work asks. A failure keeps the window open: pywebview would close it if the handler raised."""
    try:
        if not is_unsaved():
            return None
        return None if confirm_discard() else False
    except Exception:
        return False
