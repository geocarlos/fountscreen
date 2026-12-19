"""Filesystem locations.

The app is installed read-only under Program Files, so anything writable goes to per-user
locations (%APPDATA% for settings and progress, %LOCALAPPDATA% for the WebView profile, the
Documents known folder for the learner's scripts). Everything is OS-neutral except the Windows
known-folder lookup, which falls back to ``~/Documents`` elsewhere or on failure.
"""

from __future__ import annotations

import os
import sys
from pathlib import Path
from typing import Callable

APP_NAME = "FountScreen"
APP_DIR_NAME = "FountScreen"
WORKSPACE_DIR_NAME = "FountScreen"

PREVIEW_SUFFIX = "-preview"
PREVIEW_WORKSPACE_DIR_NAME = "FountScreen Preview"

FOUNTAIN_EXTENSIONS = {".fountain", ".txt"}

_preview = False


def set_preview(on: bool) -> None:
    """Switch to the preview profile (``fountscreen --preview``). Called once at startup, before any path is
    resolved: config, local data and the default workspace then all live in separate ``preview`` folders."""
    global _preview
    _preview = bool(on)


def is_preview() -> bool:
    return _preview


def is_frozen() -> bool:
    return getattr(sys, "frozen", False)


def assets_dir() -> Path:
    if is_frozen():
        # PyInstaller one-folder: data lives under _internal (sys._MEIPASS).
        base = Path(getattr(sys, "_MEIPASS", Path(sys.executable).resolve().parent))
        return base / "fountscreen" / "assets"
    return Path(__file__).resolve().parent / "assets"


def is_local_path(value: str) -> bool:
    """True for a plain local filesystem path: no URL scheme, no UNC/network share."""
    return "://" not in value and not value.startswith(("\\\\", "//"))


def _env_dir(var: str, fallback: Path) -> Path:
    value = os.environ.get(var)
    return Path(value) if value else fallback


def _app_dir_name() -> str:
    return APP_DIR_NAME + PREVIEW_SUFFIX if _preview else APP_DIR_NAME


def config_dir() -> Path:
    d = _env_dir("APPDATA", Path.home() / "AppData" / "Roaming") / _app_dir_name()
    d.mkdir(parents=True, exist_ok=True)
    return d


def local_dir() -> Path:
    d = _env_dir("LOCALAPPDATA", Path.home() / "AppData" / "Local") / _app_dir_name()
    d.mkdir(parents=True, exist_ok=True)
    return d


def _windows_documents_folder() -> Path | None:
    """Documents known folder via SHGetKnownFolderPath (follows OneDrive redirection)."""
    if sys.platform != "win32":
        return None
    import ctypes
    from ctypes import wintypes

    class GUID(ctypes.Structure):
        _fields_ = [("Data1", wintypes.DWORD), ("Data2", wintypes.WORD),
                    ("Data3", wintypes.WORD), ("Data4", ctypes.c_ubyte * 8)]

    # FOLDERID_Documents {FDD39AD0-238F-46AF-ADB4-6C85480369C7}
    folder_id = GUID(0xFDD39AD0, 0x238F, 0x46AF,
                     (ctypes.c_ubyte * 8)(0xAD, 0xB4, 0x6C, 0x85, 0x48, 0x03, 0x69, 0xC7))
    path_ptr = ctypes.c_void_p()
    shell32, ole32 = ctypes.windll.shell32, ctypes.windll.ole32
    shell32.SHGetKnownFolderPath.argtypes = [ctypes.POINTER(GUID), wintypes.DWORD,
                                             wintypes.HANDLE, ctypes.POINTER(ctypes.c_void_p)]
    shell32.SHGetKnownFolderPath.restype = ctypes.c_long
    ole32.CoTaskMemFree.argtypes = [ctypes.c_void_p]
    hr = shell32.SHGetKnownFolderPath(ctypes.byref(folder_id), 0, None, ctypes.byref(path_ptr))
    try:
        if hr != 0 or not path_ptr.value:
            return None
        return Path(ctypes.wstring_at(path_ptr.value))
    finally:
        ole32.CoTaskMemFree(path_ptr)


def documents_dir(lookup: Callable[[], Path | None] = _windows_documents_folder) -> Path:
    """The user's Documents folder; ``lookup`` is injectable for tests."""
    try:
        found = lookup()
    except Exception:  # ctypes/OS failure: fall back rather than break startup
        found = None
    return found if found else Path.home() / "Documents"


def workspace_default(lookup: Callable[[], Path | None] = _windows_documents_folder) -> Path:
    """Default workspace: ``<Documents>\\FountScreen`` (``FountScreen Preview`` in preview). Not created here."""
    return documents_dir(lookup) / (PREVIEW_WORKSPACE_DIR_NAME if _preview else WORKSPACE_DIR_NAME)


def is_fountain(path: Path) -> bool:
    return path.suffix.lower() in FOUNTAIN_EXTENSIONS
