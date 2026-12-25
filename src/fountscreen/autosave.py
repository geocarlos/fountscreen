r"""Crash-recovery drafts: one file per editor slot in ``<local data>\autosave\``.

The file is one JSON header line (``{"for_id": ..., "workspace": ...}``) followed by the draft text in UTF-8, so listing
reads only the first line. A slot is never used as a path: it must match a strict pattern and is
prefixed, so that a slot called ``con`` or ``nul`` does not name a Windows device.

``for_id`` only means something inside the workspace it was written in, so a draft read under another one
(or one that does not say) reports ``for_id`` as ``None``; its text is always given.
"""

from __future__ import annotations

import json
import re
import threading
import time
from pathlib import Path

from .fileio import MAX_BYTES, make_temp_path, replace_with_retry
from .workspace import is_script_id

_SLOT = re.compile(r"[a-z0-9-]{1,40}")
_PREFIX = "slot-"
_SUFFIX = ".draft"
_HEADER_MAX = 4096


class AutosaveError(Exception):
    """A refused autosave operation; the message is safe to show to the learner."""


def _header_for_id(line: bytes, workspace: str) -> str | None:
    """``for_id`` from a header line, ``None`` when written under another workspace; raises ValueError
    when the line is not a valid header."""
    if not line.endswith(b"\n"):
        raise ValueError("no header")
    data = json.loads(line.decode("utf-8"))
    if not isinstance(data, dict) or "for_id" not in data:
        raise ValueError("bad header")
    for_id = data["for_id"]
    if for_id is not None and not is_script_id(for_id):
        raise ValueError("bad for_id")
    return for_id if data.get("workspace") == workspace else None


def _unlink(path: Path) -> None:
    """Remove a file, waiting out a brief lock (indexer, antivirus). Missing is not an error."""
    for i in range(5):
        try:
            path.unlink(missing_ok=True)
            return
        except PermissionError:
            if i == 4:
                raise
            time.sleep(0.02 * (2 ** i))


class AutosaveStore:
    def __init__(self, folder: str | Path) -> None:
        self._folder = Path(folder)
        self._lock = threading.Lock()

    def _path(self, slot: object) -> Path:
        if not isinstance(slot, str) or not _SLOT.fullmatch(slot):
            raise AutosaveError("That is not a valid draft slot.")
        return self._folder / f"{_PREFIX}{slot}{_SUFFIX}"

    def write(self, slot: str, text: str, for_id: str | None = None, *, workspace: str) -> None:
        """Replace the slot's draft atomically; a failure leaves the previous draft."""
        path = self._path(slot)
        if for_id is not None and not is_script_id(for_id):
            raise AutosaveError("That is not a script id.")
        if not isinstance(text, str) or len(text) > MAX_BYTES:
            raise AutosaveError("The draft is too large or is not text.")
        try:
            body = text.encode("utf-8")
        except UnicodeEncodeError:
            raise AutosaveError("The text contains a character that cannot be saved "
                                "(an unpaired surrogate).") from None
        if len(body) > MAX_BYTES:
            raise AutosaveError("The draft is too large.")
        data = json.dumps({"for_id": for_id, "workspace": workspace}).encode("utf-8") + b"\n" + body
        with self._lock:
            self._folder.mkdir(parents=True, exist_ok=True)
            tmp = make_temp_path(path)
            try:
                tmp.write_bytes(data)
                replace_with_retry(tmp, path)
            finally:
                _unlink(tmp)

    def list(self, *, workspace: str) -> list[dict]:
        """``{slot, for_id, mtime, size}`` per readable draft, newest first. Also removes temp files a
        crash left behind (they hold script text); unreadable drafts are skipped."""
        out: list[dict] = []
        with self._lock:
            if not self._folder.is_dir():
                return out
            for stray in self._folder.glob(f".{_PREFIX}*{_SUFFIX}.*.tmp"):
                try:
                    _unlink(stray)
                except OSError:
                    pass
            for p in self._folder.glob(f"{_PREFIX}*{_SUFFIX}"):
                slot = p.name[len(_PREFIX):-len(_SUFFIX)]
                if not _SLOT.fullmatch(slot):
                    continue
                try:
                    with open(p, "rb") as f:
                        line = f.readline(_HEADER_MAX)
                    for_id = _header_for_id(line, workspace)
                    st = p.stat()
                except (OSError, ValueError, RecursionError):
                    continue
                out.append({"slot": slot, "for_id": for_id, "mtime": st.st_mtime,
                            "size": st.st_size - len(line)})
        return sorted(out, key=lambda d: (-d["mtime"], d["slot"]))

    def read(self, slot: str, *, workspace: str) -> dict:
        path = self._path(slot)
        with self._lock:
            if not path.is_file():
                raise AutosaveError("There is no draft in that slot.")
            if path.stat().st_size > MAX_BYTES + _HEADER_MAX:
                raise AutosaveError("The draft is too large.")
            raw = path.read_bytes()
        head, sep, body = raw.partition(b"\n")
        try:
            for_id = _header_for_id(head + sep, workspace)
            text = body.decode("utf-8")
        except (ValueError, RecursionError):
            raise AutosaveError("The draft is damaged and cannot be read.") from None
        return {"slot": slot, "for_id": for_id, "text": text}

    def discard(self, slot: str) -> None:
        """Delete the slot's draft and any temp file of it. A missing draft is not an error."""
        path = self._path(slot)
        with self._lock:
            if not self._folder.is_dir():
                return
            _unlink(path)
            for stray in self._folder.glob(f".{path.name}.*.tmp"):
                _unlink(stray)
