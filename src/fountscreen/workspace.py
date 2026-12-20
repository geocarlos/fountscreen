"""The learner's workspace: scripts as confined, safely named ``.fountain`` files.

Layout under the workspace root::

    scripts/*.fountain   one script per file (the sandbox / "My Scripts")
    projects/            project folders (task 5)
    exports/             PDF exports (task 44)
    .trash/              deleted files are moved here, never erased

Files are addressed by *ids*: workspace-relative POSIX paths such as ``scripts/Bus Stop.fountain``.
No public method accepts a raw filesystem path. Every id is validated segment by segment, the resolved
path must stay inside the resolved root (``is_relative_to``, which also catches symlink and junction
escapes), and reparse points (symlinks, junctions) inside the workspace are refused outright.
All failures raise :class:`WorkspaceError`; the API bridge turns that into ``{ok: false, error}``.

Lost-update protection: ``read_script`` returns a ``version`` string (``<mtime_ns>:<size>`` of the file
as it is on disk). ``save_script(..., base=version)`` writes nothing and returns ``{"conflict": True}``
when the file no longer has that version. ``base=None`` is the explicit overwrite.
"""

from __future__ import annotations

import os
import re
import stat as stat_mod
import threading
import time
import unicodedata
from pathlib import Path

from .fileio import MAX_BYTES, make_temp_path, read_script, replace_with_retry, write_script

SCRIPTS_DIR = "scripts"
PROJECTS_DIR = "projects"
EXPORTS_DIR = "exports"
TRASH_DIR = ".trash"
EXT = ".fountain"
MAX_STEM = 80  # characters of file name without ".fountain"
_TITLE_PEEK = 8192  # bytes read from the top of a file to find its title page

_RESERVED = {"CON", "PRN", "AUX", "NUL", "CONIN$", "CONOUT$",
             *(f"COM{i}" for i in range(1, 10)), *(f"LPT{i}" for i in range(1, 10)),
             "COM\u00b9", "COM\u00b2", "COM\u00b3", "LPT\u00b9", "LPT\u00b2", "LPT\u00b3"}
_BAD_CHARS = re.compile(r'[<>:"/\\|?*\x00-\x1f]')
_FILE_ATTRIBUTE_REPARSE_POINT = 0x400
_TITLE_KEY = re.compile(r"^title[ \t]*:[ \t]*(.*)$", re.IGNORECASE)
_TITLE_MARKUP = re.compile(r"(<br\s*/?>|[*_])", re.IGNORECASE)


class WorkspaceError(Exception):
    """A workspace operation was refused or failed; the message is safe to show to the learner."""


def _why(e: OSError) -> str:
    """The OS reason without any path (``str(e)`` can contain one); a fixed fallback when there is none."""
    return e.strerror or "the file system refused"


def _is_reserved(stem: str) -> bool:
    # Windows treats "CON.txt" and "con . x" as the device too: only the part before the first dot counts.
    return stem.split(".", 1)[0].rstrip(" ").upper() in _RESERVED


def sanitize_name(name: str, default: str = "Untitled") -> str:
    """Turn any suggested name into a safe file stem (no extension, no separators, no reserved name)."""
    s = str(name or "")
    s = re.split(r"[\\/]", s)[-1]                      # drop any directory part, drive and UNC prefixes
    s = "".join(c for c in s if unicodedata.category(c) != "Cf")  # e.g. U+202E right-to-left override
    s = _BAD_CHARS.sub("_", s)
    s = s.strip(" .")                                  # Windows drops trailing dots and spaces
    if s.lower().endswith(EXT):
        s = s[:-len(EXT)]
    s = s.strip(" .")
    s = s[:MAX_STEM].rstrip(" .")
    if not s:
        s = default
    if _is_reserved(s):
        head, dot, tail = s.partition(".")  # "com1.txt" is the device too: break the part before the dot
        s = f"{head.rstrip(' ')}_{dot}{tail}"
    return s


def _valid_filename(filename: str) -> bool:
    if not filename.lower().endswith(EXT):
        return False
    stem = filename[:-len(EXT)]
    return (bool(stem) and len(stem) <= MAX_STEM and stem == stem.strip(" .")
            and not _BAD_CHARS.search(stem) and not _is_reserved(stem))


def _is_reparse(p: Path) -> bool:
    """True for a symlink, a junction or any other reparse point (never follows it)."""
    try:
        st = p.lstat()
    except OSError:
        return False
    return (stat_mod.S_ISLNK(st.st_mode)
            or bool(getattr(st, "st_file_attributes", 0) & _FILE_ATTRIBUTE_REPARSE_POINT))


def version_of(st: os.stat_result) -> str:
    """The version string of a file: nanosecond mtime and size. Both must match for "unchanged"."""
    return f"{st.st_mtime_ns}:{st.st_size}"


def _title_from_head(raw: bytes) -> str:
    """The ``Title:`` value of a title page found in the first bytes of a file, markup stripped, else ``""``."""
    text = raw.decode("utf-8-sig", errors="replace").replace("\r\n", "\n").replace("\r", "\n")
    lines = text.split("\n")
    i = 0
    while i < len(lines):
        line = lines[i]
        if not line.strip():
            break  # the title page ends at the first blank line
        m = _TITLE_KEY.match(line)
        if m:
            value = m.group(1).strip()
            if not value:  # the value may sit on the indented lines that follow
                for nxt in lines[i + 1:]:
                    if not nxt[:1].isspace() or not nxt.strip():
                        break
                    value = nxt.strip()
                    break
            return _TITLE_MARKUP.sub("", value).strip()[:200]
        i += 1
    return ""


class Workspace:
    def __init__(self, root: str | Path) -> None:
        self._root = Path(root)
        # Check-then-write sequences (conflict check, unique name) run under this lock so two bridge
        # threads cannot interleave; external programs cannot be locked out, only detected (``version``).
        self._lock = threading.RLock()

    # ----- setup -------------------------------------------------------------------------

    def ensure(self) -> None:
        """Create the folders; never overwrites anything."""
        try:
            self._root.mkdir(parents=True, exist_ok=True)
            for d in (SCRIPTS_DIR, PROJECTS_DIR, EXPORTS_DIR, TRASH_DIR):
                self._folder(d)
        except OSError as e:
            raise WorkspaceError(f"Could not prepare the workspace folder: {_why(e)}") from e

    # ----- confinement -------------------------------------------------------------------

    def _real_root(self) -> Path:
        return self._root.resolve()

    def _confined(self, path: Path) -> Path:
        resolved = path.resolve()
        if not resolved.is_relative_to(self._real_root()):
            raise WorkspaceError("That location is outside the workspace.")
        # Any link between the root and the target is refused, even one that stays inside.
        cur = path
        root = self._root
        while cur != root and cur.parent != cur:
            if _is_reparse(cur):
                raise WorkspaceError("Links inside the workspace are not supported.")
            cur = cur.parent
        return resolved

    def _path_for(self, id_: object) -> Path:
        """Validate a ``scripts/`` id and return its confined absolute path (the file need not exist)."""
        if not isinstance(id_, str) or not id_:
            raise WorkspaceError("Invalid file id.")
        if "\\" in id_ or "\x00" in id_ or ":" in id_ or id_.startswith("/"):
            raise WorkspaceError("Invalid file id.")
        parts = id_.split("/")
        if len(parts) != 2 or parts[0] != SCRIPTS_DIR or not _valid_filename(parts[1]):
            raise WorkspaceError("Invalid file id.")
        return self._confined(self._root / parts[0] / parts[1])

    def _folder(self, name: str) -> Path:
        folder = self._root / name
        self._confined(folder)
        try:
            folder.mkdir(parents=True, exist_ok=True)
        except OSError as e:
            raise WorkspaceError(f"Could not create {name}: {_why(e)}") from e
        return self._confined(folder)

    def _id_of(self, path: Path) -> str:
        return path.resolve().relative_to(self._real_root()).as_posix()

    @staticmethod
    def _unique_name(folder: Path, stem: str, ignore: str | None = None) -> str:
        """``stem.fountain`` or ``stem (2).fountain``...: unique ignoring case, because NTFS is case-insensitive."""
        taken = {p.name.lower() for p in folder.iterdir()} if folder.is_dir() else set()
        if ignore:
            taken.discard(ignore.lower())
        cand, n = f"{stem}{EXT}", 1
        while cand.lower() in taken:
            n += 1
            suffix = f" ({n})"
            cand = f"{stem[:MAX_STEM - len(suffix)].rstrip(' .')}{suffix}{EXT}"
        return cand

    @staticmethod
    def _place(tmp: Path, target: Path) -> None:
        """Move ``tmp`` to ``target`` without ever replacing an existing file (hard link, which fails if the
        name is taken; a plain existence check plus replace where hard links are unavailable)."""
        try:
            os.link(tmp, target)
        except FileExistsError:
            raise
        except OSError:
            if target.exists():
                raise FileExistsError("exists") from None
            replace_with_retry(tmp, target)
            return
        tmp.unlink(missing_ok=True)

    # ----- reading -----------------------------------------------------------------------

    def list_scripts(self) -> list[dict]:
        """Summaries of every script sorted by name: id, name, title (from the title page, else ``""``),
        size, mtime and version."""
        out: list[dict] = []
        d = self._root / SCRIPTS_DIR
        try:
            self._confined(d)
            entries = sorted(d.iterdir(), key=lambda q: q.name.lower()) if d.is_dir() else []
        except (WorkspaceError, OSError):
            return out
        for p in entries:
            if not _valid_filename(p.name):
                continue
            try:
                real = self._confined(p)
                if not real.is_file():
                    continue
                st = real.stat()
                title = ""
                try:
                    with open(real, "rb") as f:
                        title = _title_from_head(f.read(_TITLE_PEEK))
                except OSError:
                    pass
            except (WorkspaceError, OSError):
                continue
            out.append({"id": f"{SCRIPTS_DIR}/{p.name}", "name": p.name[:-len(EXT)], "title": title,
                        "kind": "script", "size": st.st_size, "mtime": st.st_mtime,
                        "version": version_of(st)})
        return out

    def path_of(self, id_: str) -> Path:
        """Confined absolute path of an existing file, for handing to a trusted native action (reveal)."""
        return self._existing(id_)

    def _existing(self, id_: object) -> Path:
        path = self._path_for(id_)
        if not path.is_file():
            raise WorkspaceError("That file does not exist.")
        return path

    def read_script(self, id_: str) -> dict:
        """``{id, text, version, newline, encoding, bom, warning, mixed_newlines}``. The version is taken
        before the bytes are read, so an edit that lands during the read makes the next save conflict
        instead of being hidden."""
        path = self._existing(id_)
        try:
            version = version_of(path.stat())
            doc = read_script(path)
        except ValueError as e:
            raise WorkspaceError(str(e)) from e
        except OSError as e:
            raise WorkspaceError(f"Could not read the file: {_why(e)}") from e
        return {"id": id_, "text": doc.text, "version": version, "newline": doc.newline,
                "encoding": doc.encoding, "bom": doc.bom, "warning": doc.warning,
                "mixed_newlines": doc.mixed_newlines}

    # ----- writing -----------------------------------------------------------------------

    @staticmethod
    def _check_text(text: object) -> str:
        if not isinstance(text, str):
            raise WorkspaceError("The text must be a string.")
        if len(text) > MAX_BYTES:
            raise WorkspaceError("The text is too large to be a Fountain script.")
        try:
            size = len(text.encode("utf-8"))
        except UnicodeEncodeError:
            raise WorkspaceError("The text contains a character that cannot be saved "
                                 "(an unpaired surrogate).") from None
        if size > MAX_BYTES:
            raise WorkspaceError("The text is too large to be a Fountain script.")
        return text

    @staticmethod
    def _write(path: Path, text: str, **fmt) -> None:
        try:
            write_script(path, text, **fmt)
        except OSError as e:
            raise WorkspaceError(f"Could not save the file: {_why(e)}") from e

    def save_script(self, id_: str | None, text: str, suggested_name: str = "",
                    base: str | None = None) -> dict:
        """Save over ``id_`` (keeping its encoding, BOM and newline style) or, with ``None``, create a
        new script in ``scripts/`` named after ``suggested_name`` (numbered if the name is taken).

        Returns ``{"id", "version"}``, or ``{"conflict": True}`` (nothing written) when ``base`` is given
        and the file on disk no longer has that version, or no longer exists. ``base=None`` overwrites."""
        text = self._check_text(text)
        if base is not None and not isinstance(base, str):
            raise WorkspaceError("Invalid version.")
        with self._lock:
            if id_ is None:
                folder = self._folder(SCRIPTS_DIR)
                stem = sanitize_name(suggested_name)
                # New files are UTF-8, no BOM, LF; placed without ever replacing an existing name.
                data = re.sub(r"\r\n|\r", "\n", text).encode("utf-8")
                for _ in range(100):
                    path = self._confined(folder / self._unique_name(folder, stem))
                    if self._copy_new(data, path):
                        return {"id": self._id_of(path), "version": self._version(path)}
                raise WorkspaceError("Could not find a free file name.")
            path = self._path_for(id_)
            fmt: dict = {}
            if path.is_file():
                if base is not None and base != self._version(path):
                    return {"conflict": True}
                try:
                    old = read_script(path)
                    fmt = {"newline": old.newline, "encoding": old.encoding, "bom": old.bom}
                except (ValueError, OSError):
                    fmt = {}
            else:
                if base is not None:
                    return {"conflict": True}  # deleted or renamed behind our back
                self._folder(SCRIPTS_DIR)
            self._write(path, text, **fmt)
            return {"id": self._id_of(path), "version": self._version(path)}

    def _version(self, path: Path) -> str:
        try:
            return version_of(path.stat())
        except OSError as e:
            raise WorkspaceError(f"Could not read the file: {_why(e)}") from e

    def import_text(self, name: str, text: str) -> dict:
        """Add ``text`` as a new script (from an Import dialog). Always creates; never overwrites."""
        return self.save_script(None, text, name)

    def rename(self, id_: str, new_name: str) -> str:
        """Rename within ``scripts/``; never overwrites (a name taken by another file, in any letter case,
        gets a number). A change of letter case only renames the file itself."""
        with self._lock:
            path = self._existing(id_)
            name = self._unique_name(path.parent, sanitize_name(new_name), ignore=path.name)
            self._confined(path.parent / name)
            # Move to the unresolved name: resolve() would report the on-disk letter case of a
            # case-only rename and turn it into a no-op.
            target = path.parent / name
            if name != path.name:
                try:
                    if name.lower() != path.name.lower() and target.exists():
                        raise WorkspaceError("A file with that name already exists.")
                    replace_with_retry(path, target)
                except OSError as e:
                    raise WorkspaceError(f"Could not rename the file: {_why(e)}") from e
            return f"{SCRIPTS_DIR}/{name}"

    def duplicate(self, id_: str) -> dict:
        """Copy a script byte for byte to ``<name> (copy).fountain`` (numbered if taken); returns
        ``{"id", "version"}``. The copy appears complete or not at all."""
        with self._lock:
            path = self._existing(id_)
            try:
                if path.stat().st_size > MAX_BYTES:
                    raise WorkspaceError("The text is too large to be a Fountain script.")
                data = path.read_bytes()
            except OSError as e:
                raise WorkspaceError(f"Could not read the file: {_why(e)}") from e
            stem = f"{path.stem[:MAX_STEM - 7].rstrip(' .')} (copy)"
            target = self._confined(path.parent / self._unique_name(path.parent, stem))
            for _ in range(100):
                if self._copy_new(data, target):
                    return {"id": self._id_of(target), "version": self._version(target)}
                target = self._confined(path.parent / self._unique_name(path.parent, stem))
            raise WorkspaceError("Could not find a free file name.")

    def _copy_new(self, data: bytes, target: Path) -> bool:
        """Write ``data`` to a new file at ``target`` (complete or not at all). Returns False, writing
        nothing, when the name is taken (another process may have created it a moment ago)."""
        tmp = make_temp_path(target)
        try:
            tmp.write_bytes(data)
            self._place(tmp, target)
            return True
        except FileExistsError:
            return False
        except OSError as e:
            raise WorkspaceError(f"Could not save the file: {_why(e)}") from e
        finally:
            tmp.unlink(missing_ok=True)

    def delete(self, id_: str) -> str:
        """Move the file into ``.trash/``; never erases. A name already in the trash gets a timestamp
        suffix (and a counter if that is taken too). Returns the trash id."""
        with self._lock:
            path = self._existing(id_)
            trash = self._folder(TRASH_DIR)
            target = self._confined(trash / self._trash_name(trash, path.name))
            try:
                if target.exists():
                    raise WorkspaceError("Could not delete the file: the trash name is taken.")
                replace_with_retry(path, target)
            except OSError as e:
                raise WorkspaceError(f"Could not delete the file: {_why(e)}") from e
            return f"{TRASH_DIR}/{target.name}"

    @staticmethod
    def _trash_name(trash: Path, filename: str) -> str:
        taken = {p.name.lower() for p in trash.iterdir()}
        if filename.lower() not in taken:
            return filename
        stem, ext = filename[:-len(EXT)], filename[-len(EXT):]
        stamp = time.strftime("%Y%m%d-%H%M%S")
        cand, n = f"{stem} {stamp}{ext}", 1
        while cand.lower() in taken:
            n += 1
            cand = f"{stem} {stamp}-{n}{ext}"
        return cand


__all__ = ["Workspace", "WorkspaceError", "sanitize_name", "version_of"]
