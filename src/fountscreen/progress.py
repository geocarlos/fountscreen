"""Learner progress stored as versioned JSON in %APPDATA%.

Only ids, scores, counts, timestamps and short codes are stored. Raw learner answers and screenplay
text never are (the learner's work lives in the ``.fountain`` files), which is enforced by strict per-operation payload
validation: unknown payload keys are rejected and every string is an id, an enum value or a short
bounded token.

Recovery (never silent): an unreadable file is renamed to ``progress.corrupt-<ts>.json``, then the
``.bak`` of the previous good save is tried, else the store starts fresh. In every case ``notice``
says what happened. A file written by a newer app is kept read-only: writes raise ``ReadOnlyError``.

Writers in this process take turns on one re-entrant lock; the in-memory document changes only after the
file is safely written, so a failed save loses nothing that was already on disk. Two *processes* are
kept apart by the app's single-instance mutex, not here.

The capstone points at a workspace project by id (``projects/<name>``). The shape is re-validated on load
and existence is asked of an injected ``project_exists`` callable; a missing project only changes the
non-persisted ``capstone.project_state`` of the snapshot, it never resets progress.
"""

from __future__ import annotations

import copy
import json
import math
import re
import shutil
import threading
import time
import unicodedata
from pathlib import Path
from typing import Any, Callable

from .fileio import make_temp_path, replace_with_retry
from .paths import config_dir
from .workspace import is_valid_name_stem

SCHEMA_VERSION = 1
MAX_ATTEMPTS = 10          # kept attempts per checkpoint
MAX_COUNT = 100_000        # sanity bound for counters
MAX_GENRE_CHARS = 40
MAX_HERO_CHARS = 40
PROJECTS_DIR = "projects"
MAX_CHECKS = 40

LESSON_STATUSES = ("not_started", "in_progress", "completed", "completed_with_help")
CAPSTONE_STATUSES = ("not_started", "in_progress", "completed")

# Ordered hook: MIGRATIONS[i] upgrades a dict from schema version i + 1 to i + 2. Empty in v1.
MIGRATIONS: list[Callable[[dict], dict]] = []

# ASCII digits only; numbers start at 1 (no m0, m00, l0).
_MOD = r"m[1-9][0-9]?"
_LESSON_ID = re.compile(_MOD + r"-l[1-9][0-9]?", re.ASCII)
_CHECKPOINT_ID = re.compile(_MOD + r"-cp", re.ASCII)
_MODULE_ID = re.compile(_MOD, re.ASCII)
_STEP_ID = re.compile(r"(" + _MOD + r"-(?:l[1-9][0-9]?|cp))-s[1-9][0-9]{0,2}", re.ASCII)
_CHECK_ID = re.compile(r"[A-Za-z0-9_.\-]{1,60}", re.ASCII)
_CONTENT_VERSION = re.compile(r"[A-Za-z0-9._-]{1,64}", re.ASCII)
READ_ATTEMPTS = 3


class ProgressError(ValueError):
    """A rejected operation (bad payload, unknown op, failed save). Bridges turn it into ``{ok: false}``."""


class ReadOnlyError(ProgressError):
    """The progress file comes from a newer app version; this app must not write to it."""


def _now() -> str:
    return time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())


def _empty() -> dict:
    now = _now()
    return {"schema_version": SCHEMA_VERSION, "created": now, "updated": now, "content_version": "",
            "personalization": {}, "lessons": {}, "checkpoints": {}, "capstone": {}}


def _is_int(v: Any) -> bool:
    return isinstance(v, int) and not isinstance(v, bool)


def _is_num(v: Any) -> bool:
    if not isinstance(v, (int, float)) or isinstance(v, bool):
        return False
    try:
        return math.isfinite(v)
    except OverflowError:  # an int too large for a float (10**400) is not a usable number here
        return False


# ---- payload validation --------------------------------------------------------------------------

def _payload(payload: Any, op: str, required: tuple[str, ...], optional: tuple[str, ...] = ()) -> dict:
    if not isinstance(payload, dict):
        raise ProgressError(f"{op}: payload must be an object")
    unknown = set(payload) - set(required) - set(optional)
    if unknown:
        # The names are not echoed: a caller's junk (perhaps script text) must not end up in an error.
        raise ProgressError(f"{op}: unexpected field(s)")
    missing = [k for k in required if k not in payload]
    if missing:
        raise ProgressError(f"{op}: missing field(s): {', '.join(missing)}")
    return payload


def _id(value: Any, pattern: re.Pattern, what: str) -> str:
    if not isinstance(value, str) or not pattern.fullmatch(value):
        raise ProgressError(f"invalid {what}")
    return value


def _bool(value: Any, what: str) -> bool:
    if not isinstance(value, bool):
        raise ProgressError(f"{what} must be true or false")
    return value


def _int_range(value: Any, lo: int, hi: int, what: str) -> int:
    if not _is_int(value) or not lo <= value <= hi:
        raise ProgressError(f"{what} must be an integer from {lo} to {hi}")
    return value


def _enum(value: Any, allowed: tuple[str, ...], what: str) -> str:
    if not isinstance(value, str) or value not in allowed:
        raise ProgressError(f"{what} must be one of: {', '.join(allowed)}")
    return value


def _check_project(value: Any) -> str:
    """A workspace-relative project id ``projects/<name>`` (one folder name; never absolute or climbing)."""
    if not isinstance(value, str) or not _project_id_ok(value):
        raise ProgressError("project must be a project id such as projects/My Film")
    return value


def _project_id_ok(value: str) -> bool:
    parts = value.split("/")
    if len(parts) != 2 or parts[0] != PROJECTS_DIR:
        return False
    name = parts[1]
    return is_valid_name_stem(name)


# ---- structure of a loaded file ---------------------------------------------------------------------

def _validate_document(data: Any) -> dict:
    """Return ``data`` when it has the v1 shape (unknown ids and keys are fine); else raise ValueError."""
    if not isinstance(data, dict):
        raise ValueError("not an object")
    if not _is_int(data.get("schema_version")) or data["schema_version"] < 1:
        raise ValueError("missing or bad schema_version")
    if data["schema_version"] > SCHEMA_VERSION:
        return data  # newer app: opaque to us, kept read-only and untouched
    for key in ("personalization", "lessons", "checkpoints", "capstone"):
        if not isinstance(data.setdefault(key, {}), dict):
            raise ValueError(f"{key} is not an object")
    for lesson in data["lessons"].values():
        if not isinstance(lesson, dict) or not isinstance(lesson.setdefault("steps", {}), dict):
            raise ValueError("bad lesson entry")
    for lesson in data["lessons"].values():
        # Status is derived: a stored value outside the enum is recomputed from the steps.
        if lesson.get("status") not in LESSON_STATUSES:
            lesson["status"] = "in_progress" if lesson["steps"] else "not_started"
    for cp in data["checkpoints"].values():
        if not isinstance(cp, dict) or not isinstance(cp.setdefault("attempts", []), list):
            raise ValueError("bad checkpoint entry")
        del cp["attempts"][:-MAX_ATTEMPTS]
    now = _now()
    for key in ("created", "updated"):
        if not isinstance(data.get(key), str):
            data[key] = now
    if not isinstance(data.get("content_version"), str):
        data["content_version"] = ""
    return data


class ProgressStore:
    """Thread-safe progress document with atomic, backed-up saves.

    ``project_exists`` is called while the store lock is held, so it must never call back into the store."""

    def __init__(self, path: str | Path | None = None,
                 project_exists: Callable[[str], bool] | None = None):
        self._project_exists = project_exists
        self._project_invalid = False  # a stored capstone project id had a bad shape and was dropped
        self.path = Path(path) if path is not None else config_dir() / "progress.json"
        self._lock = threading.RLock()
        self._data: dict = _empty()
        self.read_only = False
        self.unavailable = False   # main file exists but cannot be read: writes refused until load() works
        self.notice = ""
        self.reset_copy: Path | None = None  # safety copy made by the last reset("all"), if there was a file
        self.load()

    def set_project_exists(self, project_exists: Callable[[str], bool]) -> None:
        """Late binding for the bridge, which owns the workspace. Same contract as the constructor's."""
        with self._lock:
            self._project_exists = project_exists

    # ---- paths -----------------------------------------------------------------------------------
    @property
    def backup_path(self) -> Path:
        return self.path.with_name(self.path.name + ".bak")

    # ---- loading -----------------------------------------------------------------------------------
    def _read_file(self, path: Path) -> dict:
        """Parse and validate one file; raises OSError/ValueError when unusable."""
        try:
            # utf-8-sig: a file re-saved with a BOM (Notepad) is still valid.
            return _validate_document(json.loads(path.read_text(encoding="utf-8-sig")))
        except RecursionError as exc:  # absurdly nested JSON is a corrupt file, not a crash
            raise ValueError("JSON nested too deeply") from exc

    def _read_main(self) -> dict:
        """Read the main file, retrying transient OSErrors (antivirus, indexers, OneDrive locks)."""
        for i in range(READ_ATTEMPTS):
            try:
                return self._read_file(self.path)
            except OSError:
                if i == READ_ATTEMPTS - 1:
                    raise
                time.sleep(min(0.1, 0.02 * (2 ** i)))
        raise AssertionError("unreachable")

    def _quarantine(self) -> Path | None:
        """Rename the unreadable main file out of the way; returns the new path, or None if that failed."""
        stamp = time.strftime("%Y%m%dT%H%M%S", time.gmtime())
        for n in range(100):
            suffix = "" if n == 0 else f"-{n}"
            dst = self.path.with_name(f"progress.corrupt-{stamp}{suffix}.json")
            if dst.exists():
                continue
            try:
                self.path.rename(dst)
                return dst
            except OSError:
                return None
        return None

    def load(self) -> dict:
        """(Re)read the file from disk, recovering if needed. Returns the snapshot (with ``notice``)."""
        with self._lock:
            self.read_only = False
            self.unavailable = False
            self.notice = ""
            data: dict | None = None
            if self.path.exists():
                try:
                    data = self._read_main()
                except OSError:
                    # Not proof of corruption: never rename or overwrite. Show a fallback, refuse writes.
                    self.unavailable = True
                    data = self._from_backup() or _empty()
                    self.notice = ("Your progress file is temporarily unreadable (another program may "
                                   "have it locked). Showing the last backup; changes are not saved "
                                   "until the file can be read.")
                except ValueError:
                    moved = self._quarantine()
                    where = (f" (kept as {moved.name})" if moved
                             else " (it could not be renamed and was left in place)")
                    data = self._from_backup()
                    if data is not None:
                        self.notice = ("Your progress file could not be read" + where
                                       + "; the last backup was restored. Recent steps may need redoing.")
                    else:
                        self.notice = ("Your progress file could not be read" + where
                                       + " and no usable backup exists; progress was reset.")
            else:
                data = self._from_backup()
                if data is not None:
                    self.notice = "The progress file was missing; the last backup was restored."
            if data is None:
                data = _empty()
                if self._backup_is_newer():
                    self.notice = (self.notice + " " if self.notice else "") + (
                        "A backup saved by a newer version of the app exists and was left untouched; "
                        "it was not loaded.")
            elif self.unavailable:
                pass
            elif data["schema_version"] > SCHEMA_VERSION:
                self.read_only = True
                self.notice = ("This progress was saved by a newer version of the app. It is shown "
                               "read-only and will not be changed.")
            else:
                data = self._migrate(data)
            cap = data.get("capstone")
            if isinstance(cap, dict) and "project" in cap and (
                    not isinstance(cap["project"], str) or not _project_id_ok(cap["project"])):
                del cap["project"]       # in memory only; the file keeps it until the next save
                self._project_invalid = True
            else:
                self._project_invalid = False
            self._data = data
            return self.snapshot()

    def _backup_is_newer(self) -> bool:
        try:
            return self._read_file(self.backup_path)["schema_version"] > SCHEMA_VERSION
        except (OSError, ValueError):
            return False

    def _from_backup(self) -> dict | None:
        try:
            data = self._read_file(self.backup_path)
        except (OSError, ValueError):
            return None
        return None if data["schema_version"] > SCHEMA_VERSION else data

    def _migrate(self, data: dict) -> dict:
        version = data["schema_version"]
        if version >= SCHEMA_VERSION:
            return data
        try:  # one-time safety copy of the pre-migration file
            shutil.copy2(self.path, self.path.with_name(f"progress.v{version}.bak"))
        except OSError:
            pass
        while version < SCHEMA_VERSION:
            data = MIGRATIONS[version - 1](data)
            version += 1
            data["schema_version"] = version
        return data

    def snapshot(self) -> dict:
        with self._lock:
            out = copy.deepcopy(self._data)
            out["notice"] = self.notice
            out["read_only"] = self.read_only
            cap = out.get("capstone")
            if isinstance(cap, dict):
                cap["project_state"] = self._project_state(cap.get("project"))
            return out

    def _project_state(self, project: Any) -> str:
        """``none``, ``ok``, ``not_found``, ``invalid`` or ``unknown`` (the existence check failed)."""
        if project is None:
            return "invalid" if self._project_invalid else "none"
        if self._project_exists is None:
            return "unknown"
        try:
            return "ok" if self._project_exists(project) else "not_found"
        except Exception:
            return "unknown"

    # ---- saving ------------------------------------------------------------------------------------
    def _save(self, data: dict) -> None:
        data["updated"] = _now()
        text = json.dumps(data, indent=2, ensure_ascii=False)
        tmp = make_temp_path(self.path)
        bak_tmp = None
        try:
            # A project folder name may hold a lone surrogate (NTFS allows it): written as a JSON escape.
            tmp.write_text(text, encoding="utf-8", errors="backslashreplace")
            if self.path.exists():
                try:
                    on_disk = self._read_main()
                except OSError as exc:
                    raise ProgressError("Progress could not be saved: the existing file cannot be read "
                                        f"({exc.strerror or exc}).") from exc
                except ValueError:
                    # Never let an unreadable file become the .bak, and never overwrite the only copy.
                    if self._quarantine() is None:
                        raise ProgressError("Progress could not be saved: the existing file is damaged "
                                            "and could not be set aside.")
                else:
                    if on_disk["schema_version"] > SCHEMA_VERSION:
                        # A newer app wrote the file after we loaded it: never overwrite it with older data.
                        raise ReadOnlyError("Progress was saved by a newer version of the app and cannot be changed.")
                    if not self._backup_is_newer():  # a newer app's backup is left alone
                        bak_tmp = make_temp_path(self.backup_path)
                        shutil.copyfile(self.path, bak_tmp)
                        replace_with_retry(bak_tmp, self.backup_path)
                        bak_tmp = None
            replace_with_retry(tmp, self.path)
        except OSError as exc:
            raise ProgressError(f"Progress could not be saved: {exc.strerror or exc}") from exc
        finally:
            tmp.unlink(missing_ok=True)
            if bak_tmp is not None:
                bak_tmp.unlink(missing_ok=True)

    def _commit(self, mutate: Callable[[dict], None]) -> dict:
        with self._lock:
            if self.read_only:
                raise ReadOnlyError("Progress was saved by a newer version of the app and cannot be changed.")
            if self.unavailable:
                self.load()  # the lock may have cleared
                if self.read_only:
                    raise ReadOnlyError("Progress was saved by a newer version of the app and cannot be changed.")
                if self.unavailable:
                    raise ProgressError("Progress is temporarily unreadable, so changes are not saved. Try again.")
            work = copy.deepcopy(self._data)
            mutate(work)
            self._save(work)          # memory only changes once the file is safely written
            self._data = work
            return self.snapshot()

    def dismiss_notice(self) -> dict:
        """Clear the in-memory notice once the learner has seen it."""
        with self._lock:
            self.notice = ""
            return self.snapshot()

    # ---- operations --------------------------------------------------------------------------------
    def update(self, op: str, payload: Any) -> dict:
        """Apply one validated operation and save. Returns the new snapshot."""
        handler = _OPS.get(op) if isinstance(op, str) else None
        if handler is None:
            raise ProgressError("unknown progress operation")
        mutate = handler(payload)  # validates before anything is touched
        with self._lock:
            is_project_op = op == "set_capstone" and "project" in payload
            if is_project_op and self._project_exists is not None:
                try:
                    found = bool(self._project_exists(payload["project"]))
                except Exception:
                    found = False
                if not found:
                    raise ProgressError("project not found")
            self._commit(mutate)
            if is_project_op:
                self._project_invalid = False
            return self.snapshot()

    def _safety_copy_before_reset(self) -> "Path | None":
        """Copy what a reset would lose; returns the copy, or None when there is no file to copy."""
        with self._lock:
            if self.unavailable:
                self.load()  # the lock may have cleared; _commit would reload and reset without a copy
            if self.read_only or self.unavailable:
                return None  # _commit refuses
            # No main file (a damaged one was set aside): what was recovered is in the backup, which the
            # second save after the reset would overwrite.
            source = self.path if self.path.exists() else self.backup_path
            if not source.exists():
                return None
            stamp = time.strftime("%Y%m%dT%H%M%S", time.gmtime())
            for n in range(100):
                suffix = "" if n == 0 else f"-{n}"
                dst = self.path.with_name(f"progress.reset-{stamp}{suffix}.bak")
                if dst.exists():
                    continue
                try:
                    shutil.copyfile(source, dst)
                    return dst
                except OSError as exc:
                    raise ProgressError(
                        f"Progress was not reset: the safety copy failed ({exc.strerror or exc}).") from exc
            raise ProgressError("Progress was not reset: no free name for the safety copy.")

    def reset(self, scope: Any) -> dict:
        """``"all"``, a module (``m3``), a lesson (``m3-l2``) or a checkpoint (``m3-cp``)."""
        if not isinstance(scope, str):
            raise ProgressError("scope must be a string")
        if scope == "all":
            self.reset_copy = self._safety_copy_before_reset()

            def mutate(d: dict) -> None:
                fresh = _empty()
                for key in ("personalization", "lessons", "checkpoints", "capstone"):
                    d[key] = fresh[key]
        elif _MODULE_ID.fullmatch(scope):
            def mutate(d: dict) -> None:
                prefix = scope + "-"
                for key in ("lessons", "checkpoints"):
                    d[key] = {k: v for k, v in d[key].items() if not k.startswith(prefix)}
        elif _LESSON_ID.fullmatch(scope) or _CHECKPOINT_ID.fullmatch(scope):
            def mutate(d: dict) -> None:
                d["lessons"].pop(scope, None)
                d["checkpoints"].pop(scope, None)
        else:
            raise ProgressError("invalid reset scope")
        return self._commit(mutate)


# ---- operation handlers: validate eagerly, return a mutation applied to a working copy -------------

def _content_version(p: dict) -> str | None:
    if "content_version" not in p:
        return None
    return _id(p["content_version"], _CONTENT_VERSION, "content_version")


def _op_record_step(payload: Any) -> Callable[[dict], None]:
    p = _payload(payload, "record_step", ("step", "passed"), ("helped", "content_version"))
    cv = _content_version(p)
    step = p["step"]
    m = _STEP_ID.fullmatch(step) if isinstance(step, str) else None
    if m is None:
        raise ProgressError("invalid step id")
    lesson_id = m.group(1)
    passed = _bool(p["passed"], "passed")
    helped = _bool(p.get("helped", False), "helped")

    def mutate(d: dict) -> None:
        now = _now()
        if cv is not None:
            d["content_version"] = cv
        lesson = d["lessons"].setdefault(lesson_id, {"steps": {}})
        lesson.setdefault("steps", {})
        old = lesson["steps"].get(step) if isinstance(lesson["steps"].get(step), dict) else {}
        attempts = old.get("attempts") if _is_int(old.get("attempts")) else 0
        lesson["steps"][step] = {
            "passed": bool(old.get("passed")) or passed,
            "attempts": min(MAX_COUNT, attempts + 1),
            "helped": bool(old.get("helped")) or helped,
            "at": now,
        }
        lesson["updated"] = now
        if lesson.get("status") not in ("completed", "completed_with_help"):
            lesson["status"] = "in_progress"
    return mutate


def _op_record_checkpoint(payload: Any) -> Callable[[dict], None]:
    p = _payload(payload, "record_checkpoint", ("id", "score", "passed"), ("checks", "content_version"))
    cv = _content_version(p)
    cp_id = _id(p["id"], _CHECKPOINT_ID, "checkpoint id")
    score = p["score"]
    if not _is_num(score) or not 0 <= score <= 1:
        raise ProgressError("score must be a number from 0 to 1")
    score = round(float(score), 4)
    passed = _bool(p["passed"], "passed")
    checks = p.get("checks", {})
    if not isinstance(checks, dict) or len(checks) > MAX_CHECKS:
        raise ProgressError(f"checks must be an object with at most {MAX_CHECKS} entries")
    for k, v in checks.items():
        if not isinstance(k, str) or not _CHECK_ID.fullmatch(k) or not isinstance(v, bool):
            raise ProgressError("checks must map check ids to true or false")
    checks = dict(checks)

    def mutate(d: dict) -> None:
        if cv is not None:
            d["content_version"] = cv
        cp = d["checkpoints"].setdefault(cp_id, {"attempts": []})
        attempts = [a for a in cp.get("attempts", []) if isinstance(a, dict)]
        attempts.append({"at": _now(), "score": score, "checks": checks})
        cp["attempts"] = attempts[-MAX_ATTEMPTS:]
        best = cp.get("best") if _is_num(cp.get("best")) else 0.0
        cp["best"] = max(best, score)
        cp["passed"] = bool(cp.get("passed")) or passed
    return mutate


def _short_text(value: Any, limit: int, what: str) -> str:
    # Control (Cc), format (Cf, e.g. U+202E bidi, U+FEFF), line and paragraph separators (Zl, Zp). ZWNJ and
    # ZWJ (U+200C, U+200D) are allowed: real names in Persian, Hindi and others, and emoji sequences, use them.
    if (not isinstance(value, str) or not value.strip() or len(value.strip()) > limit
            or any(unicodedata.category(c) in ("Cc", "Cf", "Cs", "Zl", "Zp") and c not in "\u200c\u200d"
                   for c in value)):
        raise ProgressError(f"{what} must be a short single-line text (up to {limit} characters)")
    return value.strip()


def _op_set_personalization(payload: Any) -> Callable[[dict], None]:
    p = _payload(payload, "set_personalization", (), ("genre", "hero"))
    if not p:
        raise ProgressError("set_personalization: nothing to set")
    values: dict = {}
    if "genre" in p:
        values["genre"] = _short_text(p["genre"], MAX_GENRE_CHARS, "genre")
    if "hero" in p:
        values["hero"] = _short_text(p["hero"], MAX_HERO_CHARS, "hero")

    def mutate(d: dict) -> None:
        d["personalization"].update(values)
    return mutate


def _op_set_lesson_status(payload: Any) -> Callable[[dict], None]:
    p = _payload(payload, "set_lesson_status", ("lesson", "status"))
    lesson_id = p["lesson"]
    if not isinstance(lesson_id, str) or not (_LESSON_ID.fullmatch(lesson_id) or _CHECKPOINT_ID.fullmatch(lesson_id)):
        raise ProgressError("invalid lesson id")
    status = _enum(p["status"], LESSON_STATUSES, "status")
    # Intended (as in M): a checkpoint id (``m1-cp``) is accepted too and is stored under ``lessons``.

    def mutate(d: dict) -> None:
        lesson = d["lessons"].setdefault(lesson_id, {"steps": {}})
        lesson["status"] = status
        lesson["updated"] = _now()
    return mutate


def _op_set_capstone(payload: Any) -> Callable[[dict], None]:
    p = _payload(payload, "set_capstone", ("status",), ("project",))
    status = _enum(p["status"], CAPSTONE_STATUSES, "status")
    project = _check_project(p["project"]) if "project" in p else None

    def mutate(d: dict) -> None:
        d["capstone"]["status"] = status
        if project is not None:
            d["capstone"]["project"] = project
    return mutate


_OPS: dict[str, Callable[[Any], Callable[[dict], None]]] = {
    "record_step": _op_record_step,
    "record_checkpoint": _op_record_checkpoint,
    "set_personalization": _op_set_personalization,
    "set_lesson_status": _op_set_lesson_status,
    "set_capstone": _op_set_capstone,
}
