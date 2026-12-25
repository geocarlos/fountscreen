"""The bridge class exposed to JavaScript (``window.pywebview.api``).

No ``webview`` import: native dialogs, Explorer access and window operations are injected, so the whole
bridge is testable with fakes. Every public method returns a JSON-able dict, ``{"ok": True, ...}`` or
``{"ok": False, "error": "..."}``; nothing is ever raised to JavaScript and no error text contains an
absolute path. Private members are underscore-prefixed because pywebview exposes every public attribute.

No method accepts a filesystem path from JS: files are workspace ids (``scripts/x.fountain``,
``projects/P/P.fountain``), and native paths only ever come from the injected dialogs.

Saving over an existing file needs the ``version`` the editor read (``base``). pywebview turns a
JavaScript ``undefined`` into ``None``, so a ``None`` base alone never overwrites: the deliberate
overwrite offered after a conflict is ``script_save(id, text, name, null, true)`` or
``project_save(file_id, text, null, true)``.

pywebview calls these methods on separate threads; the stores lock their own files and ``_lock`` covers
the bridge's state (settings, workspace swap, unsaved flag).
"""

from __future__ import annotations

import collections
import functools
import hashlib
import logging
import logging.handlers
import tempfile
import threading
import unicodedata
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Callable

from . import __version__, paths
from .autosave import AutosaveError, AutosaveStore
from .fileio import MAX_BYTES, read_script, write_script
from .progress import ProgressError, ProgressStore
from .settings import Settings
from .workspace import PROJECTS_DIR, SCRIPTS_DIR, Workspace, WorkspaceError, sanitize_name

MAX_NAME_CHARS = 200
MAX_ID_CHARS = 300
MAX_PAYLOAD_KEYS = 200
MAX_ERROR_CHARS = 600
MAX_LOG_CHARS = 300
LOG_MAX_BYTES = 256 * 1024
LOG_BACKUPS = 2
LOG_FILE = "app.log"

_BAD_SURROGATE = "The text contains a character that cannot be saved (an unpaired surrogate)."


@dataclass
class Dialogs:
    """Native dialogs, injected by the app. Each returns a path string, or ``None`` when cancelled."""
    open_file: Callable[[], "str | None"]
    save_file: Callable[[str], "str | None"]   # argument: suggested file name
    choose_folder: Callable[[], "str | None"]


class _Refused(Exception):
    """An argument or request the bridge turns down; the message is written here, so it is safe."""


def _one_line(text: str, limit: int) -> str:
    """At most ``limit`` characters, with line breaks, controls, format characters and surrogates blanked."""
    return "".join(" " if unicodedata.category(c) in ("Cc", "Cf", "Cs", "Zl", "Zp") else c
                   for c in text[:limit])


def _fail(message: str, **extra: Any) -> dict:
    return {"ok": False, "error": _one_line(message, MAX_ERROR_CHARS), **extra}


def _safe(fn: Callable[..., dict]) -> Callable[..., dict]:
    """Turn every failure into ``{"ok": False, "error": ...}`` with a path-free, user-safe message.
    Only the app's own exception types keep their text; anything else may quote its input."""
    @functools.wraps(fn)
    def wrapper(self: "Api", *args: Any, **kwargs: Any) -> dict:
        try:
            return fn(self, *args, **kwargs)
        except (_Refused, WorkspaceError, ProgressError, AutosaveError) as e:
            return _fail(str(e) or "The request was not valid.")
        except UnicodeError:
            return _fail(_BAD_SURROGATE)
        except (ValueError, TypeError, OverflowError, RecursionError):
            return _fail("The request was not valid.")
        except OSError as e:
            return _fail(e.strerror or "A file operation failed.")
        except Exception:  # a bug must still not reach JS
            return _fail("Something went wrong.")
    return wrapper


def _str(value: Any, what: str, *, max_chars: int = MAX_NAME_CHARS, allow_empty: bool = True) -> str:
    if not isinstance(value, str):
        raise _Refused(f"{what} must be text.")
    if len(value) > max_chars:
        raise _Refused(f"{what} is too long.")
    if not allow_empty and not value:
        raise _Refused(f"{what} is required.")
    return value


def _text(value: Any) -> str:
    """Script text: a string that can be written as UTF-8 and is not over the file size cap."""
    _str(value, "The text", max_chars=MAX_BYTES)
    if len(value.encode("utf-8")) > MAX_BYTES:
        raise _Refused("The text is too long.")
    return value


def _id_in(value: Any, folder: str, what: str) -> str:
    """A string under ``folder/``. The workspace alone judges the rest: a stricter rule here would
    refuse files it lists."""
    if not isinstance(value, str) or len(value) > MAX_ID_CHARS or not value.startswith(folder + "/"):
        raise _Refused(f"That is not a {what} id.")
    return value


def _flag(overwrite: Any) -> bool:
    """The optional ``overwrite`` argument; null (or a JS ``undefined``) means false."""
    if overwrite is None:
        return False
    if not isinstance(overwrite, bool):
        raise _Refused("The overwrite flag must be true or false.")
    return overwrite


def _overwrite_base(base: Any, overwrite: Any) -> "str | None":
    """The ``base`` to hand to the workspace for a save over an existing file (``None`` = overwrite)."""
    overwrite = _flag(overwrite)
    if overwrite:
        if base is not None:
            raise _Refused("Send either a version or the overwrite flag, not both.")
        return None
    if not isinstance(base, str) or not base or len(base) > MAX_ID_CHARS:
        raise _Refused("The file version is missing; reload the file before saving.")
    return base


def _saved(result: dict) -> dict:
    if result.get("conflict"):
        return _fail("The file changed outside the app.", conflict=True)
    return {"ok": True, **result}


class Api:
    def __init__(self, settings: Settings, progress: ProgressStore, workspace: Workspace,
                 dialogs: Dialogs, window_ops: Any = None, *,
                 reveal: "Callable[[str], None] | None" = None,
                 on_unsaved: "Callable[[bool], None] | None" = None,
                 local_dir: "str | Path | None" = None,
                 content_root: "str | Path | None" = None,
                 workspace_factory: Callable[[Path], Workspace] = Workspace,
                 preview: bool = False) -> None:
        self._settings = settings
        self._progress = progress
        self._workspace = workspace
        self._dialogs = dialogs
        self._window_ops = window_ops
        self._reveal = reveal
        self._on_unsaved = on_unsaved
        local = Path(local_dir) if local_dir is not None else paths.local_dir()
        self._log_dir = local / "logs"
        self._autosave = AutosaveStore(local / "autosave")
        self._content_root = Path(content_root) if content_root is not None else None
        self._workspace_factory = workspace_factory
        self._preview = bool(preview)
        self._unsaved = False
        self._notices: "collections.deque[bool]" = collections.deque()  # for on_unsaved, oldest first
        self._notifying = False
        self._lock = threading.RLock()
        self._choosing = threading.Lock()
        self._logger: "logging.Logger | None" = None
        # Reads self._workspace at call time, so it follows choose_workspace.
        progress.set_project_exists(lambda pid: self._workspace.project_exists(pid))

    # ----- state ---------------------------------------------------------------------------------

    def _workspace_info(self) -> dict:
        workspace = self._workspace
        return {"scripts": workspace.list_scripts(), "projects": workspace.project_list()}

    def _content_hash(self) -> "str | None":
        root = self._content_root if self._content_root is not None else paths.assets_dir() / "content"
        try:
            return hashlib.sha256((root / "manifest.json").read_bytes()).hexdigest()
        except OSError:
            return None

    @_safe
    def get_state(self) -> dict:
        # The progress snapshot carries the recovery notice, which only memory holds: never reload here.
        with self._lock:
            settings = self._settings.ui_dict()
        return {"ok": True, "version": __version__, "settings": settings,
                "settings_read_only": bool(self._settings.read_only),
                "progress": self._progress.snapshot(), "workspace": self._workspace_info(),
                "content_hash": self._content_hash(), "preview": self._preview, "voices_hint": False}

    # ----- progress ------------------------------------------------------------------------------

    @_safe
    def progress_update(self, op: Any, payload: Any) -> dict:
        _str(op, "The operation", max_chars=40, allow_empty=False)
        if not isinstance(payload, dict) or len(payload) > MAX_PAYLOAD_KEYS:
            raise _Refused("The payload must be an object.")
        return {"ok": True, "progress": self._progress.update(op, payload)}

    @_safe
    def progress_reset(self, scope: Any) -> dict:
        _str(scope, "The scope", max_chars=20, allow_empty=False)
        return {"ok": True, "progress": self._progress.reset(scope)}

    @_safe
    def progress_dismiss_notice(self) -> dict:
        return {"ok": True, "progress": self._progress.dismiss_notice()}

    # ----- workspace: scripts --------------------------------------------------------------------

    @_safe
    def workspace_list(self) -> dict:
        return {"ok": True, **self._workspace_info()}

    @_safe
    def script_read(self, id: Any) -> dict:
        return {"ok": True, **self._workspace.read_script(_id_in(id, SCRIPTS_DIR, "script"))}

    @_safe
    def script_save(self, id: Any, text: Any, suggested_name: Any = "", base: Any = None,
                    overwrite: Any = False) -> dict:
        """``id`` null creates a new script; otherwise ``base`` is required (see the module docstring)."""
        _text(text)
        name = "" if suggested_name is None else _str(suggested_name, "The name")
        if id is None:
            if base is not None or _flag(overwrite):
                raise _Refused("A new script has no version to check.")
        else:
            _id_in(id, SCRIPTS_DIR, "script")
            base = _overwrite_base(base, overwrite)
        return _saved(self._workspace.save_script(id, text, name, base))

    @_safe
    def script_delete(self, id: Any) -> dict:
        return {"ok": True, "trash": self._workspace.delete(_id_in(id, SCRIPTS_DIR, "script"))}

    @_safe
    def script_rename(self, id: Any, name: Any) -> dict:
        _id_in(id, SCRIPTS_DIR, "script")
        _str(name, "The name", allow_empty=False)
        return {"ok": True, "id": self._workspace.rename(id, name)}

    @_safe
    def script_duplicate(self, id: Any) -> dict:
        return {"ok": True, **self._workspace.duplicate(_id_in(id, SCRIPTS_DIR, "script"))}

    @_safe
    def script_to_project(self, id: Any, name: Any) -> dict:
        _id_in(id, SCRIPTS_DIR, "script")
        _str(name, "The name")
        return {"ok": True, **self._workspace.script_to_project(id, name)}

    # ----- workspace: projects -------------------------------------------------------------------

    @_safe
    def project_list(self) -> dict:
        return {"ok": True, "projects": self._workspace.project_list()}

    @_safe
    def project_create(self, name: Any, text: Any = None) -> dict:
        _str(name, "The name", allow_empty=False)
        if text is not None:
            _text(text)
        return {"ok": True, **self._workspace.project_create(name, text)}

    @_safe
    def project_read(self, id: Any) -> dict:
        """A project id gives its listing; the id of a main, draft or part file gives that file's text
        and version, like ``script_read``."""
        _id_in(id, PROJECTS_DIR, "project")
        if id.count("/") > 1:
            return {"ok": True, **self._workspace.project_file_read(id)}
        return {"ok": True, **self._workspace.project_read(id)}

    @_safe
    def project_rename(self, id: Any, name: Any) -> dict:
        _id_in(id, PROJECTS_DIR, "project")
        _str(name, "The name", allow_empty=False)
        return {"ok": True, "id": self._workspace.project_rename(id, name)}

    @_safe
    def project_trash(self, id: Any) -> dict:
        return {"ok": True, "trash": self._workspace.project_trash(_id_in(id, PROJECTS_DIR, "project"))}

    @_safe
    def project_save(self, file_id: Any, text: Any, base: Any = None, overwrite: Any = False) -> dict:
        _id_in(file_id, PROJECTS_DIR, "project file")
        _text(text)
        return _saved(self._workspace.project_save(file_id, text, _overwrite_base(base, overwrite)))

    @_safe
    def project_delete(self, file_id: Any) -> dict:
        _id_in(file_id, PROJECTS_DIR, "project file")
        return {"ok": True, "trash": self._workspace.project_delete(file_id)}

    @_safe
    def project_draft(self, project_id: Any, label: Any = "", text: Any = None) -> dict:
        _id_in(project_id, PROJECTS_DIR, "project")
        label = "" if label is None else _str(label, "The label")
        if text is not None:
            _text(text)
        return {"ok": True, **self._workspace.project_draft(project_id, label, text)}

    @_safe
    def project_backup(self, project_id: Any) -> dict:
        _id_in(project_id, PROJECTS_DIR, "project")
        return {"ok": True, **self._workspace.project_backup(project_id)}

    # ----- native dialogs ------------------------------------------------------------------------

    @_safe
    def import_dialog(self) -> dict:
        chosen = self._dialogs.open_file()
        if not chosen:
            return _fail("Nothing was chosen.", cancelled=True)
        path = Path(chosen)
        if not paths.is_fountain(path):
            raise _Refused("Only .fountain and .txt files can be imported.")
        try:
            doc = read_script(path)
        except UnicodeError:
            raise _Refused("The file could not be decoded.") from None
        except ValueError as e:  # fileio's own messages: size, UTF-16, NUL bytes
            raise _Refused(str(e)) from None
        return {"ok": True, "name": path.stem, "text": doc.text, "warning": doc.warning}

    @_safe
    def export_dialog(self, text: Any, name: Any) -> dict:
        _text(text)
        _str(name, "The name")
        chosen = self._dialogs.save_file(sanitize_name(name) + ".fountain")
        if not chosen:
            return _fail("Nothing was saved.", cancelled=True)
        target = Path(chosen)
        if not paths.is_fountain(target):
            target = target.with_name(target.name + ".fountain")
            # The dialog asked about replacing the name it showed, not this one.
            if target.exists():
                raise _Refused("A file with that name already exists.")
        write_script(target, text)
        return {"ok": True, "name": target.name}

    # ----- settings and workspace folder ---------------------------------------------------------

    @_safe
    def settings_update(self, values: Any) -> dict:
        if not isinstance(values, dict) or len(values) > MAX_PAYLOAD_KEYS:
            raise _Refused("The settings must be an object.")
        if "workspace_dir" in values:
            raise _Refused("The workspace folder is changed with the folder dialog only.")
        with self._lock:
            self._settings.apply(values)
            saved = self._settings.save()
            return {"ok": True, "settings": self._settings.ui_dict(), "settings_saved": saved}

    def _has_unsaved(self) -> bool:
        """The flag as the bridge holds it now, for the close prompt. No lock: the caller is the GUI
        thread, which must not wait for a bridge thread."""
        return self._unsaved

    def _refuse_if_unsaved(self) -> None:
        if self._unsaved:
            raise _Refused("Save or discard your changes before changing the workspace folder.")

    @_safe
    def choose_workspace(self) -> dict:
        if not self._choosing.acquire(blocking=False):
            raise _Refused("The folder dialog is already open.")
        try:
            self._refuse_if_unsaved()
            chosen = self._dialogs.choose_folder()
            if not chosen:
                return _fail("No folder was chosen.", cancelled=True)
            folder = Path(chosen)
            # Settings' own rule, tried on a scratch object before anything is created in the folder.
            if not Settings().set_workspace_dir(str(folder)):
                raise _Refused("That folder cannot be used.")
            if not folder.is_dir():
                raise _Refused("That folder does not exist.")
            try:
                with tempfile.TemporaryFile(dir=folder):
                    pass
            except OSError:
                raise _Refused("That folder is not writable.") from None
            candidate = self._workspace_factory(folder)
            candidate.ensure()
            with self._lock:
                self._refuse_if_unsaved()  # something may have been typed while the dialog was open
                self._settings.set_workspace_dir(str(folder))
                self._workspace = candidate
                saved = self._settings.save()
                settings = self._settings.ui_dict()
            return {"ok": True, "settings": settings, "settings_saved": saved,
                    "workspace": self._workspace_info()}
        finally:
            self._choosing.release()

    @_safe
    def reveal(self, id: Any) -> dict:
        _str(id, "The file id", max_chars=MAX_ID_CHARS, allow_empty=False)
        if self._reveal is None:
            raise _Refused("Showing files is not available.")
        self._reveal(str(self._workspace.reveal_path(id)))
        return {"ok": True}

    @_safe
    def set_unsaved(self, dirty: Any) -> dict:
        """Tell the app whether any tool holds unsaved work (close prompt, workspace change).

        ``on_unsaved`` runs without ``_lock``, so it may wait for a thread that is calling the bridge.
        One thread at a time delivers, in order; a call arriving meanwhile queues its value and returns."""
        if not isinstance(dirty, bool):
            raise _Refused("The flag must be true or false.")
        with self._lock:
            self._unsaved = dirty
            if self._on_unsaved is None:
                return {"ok": True}
            self._notices.append(dirty)
            if self._notifying:
                return {"ok": True}
            self._notifying = True
        self._deliver_unsaved()
        return {"ok": True}

    def _deliver_unsaved(self) -> None:
        """Empty the queue; a callback that fails does not stop later values, and its error is raised last."""
        error: "Exception | None" = None
        while True:
            with self._lock:
                if not self._notices:
                    self._notifying = False
                    break
                value = self._notices.popleft()
            try:
                self._on_unsaved(value)
            except Exception as e:
                error = e
        if error is not None:
            raise error

    # ----- crash-recovery drafts -----------------------------------------------------------------

    @_safe
    def autosave_write(self, slot: Any, text: Any, for_id: Any = None) -> dict:
        self._autosave.write(slot, text, for_id, workspace=self._workspace.identity())
        return {"ok": True}

    @_safe
    def autosave_list(self) -> dict:
        return {"ok": True, "drafts": self._autosave.list(workspace=self._workspace.identity())}

    @_safe
    def autosave_read(self, slot: Any) -> dict:
        return {"ok": True, **self._autosave.read(slot, workspace=self._workspace.identity())}

    @_safe
    def autosave_discard(self, slot: Any) -> dict:
        self._autosave.discard(slot)
        return {"ok": True}

    # ----- diagnostics ---------------------------------------------------------------------------

    def _client_logger(self) -> logging.Logger:
        with self._lock:
            if self._logger is None:
                self._log_dir.mkdir(parents=True, exist_ok=True)
                handler = logging.handlers.RotatingFileHandler(
                    self._log_dir / LOG_FILE, maxBytes=LOG_MAX_BYTES, backupCount=LOG_BACKUPS,
                    encoding="utf-8", delay=True)
                handler.setFormatter(logging.Formatter("%(asctime)s %(message)s"))
                logger = logging.Logger(f"fountscreen.client.{id(self)}")
                logger.addHandler(handler)
                self._logger = logger
            return self._logger

    def _close(self) -> None:
        """Release the log file (tests and shutdown)."""
        with self._lock:
            if self._logger is not None:
                for handler in list(self._logger.handlers):
                    handler.close()
                    self._logger.removeHandler(handler)
                self._logger = None

    @_safe
    def log_client_error(self, msg: Any) -> dict:
        """One log line of at most 300 characters. JS sends error names, messages and stacks only."""
        if not isinstance(msg, str):
            raise _Refused("The message must be text.")
        self._client_logger().error(_one_line(msg, MAX_LOG_CHARS))
        return {"ok": True}
