"""Persistent per-user settings stored as JSON in %APPDATA%."""

from __future__ import annotations

import copy
import json
import math
import re
import threading
from dataclasses import dataclass, field, fields
from pathlib import Path, PureWindowsPath

from .fileio import make_temp_path, replace_with_retry
from .paths import config_dir, is_local_path

SCHEMA_VERSION = 1
THEMES = ("auto", "light", "dark")
REDUCED_MOTION = ("auto", "on", "off")
SCENE_NUMBERS = ("auto", "on", "off")
PDF_PAPERS = ("letter", "a4")
ZOOM_RANGE = (0.8, 1.5)
EDITOR_WIDTH_RANGE = (200, 2000)
PAGE_ZOOM_RANGE = (0.6, 1.6)
TABLEREAD_RATE_RANGE = (0.5, 2.0)
FONT_SIZE_RANGE = (12, 20)
WINDOW_DEFAULT = {"width": 1280, "height": 860, "maximized": False}
WINDOW_SIZE_RANGE = (300, 10000)
MAX_PATH_CHARS = 1024
AI_MODEL = re.compile(r"[A-Za-z0-9._\-]{1,64}")


def _default_window() -> dict:
    return dict(WINDOW_DEFAULT)


def _default_page() -> dict:
    return {"zoom": 1.0, "show_notes": True, "show_scene_numbers": "auto", "contd_after_action": False}


def _default_tableread() -> dict:
    return {"enabled": True, "rate": 1.0, "narrator": False, "read_headings": False}


def _default_editor() -> dict:
    return {"font_size": 15, "show_whitespace": False, "wrap": True}


@dataclass
class Settings:
    schema_version: int = SCHEMA_VERSION
    theme: str = "auto"
    zoom: float = 1.0            # UI scale
    editor_width: int = 440
    workspace_dir: str = ""      # "" means the default (<Documents>\FountScreen, or FountScreen Preview)
    reduced_motion: str = "auto"
    ai_model: str = "claude-opus-5-5"
    pdf_paper: str = "letter"    # only the default of the export dialog
    page: dict = field(default_factory=_default_page)
    tableread: dict = field(default_factory=_default_tableread)
    editor: dict = field(default_factory=_default_editor)
    window: dict = field(default_factory=_default_window)
    # True when the file on disk was written by a newer app: never overwritten.
    read_only: bool = field(default=False, init=False, repr=False, compare=False)

    _lock = threading.Lock()

    @classmethod
    def file(cls) -> Path:
        return config_dir() / "settings.json"

    @classmethod
    def load(cls) -> "Settings":
        s = cls()
        try:
            data = json.loads(cls.file().read_text(encoding="utf-8"))
        except (OSError, ValueError):
            return s
        if not isinstance(data, dict):
            return s
        version = data.get("schema_version")
        if _is_int(version) and version > SCHEMA_VERSION:
            s.read_only = True  # use the fields we understand, but never write back
        try:
            s.apply(data)
            s.set_workspace_dir(data.get("workspace_dir"))
            s._apply_window(data.get("window"))
        except (ValueError, TypeError, OverflowError):
            return cls()  # never let hand-edited bad data crash startup
        return s

    def apply(self, data: dict) -> None:
        """Merge user-editable values from the UI, ignoring anything invalid or unknown.

        ``workspace_dir`` and ``window`` are not set here: see ``set_workspace_dir`` and ``set_window``."""
        if data.get("theme") in THEMES:
            self.theme = data["theme"]
        if data.get("reduced_motion") in REDUCED_MOTION:
            self.reduced_motion = data["reduced_motion"]
        if data.get("pdf_paper") in PDF_PAPERS:
            self.pdf_paper = data["pdf_paper"]
        if _is_num(data.get("editor_width")):
            self.editor_width = int(_clamp(data["editor_width"], EDITOR_WIDTH_RANGE))
        if _is_num(data.get("zoom")):
            self.zoom = round(float(_clamp(data["zoom"], ZOOM_RANGE)), 2)
        model = data.get("ai_model")
        if isinstance(model, str) and AI_MODEL.fullmatch(model):
            self.ai_model = model
        self._apply_page(data.get("page"))
        self._apply_tableread(data.get("tableread"))
        self._apply_editor(data.get("editor"))

    def _apply_page(self, v) -> None:
        if not isinstance(v, dict):
            return
        if _is_num(v.get("zoom")):
            self.page["zoom"] = round(float(_clamp(v["zoom"], PAGE_ZOOM_RANGE)), 2)
        for key in ("show_notes", "contd_after_action"):
            if isinstance(v.get(key), bool):
                self.page[key] = v[key]
        if v.get("show_scene_numbers") in SCENE_NUMBERS:
            self.page["show_scene_numbers"] = v["show_scene_numbers"]

    def _apply_tableread(self, v) -> None:
        if not isinstance(v, dict):
            return
        if _is_num(v.get("rate")):
            self.tableread["rate"] = round(float(_clamp(v["rate"], TABLEREAD_RATE_RANGE)), 2)
        for key in ("enabled", "narrator", "read_headings"):
            if isinstance(v.get(key), bool):
                self.tableread[key] = v[key]

    def _apply_editor(self, v) -> None:
        if not isinstance(v, dict):
            return
        if _is_num(v.get("font_size")):
            self.editor["font_size"] = int(round(_clamp(v["font_size"], FONT_SIZE_RANGE)))
        for key in ("show_whitespace", "wrap"):
            if isinstance(v.get(key), bool):
                self.editor[key] = v[key]

    def set_workspace_dir(self, value) -> bool:
        """The only way ``workspace_dir`` changes (``choose_workspace``, and loading the file).
        Accepts "" (the default) or an absolute local path; returns whether the value was accepted."""
        if not isinstance(value, str) or len(value) > MAX_PATH_CHARS or "\0" in value:
            return False
        value = value.strip()
        if value and not (is_local_path(value) and PureWindowsPath(value).is_absolute()):
            return False  # URLs, network shares, relative and drive-relative ("C:foo") paths
        self.workspace_dir = value
        return True

    def _apply_window(self, win) -> None:
        """Window geometry is app-owned (not set through ``apply``)."""
        if not isinstance(win, dict):
            return
        for key in ("width", "height"):
            v = win.get(key)
            if _is_int(v) and WINDOW_SIZE_RANGE[0] <= v <= WINDOW_SIZE_RANGE[1]:
                self.window[key] = v
        if isinstance(win.get("maximized"), bool):
            self.window["maximized"] = win["maximized"]

    def set_window(self, width: int, height: int, maximized: bool) -> None:
        self._apply_window({"width": width, "height": height, "maximized": maximized})

    def to_json(self) -> dict:
        return {f.name: getattr(self, f.name) for f in fields(self) if f.name != "read_only"}

    def ui_dict(self) -> dict:
        return copy.deepcopy({k: v for k, v in self.to_json().items() if k not in ("window", "schema_version")})

    def save(self) -> bool:
        """Write the settings file; returns False when the save was skipped (newer file) or failed."""
        if self.read_only:
            return False
        with self._lock:
            tmp = None
            try:
                target = self.file()
                tmp = make_temp_path(target)
                tmp.write_text(json.dumps(self.to_json(), indent=2), encoding="utf-8")
                replace_with_retry(tmp, target)
                return True
            except OSError:
                return False
            finally:
                if tmp is not None:
                    tmp.unlink(missing_ok=True)


def _clamp(v, bounds):
    lo, hi = bounds
    return min(hi, max(lo, v))


def _is_num(v) -> bool:
    if not isinstance(v, (int, float)) or isinstance(v, bool):
        return False
    try:
        return math.isfinite(v)
    except OverflowError:  # an int too large for a float is invalid, not fatal
        return False


def _is_int(v) -> bool:
    return isinstance(v, int) and not isinstance(v, bool)
