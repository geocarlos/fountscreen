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

import hashlib
import os
import re
import shutil
import stat as stat_mod
import threading
import time
import unicodedata
import uuid
from pathlib import Path

from .fileio import (MAX_BYTES, NEW_SCRIPT, make_temp_path, read_script, replace_with_retry,
                     write_script)

SCRIPTS_DIR = "scripts"
PROJECTS_DIR = "projects"
EXPORTS_DIR = "exports"
TRASH_DIR = ".trash"
EXT = ".fountain"
MAX_STEM = 80  # characters of file name without ".fountain"
_TITLE_PEEK = 8192  # bytes read from the top of a file to find its title page
BACKUPS_KEPT = 5  # newest ``.backup/<timestamp>/`` folders kept per project, the one just made included
MAX_LABEL = 60  # characters of a draft label or part name
MAX_PARTS = 999
BACKUP_DIR = ".backup"
DRAFTS_DIR = "drafts"
PARTS_DIR = "parts"
_DRAFT_STEM = re.compile(r"^D(\d{3,6}) (\S.*)$")
_PART_STEM = re.compile(r"^(\d{2,4}) (\S.*)$")
_BACKUP_NAME = re.compile(r"^(\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d)(?:-(\d+))?$")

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


def is_valid_name_stem(name: str) -> bool:
    """True when ``name`` is acceptable as one file or folder name as is (no extension is added)."""
    return (isinstance(name, str) and bool(name) and len(name) <= MAX_STEM and name == name.strip(" .")
            and not _BAD_CHARS.search(name) and not _is_reserved(name))


def sanitize_name(name: str, default: str = "Untitled") -> str:
    """Turn any suggested name into a safe file stem (no extension, no separators, no reserved name)."""
    s = str(name or "")
    s = re.split(r"[\\/]", s)[-1]                      # drop any directory part, drive and UNC prefixes
    # Cf: e.g. U+202E right-to-left override; Cs: a lone surrogate cannot be encoded in a file name;
    # U+007F-U+009F: the controls _BAD_CHARS does not cover
    s = "".join(c for c in s if unicodedata.category(c) not in ("Cf", "Cs") and not "\x7f" <= c <= "\x9f")
    s = _BAD_CHARS.sub("_", s)
    # Repeated until stable: truncating can expose a ".fountain" or a trailing dot, and breaking up a
    # device name can exceed the length, either of which would give a name the workspace then refuses.
    while True:
        before = s
        s = s.strip(" .")                              # Windows drops trailing dots and spaces
        while s.lower().endswith(EXT):                 # "a.fountain.fountain" -> "a"
            s = s[:-len(EXT)].strip(" .")
        s = s[:MAX_STEM]
        if _is_reserved(s):
            head, dot, tail = s.partition(".")  # "com1.txt" is the device too: break the part before the dot
            s = f"{head.rstrip(' ')}_{dot}{tail}"
        if s == before:
            return s or default


def is_script_id(id_: object) -> bool:
    """True for a well-formed ``scripts/`` id, whether or not the file exists."""
    if not isinstance(id_, str):
        return False
    folder, _, filename = id_.partition("/")
    return folder == SCRIPTS_DIR and _valid_filename(filename)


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

    def identity(self) -> str:
        """An opaque id of this workspace folder, for data kept outside it. Not reversible to a path by
        reading it, and the same for any spelling of the folder."""
        try:
            root = self._real_root()
        except OSError:
            root = self._root.absolute()
        return hashlib.sha256(os.path.normcase(str(root)).encode("utf-8", "surrogatepass")).hexdigest()[:16]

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

    def reveal_path(self, id_: str) -> Path:
        """Confined absolute path of an existing workspace file or folder: ``scripts``, ``projects``,
        ``exports``, a script, a project or one of its files, or an exported PDF."""
        if id_ in (SCRIPTS_DIR, PROJECTS_DIR, EXPORTS_DIR):
            path = self._confined(self._root / id_)
        elif isinstance(id_, str) and id_.startswith(PROJECTS_DIR + "/"):
            _, path = self._project_ref(id_, ("project", "main", "draft", "part"))
        elif isinstance(id_, str) and id_.startswith(EXPORTS_DIR + "/"):
            name = id_[len(EXPORTS_DIR) + 1:]
            if not name.lower().endswith(".pdf") or not is_valid_name_stem(name[:-4]):
                raise WorkspaceError("Invalid file id.")
            path = self._confined(self._root / EXPORTS_DIR / name)
        else:
            path = self._path_for(id_)
        if not path.exists():
            raise WorkspaceError("That file does not exist.")
        return path

    def project_exists(self, id_: str) -> bool:
        """True when ``id_`` names an existing project folder. Takes no lock: the progress store calls
        this while holding its own."""
        try:
            self._project_dir(id_)
        except WorkspaceError:
            return False
        return True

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

    # ===== projects (task 5) ================================================================
    #
    # projects/<Name>/<Name>.fountain          main file
    # projects/<Name>/drafts/D<NNN> <label>.fountain
    # projects/<Name>/parts/<NN> <name>.fountain
    # projects/<Name>/.backup/<timestamp>/...  copies taken before every bulk operation
    #
    # No project.json: the file names are the truth. Every multi-step operation below is ordered so a
    # crash at any point leaves every byte somewhere (original, copy, trash or backup), and when a step
    # fails after an earlier one succeeded the error says exactly what state was left behind.

    @staticmethod
    def _valid_project_name(name: str) -> bool:
        return _valid_filename(name + EXT) and not name.lower().endswith(EXT)

    @staticmethod
    def _move(src: Path, dst: Path) -> None:
        """Move a file or folder without ever replacing something else (a case-only rename of the same
        item is allowed). Every multi-step project operation moves through here."""
        if dst.exists() and not os.path.samefile(src, dst):
            raise FileExistsError("exists")
        replace_with_retry(src, dst)

    @staticmethod
    def _unique_dir(folder: Path, stem: str, ignore: str | None = None) -> str:
        taken = {p.name.lower() for p in folder.iterdir()} if folder.is_dir() else set()
        if ignore:
            taken.discard(ignore.lower())
        cand, n = stem, 1
        while cand.lower() in taken:
            n += 1
            suffix = f" ({n})"
            cand = f"{stem[:MAX_STEM - len(suffix)].rstrip(' .')}{suffix}"
        return cand

    @staticmethod
    def _trash_label(trash: Path, stem: str, ext: str) -> str:
        # NTFS names stop at 255 UTF-16 units; "<project> - <file>" can pass that with astral characters.
        # The 30 spare units are for the timestamp and counter below.
        while len(stem.encode("utf-16-le", "surrogatepass")) // 2 > 255 - 30 - len(ext):
            stem = stem[:-1]
        stem = stem.rstrip(" .")
        taken = {p.name.lower() for p in trash.iterdir()}
        if f"{stem}{ext}".lower() not in taken:
            return f"{stem}{ext}"
        stamp = time.strftime("%Y%m%d-%H%M%S")
        cand, n = f"{stem} {stamp}{ext}", 1
        while cand.lower() in taken:
            n += 1
            cand = f"{stem} {stamp}-{n}{ext}"
        return cand

    def _to_trash(self, path: Path, stem: str, ext: str) -> str:
        trash = self._folder(TRASH_DIR)
        target = self._confined(trash / self._trash_label(trash, stem, ext))
        try:
            self._move(path, target)
        except OSError as e:
            raise WorkspaceError(f"Could not move the file to the trash: {_why(e)}") from e
        return f"{TRASH_DIR}/{target.name}"

    def _project_ref(self, id_: object, kinds: tuple[str, ...]) -> tuple[str, Path]:
        """Validate a ``projects/`` id: ``(kind, confined path)``. ``kind`` is ``project``, ``main``,
        ``draft`` or ``part``; any other shape, or a kind not in ``kinds``, is refused."""
        if (not isinstance(id_, str) or not id_ or "\\" in id_ or "\x00" in id_ or ":" in id_
                or id_.startswith("/")):
            raise WorkspaceError("Invalid project id.")
        parts = id_.split("/")
        if len(parts) < 2 or parts[0] != PROJECTS_DIR or not self._valid_project_name(parts[1]):
            raise WorkspaceError("Invalid project id.")
        name = parts[1]
        kind = ""
        if len(parts) == 2:
            kind = "project"
        elif len(parts) == 3 and parts[2] == name + EXT:
            kind = "main"
        elif len(parts) == 4 and parts[2] in (DRAFTS_DIR, PARTS_DIR) and _valid_filename(parts[3]):
            rx = _DRAFT_STEM if parts[2] == DRAFTS_DIR else _PART_STEM
            if rx.match(parts[3][:-len(EXT)]):
                kind = "draft" if parts[2] == DRAFTS_DIR else "part"
        if not kind or kind not in kinds:
            raise WorkspaceError("Invalid project id.")
        return kind, self._confined(self._root.joinpath(*parts))

    def _project_dir(self, id_: object) -> Path:
        _, path = self._project_ref(id_, ("project",))
        if not path.is_dir():
            raise WorkspaceError("That project does not exist.")
        return path

    def _project_file(self, id_: object) -> tuple[str, Path]:
        """A main, draft or part path; the project folder must exist (the file itself need not)."""
        kind, path = self._project_ref(id_, ("main", "draft", "part"))
        pdir = path.parent if kind == "main" else path.parent.parent
        if not pdir.is_dir():
            raise WorkspaceError("That project does not exist.")
        return kind, path

    def _make_sub(self, pdir: Path, name: str) -> Path:
        d = pdir / name
        self._confined(d)
        try:
            d.mkdir(exist_ok=True)
        except OSError as e:
            raise WorkspaceError(f"Could not create the {name} folder: {_why(e)}") from e
        return self._confined(d)

    @staticmethod
    def _label(text: object, default: str) -> str:
        s = sanitize_name(text if isinstance(text, str) else "", default)[:MAX_LABEL]
        # A draft or part name must start with a non-space (any Unicode space), or it is never listed.
        while s != (t := s.strip().strip(".")):
            s = t
        return s or default

    def _summary(self, p: Path, pid: str, rx: re.Pattern | None = None) -> dict | None:
        if not _valid_filename(p.name):
            return None
        m = rx.match(p.name[:-len(EXT)]) if rx else None
        if rx and not m:
            return None
        try:
            real = self._confined(p)
            if not real.is_file():
                return None
            st = real.stat()
        except (WorkspaceError, OSError):
            return None
        out = {"id": f"{pid}/{p.name}", "name": p.name[:-len(EXT)], "size": st.st_size,
               "mtime": st.st_mtime, "version": version_of(st)}
        if m:
            out["number"], out["label"] = int(m.group(1)), m.group(2)
        return out

    def _files(self, folder: Path, pid: str, rx: re.Pattern) -> list[dict]:
        try:
            self._confined(folder)
            entries = list(folder.iterdir()) if folder.is_dir() else []
        except (WorkspaceError, OSError):
            return []
        found = [s for s in (self._summary(p, pid, rx) for p in entries) if s]
        return sorted(found, key=lambda s: (s["number"], s["name"].lower()))

    def _part_paths(self, pdir: Path) -> list[Path]:
        pid = f"{PROJECTS_DIR}/{pdir.name}/{PARTS_DIR}"
        return [pdir / PARTS_DIR / f["id"].rsplit("/", 1)[1]
                for f in self._files(pdir / PARTS_DIR, pid, _PART_STEM)]

    @staticmethod
    def _join_text(texts: list[str]) -> str:
        """Part texts one after the other with a blank line between parts."""
        out = []
        for i, t in enumerate(texts):
            if not t.endswith("\n"):
                t += "\n"
            if i < len(texts) - 1 and not t.endswith("\n\n"):
                t += "\n"
            out.append(t)
        return "".join(out)

    @staticmethod
    def _already_in_main(pdir: Path, parts: list[Path]) -> bool:
        """True when the main file ends with the joined text of the remaining parts (whitespace
        collapsed): the state a join leaves when it stopped after writing the main file and before
        trashing every part (parts are trashed in order, so the ones left are the last ones), and also
        the state right after a split, before any edit. A part that merely occurs somewhere in the main
        file (a short ``CUT TO:``) does not count."""
        main = pdir / f"{pdir.name}{EXT}"
        if not parts or not main.is_file():
            return False
        try:
            main_text = read_script(main).text
            texts = [read_script(p).text.strip() for p in parts]
        except (ValueError, OSError):
            return False
        tail = " ".join(" ".join(texts).split())
        return bool(tail) and " ".join(main_text.split()).endswith(tail)

    # ----- reading -----------------------------------------------------------------------

    def project_list(self) -> list[dict]:
        out: list[dict] = []
        d = self._root / PROJECTS_DIR
        try:
            self._confined(d)
            entries = sorted(d.iterdir(), key=lambda q: q.name.lower()) if d.is_dir() else []
        except (WorkspaceError, OSError):
            return out
        for p in entries:
            if not self._valid_project_name(p.name):
                continue  # also skips the ".new-*" staging folders of an interrupted create
            try:
                if not self._confined(p).is_dir():
                    continue
            except (WorkspaceError, OSError):
                continue
            pid = f"{PROJECTS_DIR}/{p.name}"
            main = self._summary(p / f"{p.name}{EXT}", pid)
            title = ""
            if main:
                try:
                    with open(p / f"{p.name}{EXT}", "rb") as f:
                        title = _title_from_head(f.read(_TITLE_PEEK))
                except OSError:
                    pass
            out.append({"id": pid, "name": p.name, "title": title, "kind": "project",
                        "main": main["id"] if main else None,
                        "size": main["size"] if main else 0, "mtime": main["mtime"] if main else 0,
                        "version": main["version"] if main else "",
                        "drafts": len(self._files(p / DRAFTS_DIR, f"{pid}/{DRAFTS_DIR}", _DRAFT_STEM)),
                        "parts": len(self._files(p / PARTS_DIR, f"{pid}/{PARTS_DIR}", _PART_STEM))})
        return out

    def project_read(self, id_: str) -> dict:
        """``{id, name, main, drafts, parts, notices}``. ``main`` is ``None`` when the main file is
        missing. ``notices`` lists states the learner should know about (``half_joined``,
        ``main_missing``); the app never repairs them silently."""
        with self._lock:
            pdir = self._project_dir(id_)
            pid = f"{PROJECTS_DIR}/{pdir.name}"
            main = self._summary(pdir / f"{pdir.name}{EXT}", pid)
            drafts = self._files(pdir / DRAFTS_DIR, f"{pid}/{DRAFTS_DIR}", _DRAFT_STEM)
            parts = self._files(pdir / PARTS_DIR, f"{pid}/{PARTS_DIR}", _PART_STEM)
            notices: list[dict] = []
            if main is None:
                try:
                    stray = sorted(q.name for q in pdir.iterdir()
                                   if q.is_file() and _valid_filename(q.name))
                except OSError:
                    stray = []
                notices.append({"code": "main_missing", "stray": stray,
                                "message": "The main script file is missing from this project."})
            elif parts and self._already_in_main(pdir, self._part_paths(pdir)):
                notices.append({"code": "half_joined",
                                "message": "The parts are already inside the main script. Join again "
                                           "to move them to the trash, or edit them first."})
            return {"id": pid, "name": pdir.name, "main": main, "drafts": drafts, "parts": parts,
                    "notices": notices}

    def project_file_read(self, file_id: str) -> dict:
        """Read the main, a draft or a part: ``read_script``'s result for a ``projects/`` id."""
        with self._lock:
            _, path = self._project_file(file_id)
            if not path.is_file():
                raise WorkspaceError("That file does not exist.")
            try:
                version = version_of(path.stat())
                doc = read_script(path)
            except ValueError as e:
                raise WorkspaceError(str(e)) from e
            except OSError as e:
                raise WorkspaceError(f"Could not read the file: {_why(e)}") from e
            return {"id": file_id, "text": doc.text, "version": version, "newline": doc.newline,
                    "encoding": doc.encoding, "bom": doc.bom, "warning": doc.warning,
                    "mixed_newlines": doc.mixed_newlines}

    # ----- create, save, delete ------------------------------------------------------------

    @classmethod
    def _text_bytes(cls, text: object) -> bytes:
        return re.sub(r"\r\n|\r", "\n", cls._check_text(text)).encode("utf-8")

    def project_create(self, name: str, text: str | None = None) -> dict:
        """New project folder with its main file. The folder is built under a ``.new-*`` name and moved
        into place in one step, so a crash leaves no half-made project; an existing name is never
        reused (a number is added)."""
        data = self._text_bytes(NEW_SCRIPT if text is None else text)
        with self._lock:
            projects = self._folder(PROJECTS_DIR)
            stem = sanitize_name(name)
            for _ in range(100):
                final = self._unique_dir(projects, stem)
                staging = self._confined(projects / f".new-{uuid.uuid4().hex[:8]}")
                try:
                    staging.mkdir()
                    (staging / f"{final}{EXT}").write_bytes(data)
                    self._move(staging, self._confined(projects / final))
                except FileExistsError:
                    shutil.rmtree(staging, ignore_errors=True)
                    continue
                except OSError as e:
                    shutil.rmtree(staging, ignore_errors=True)
                    raise WorkspaceError(f"Could not create the project: {_why(e)}") from e
                main = f"{PROJECTS_DIR}/{final}/{final}{EXT}"
                return {"id": f"{PROJECTS_DIR}/{final}", "main": main,
                        "version": self._version(self._root / main)}
            raise WorkspaceError("Could not find a free project name.")

    def project_save(self, file_id: str, text: str, base: str | None = None) -> dict:
        """Save a project's main, draft or part file; same contract as :meth:`save_script` (a stale
        ``base`` returns ``{"conflict": True}`` and writes nothing; ``base=None`` overwrites)."""
        text = self._check_text(text)
        if base is not None and not isinstance(base, str):
            raise WorkspaceError("Invalid version.")
        with self._lock:
            kind, path = self._project_file(file_id)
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
                if kind != "main":
                    self._make_sub(path.parent.parent, path.parent.name)
            self._write(path, text, **fmt)
            return {"id": file_id, "version": self._version(path)}

    def project_delete(self, file_id: str) -> str:
        """Move a draft or part to ``.trash``. The main file is refused: trash the whole project."""
        with self._lock:
            kind, path = self._project_file(file_id)
            if kind == "main":
                raise WorkspaceError("The main script cannot be deleted on its own; "
                                     "move the whole project to the trash instead.")
            if not path.is_file():
                raise WorkspaceError("That file does not exist.")
            return self._to_trash(path, f"{path.parent.parent.name} - {path.stem}", EXT)

    def project_trash(self, id_: str) -> str:
        """Move the whole project folder to ``.trash``; a name already there gets a timestamp suffix."""
        with self._lock:
            pdir = self._project_dir(id_)
            return self._to_trash(pdir, pdir.name, "")

    def project_rename(self, id_: str, new_name: str) -> str:
        """Rename the folder and its main file as one operation. The main file is renamed first; if the
        folder rename then fails the main file is renamed back. If even that fails the error says
        so, and ``project_read`` reports the main file as missing (with the stray name)."""
        with self._lock:
            pdir = self._project_dir(id_)
            projects = pdir.parent
            old = pdir.name
            new = self._unique_dir(projects, sanitize_name(new_name), ignore=old)
            if new == old:
                return f"{PROJECTS_DIR}/{old}"
            self._confined(projects / new)
            main_old, main_new = pdir / f"{old}{EXT}", pdir / f"{new}{EXT}"
            renamed_main = main_old.is_file()
            try:
                if renamed_main:
                    self._move(main_old, main_new)
            except OSError as e:
                raise WorkspaceError(f"Could not rename the project: {_why(e)}. "
                                     "Nothing was changed.") from e
            try:
                self._move(pdir, projects / new)
            except OSError as e:
                reason = _why(e)
                if renamed_main:
                    try:
                        self._move(main_new, main_old)
                    except OSError:
                        raise WorkspaceError(
                            f"Could not rename the project folder ({reason}) and could not restore the "
                            f"main file name either. The main script is now '{new}{EXT}' inside the "
                            f"folder '{old}'; rename it back to '{old}{EXT}' in Explorer.") from e
                raise WorkspaceError(f"Could not rename the project: {reason}. "
                                     "Nothing was changed.") from e
            return f"{PROJECTS_DIR}/{new}"

    def project_draft(self, project_id: str, label: str = "", text: str | None = None) -> dict:
        """Add the next free ``D<NNN> <label>.fountain`` (highest number plus one, so numbers are never
        reused). With ``text`` that text is written, else the main file's bytes as saved on disk."""
        with self._lock:
            pdir = self._project_dir(project_id)
            if text is None:
                main = pdir / f"{pdir.name}{EXT}"
                if not main.is_file():
                    raise WorkspaceError("The project has no main script to take a draft from.")
                try:
                    if main.stat().st_size > MAX_BYTES:
                        raise WorkspaceError("The text is too large to be a Fountain script.")
                    data = main.read_bytes()
                except OSError as e:
                    raise WorkspaceError(f"Could not read the main script: {_why(e)}") from e
            else:
                data = self._text_bytes(text)
            folder = self._make_sub(pdir, DRAFTS_DIR)
            lab = self._label(label, "draft")
            pid = f"{PROJECTS_DIR}/{pdir.name}/{DRAFTS_DIR}"
            for _ in range(100):
                existing = self._files(folder, pid, _DRAFT_STEM)
                n = max((d["number"] for d in existing), default=0) + 1
                path = self._confined(folder / f"D{n:03d} {lab}{EXT}")
                if self._copy_new(data, path):
                    return {"id": f"{pid}/{path.name}", "number": n, "label": lab,
                            "version": self._version(path)}
            raise WorkspaceError("Could not find a free draft number.")

    # ----- backups -----------------------------------------------------------------------

    def project_backup(self, project_id: str) -> dict:
        """Copy the project's current files (main, drafts, parts) to ``.backup/<timestamp>/``, then prune
        to the newest ``BACKUPS_KEPT``. The copy is built under a ``.partial-*`` name and renamed into
        place, so a backup either exists complete or not at all. Returns ``{backup, files, pruned}``
        (the backup's folder name, never a path)."""
        with self._lock:
            return self._backup(self._project_dir(project_id))

    def _backup(self, pdir: Path) -> dict:
        bdir = self._make_sub(pdir, BACKUP_DIR)
        sources: list[tuple[Path, str]] = []
        main = pdir / f"{pdir.name}{EXT}"
        if main.is_file():
            sources.append((main, main.name))
        for sub in (DRAFTS_DIR, PARTS_DIR):
            d = pdir / sub
            try:
                self._confined(d)
                if d.is_dir():
                    sources += [(q, f"{sub}/{q.name}") for q in sorted(d.iterdir())
                                if q.is_file() and _valid_filename(q.name)]
            except OSError as e:
                raise WorkspaceError(f"Could not make a backup: {_why(e)}") from e
        stamp = time.strftime("%Y-%m-%dT%H-%M-%S")
        staging = bdir / f".partial-{uuid.uuid4().hex[:8]}"
        final: Path | None = None
        try:
            staging.mkdir()
            for src, rel in sources:
                if _is_reparse(src):
                    raise WorkspaceError("Links inside the workspace are not supported.")
                dst = staging / rel
                dst.parent.mkdir(exist_ok=True)
                shutil.copy2(src, dst)
            for n in range(1, 1000):
                cand = bdir / (stamp if n == 1 else f"{stamp}-{n}")
                try:
                    self._move(staging, cand)
                    final = cand
                    break
                except FileExistsError:
                    continue
            if final is None:
                raise WorkspaceError("Could not make a backup: too many backups in one second.")
        except OSError as e:
            raise WorkspaceError(f"Could not make a backup: {_why(e)}") from e
        finally:
            shutil.rmtree(staging, ignore_errors=True)
        return {"backup": final.name, "files": len(sources), "pruned": self._prune_backups(bdir, final)}

    @staticmethod
    def _prune_backups(bdir: Path, just_made: Path) -> int:
        """Keep ``BACKUPS_KEPT`` backups counting the one just made, which is never removed whatever its
        age (M task 32: a prune once removed the backup it had just created). Only folders named like
        generated backups are touched; oldest go first. Backups are copies, so pruning them erases
        nothing the learner has not got elsewhere."""
        def key(p: Path) -> tuple[str, int]:
            m = _BACKUP_NAME.match(p.name)
            return (m.group(1), int(m.group(2) or 1)) if m else ("", 0)
        others = [p for p in bdir.iterdir()
                  if p.is_dir() and not _is_reparse(p) and _BACKUP_NAME.match(p.name)
                  and p.name != just_made.name]
        others.sort(key=key, reverse=True)
        pruned = 0
        for p in others[max(BACKUPS_KEPT - 1, 0):]:
            try:
                shutil.rmtree(p)
                pruned += 1
            except OSError:
                pass  # pruned next time
        return pruned

    # ----- script -> project ---------------------------------------------------------------

    def script_to_project(self, id_: str, name: str = "") -> dict:
        """Turn a script into a project whose main file has the script's exact bytes. Ordered so nothing
        is ever missing: (1) refuse if the project name is taken, (2) build the project from a copy,
        (3) only then move the original script to ``.trash`` (that is its backup copy). If step 3 fails,
        or the script changed meanwhile, the project exists, the script stays, and ``warning`` says so."""
        with self._lock:
            path = self._existing(id_)
            try:
                before = version_of(path.stat())
                if path.stat().st_size > MAX_BYTES:
                    raise WorkspaceError("The text is too large to be a Fountain script.")
                data = path.read_bytes()
            except OSError as e:
                raise WorkspaceError(f"Could not read the file: {_why(e)}") from e
            projects = self._folder(PROJECTS_DIR)
            stem = sanitize_name(name or path.stem)
            if any(p.name.lower() == stem.lower() for p in projects.iterdir()):
                raise WorkspaceError("A project with that name already exists.")
            staging = self._confined(projects / f".new-{uuid.uuid4().hex[:8]}")
            try:
                staging.mkdir()
                (staging / f"{stem}{EXT}").write_bytes(data)
                self._move(staging, self._confined(projects / stem))
            except FileExistsError:
                shutil.rmtree(staging, ignore_errors=True)
                raise WorkspaceError("A project with that name already exists.") from None
            except OSError as e:
                shutil.rmtree(staging, ignore_errors=True)
                raise WorkspaceError(f"Could not create the project: {_why(e)}") from e
            out = {"id": f"{PROJECTS_DIR}/{stem}", "main": f"{PROJECTS_DIR}/{stem}/{stem}{EXT}",
                   "trash": None, "warning": ""}
            try:
                if version_of(path.stat()) != before:
                    out["warning"] = ("The script changed while it was being moved. The project holds "
                                      "the earlier text; the script was left in My Scripts.")
                else:
                    out["trash"] = self._to_trash(path, path.stem, EXT)
            except (OSError, WorkspaceError) as e:
                out["warning"] = ("The project was created, but the original script could not be moved "
                                  f"to the trash and is still in My Scripts ({e}).")
            return out

    # ----- split and join ------------------------------------------------------------------

    def parts_write(self, project_id: str, parts: list, confirm: bool = False) -> dict:
        """Write a split result into ``parts/`` as ``NN <name>.fountain`` (``parts`` is a list of
        ``{"name", "text"}``). The main file is untouched. If ``parts/`` already holds parts it returns
        ``{"confirm_needed": True, "existing": n}`` and does nothing unless ``confirm`` is true. Order:
        validate, back up, stage every new part as a temp file, move the old parts to ``.trash``, place
        the new ones. A failure after the old parts were moved raises with the exact state."""
        if not isinstance(parts, list) or not parts or len(parts) > MAX_PARTS:
            raise WorkspaceError("There must be between 1 and 999 parts.")
        if not isinstance(confirm, bool):
            raise WorkspaceError("Invalid confirmation.")
        items: list[tuple[str, bytes]] = []
        for part in parts:
            if not isinstance(part, dict):
                raise WorkspaceError("Each part needs a name and a text.")
            items.append((self._label(part.get("name"), "part"), self._text_bytes(part.get("text"))))
        with self._lock:
            pdir = self._project_dir(project_id)
            old = self._part_paths(pdir)
            if old and not confirm:
                return {"confirm_needed": True, "existing": len(old)}
            backup = self._backup(pdir)
            folder = self._make_sub(pdir, PARTS_DIR)
            width = max(2, len(str(len(items))))
            targets = [self._confined(folder / f"{i:0{width}d} {lab}{EXT}")
                       for i, (lab, _) in enumerate(items, 1)]
            staged: list[Path] = []
            written: list[str] = []
            try:
                try:
                    for (_, data), target in zip(items, targets):
                        tmp = make_temp_path(target)
                        staged.append(tmp)
                        tmp.write_bytes(data)
                except OSError as e:
                    raise WorkspaceError(f"Could not write the parts: {_why(e)}. "
                                         "Nothing was changed.") from e
                trashed = 0
                try:
                    for p in old:
                        self._to_trash(p, f"{pdir.name} - {p.stem}", EXT)
                        trashed += 1
                except WorkspaceError as e:
                    raise WorkspaceError(f"Could not move the old parts to the trash ({e}). {trashed} of "
                                         f"{len(old)} were moved; the new parts were not written. "
                                         f"The old parts are also in the backup {backup['backup']}.") from e
                try:
                    for tmp, target in zip(staged, targets):
                        self._place(tmp, target)
                        written.append(target.name)
                except OSError as e:
                    why = "a name was taken" if isinstance(e, FileExistsError) else _why(e)
                    raise WorkspaceError(
                        f"Only {len(written)} of {len(targets)} new parts could be written ({why}). "
                        f"The old parts are in the trash and in the backup {backup['backup']}.") from e
            finally:
                for tmp in staged:
                    tmp.unlink(missing_ok=True)
            pid = f"{PROJECTS_DIR}/{pdir.name}/{PARTS_DIR}"
            return {"written": [f"{pid}/{n}" for n in written], "trashed": len(old),
                    "backup": backup["backup"]}

    def parts_join(self, project_id: str, finish: bool = False) -> dict:
        """Join ``parts/`` (in ``NN`` order) into the main file. Order: back up, read the parts, write the
        main file atomically, then move each part to ``.trash``. If the main file already holds every part
        (a previous join stopped before the trash moves) nothing is joined and ``{"joined": False,
        "notice": "half_joined", ...}`` is returned; with ``finish=True`` only the trash moves are done
        then. If a trash move fails after the main file was written the error says how many parts
        remain, and the next call reports the half-done state."""
        if not isinstance(finish, bool):
            raise WorkspaceError("Invalid argument.")
        with self._lock:
            pdir = self._project_dir(project_id)
            paths = self._part_paths(pdir)
            if not paths:
                raise WorkspaceError("There are no parts to join.")
            main = pdir / f"{pdir.name}{EXT}"
            if self._already_in_main(pdir, paths):
                if not finish:
                    return {"joined": False, "notice": "half_joined", "parts": len(paths),
                            "message": ("The main script already contains these parts, so nothing was "
                                        "joined. Join again with 'finish' to move the parts to the "
                                        "trash, or edit the parts first.")}
                backup = self._backup(pdir)
                return {"joined": False, "finished": True, "backup": backup["backup"],
                        "trashed": self._trash_parts(pdir, paths)}
            try:
                texts = [read_script(p).text for p in paths]
            except ValueError as e:
                raise WorkspaceError(f"Could not read a part: {e}") from e
            except OSError as e:
                raise WorkspaceError(f"Could not read a part: {_why(e)}") from e
            joined = self._check_text(self._join_text(texts))
            if not joined.strip() and main.is_file():
                try:
                    main_has_text = bool(read_script(main).text.strip())
                except (ValueError, OSError):
                    main_has_text = True  # cannot tell: do not risk replacing it with nothing
                if main_has_text:
                    raise WorkspaceError("Every part is empty, so joining would erase the main script. "
                                         "Nothing was changed.")
            backup = self._backup(pdir)
            fmt: dict = {}
            if main.is_file():
                try:
                    old = read_script(main)
                    fmt = {"newline": old.newline, "encoding": old.encoding, "bom": old.bom}
                except (ValueError, OSError):
                    fmt = {}
            self._write(main, joined, **fmt)
            version = self._version(main)
            trashed = self._trash_parts(pdir, paths)
            return {"joined": True, "id": f"{PROJECTS_DIR}/{pdir.name}/{main.name}", "version": version,
                    "parts": len(paths), "trashed": trashed, "backup": backup["backup"]}

    def _trash_parts(self, pdir: Path, paths: list[Path]) -> int:
        done = 0
        for p in paths:
            try:
                self._to_trash(p, f"{pdir.name} - {p.stem}", EXT)
            except WorkspaceError as e:
                raise WorkspaceError(
                    f"The main script is saved, but only {done} of {len(paths)} parts could be moved "
                    f"to the trash ({e}). The rest stay in parts/; Join again to finish.") from e
            done += 1
        return done


__all__ = ["Workspace", "WorkspaceError", "sanitize_name", "version_of"]
