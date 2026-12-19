"""Reading and writing Fountain files without changing what the user did not edit.

Fountain files in the wild are UTF-8 (sometimes with a BOM) or legacy Windows-1252, with either
line ending. Fountain depends on blank lines, so line endings matter: the editor works on text
with ``\\n`` line ends, and the file's encoding, BOM and newline style are remembered on read and
restored on write. New files are UTF-8, no BOM, LF.
"""

from __future__ import annotations

import codecs
import os
import re
import tempfile
import threading
import time
from dataclasses import asdict, dataclass
from pathlib import Path

MAX_BYTES = 20 * 1024 * 1024  # a Fountain file this large is almost certainly not a script


@dataclass
class ScriptDocument:
    path: str
    text: str           # always "\n" line ends
    newline: str        # "\r\n", "\n" or "\r": the dominant style of the file (ties: CRLF, then LF)
    encoding: str       # "utf-8" or "cp1252"
    bom: bool
    warning: str = ""
    mixed_newlines: bool = False  # the file mixed styles; saving normalises to ``newline``

    def to_json(self) -> dict:
        return asdict(self)


def replace_with_retry(src: str | Path, dst: str | Path, *, attempts: int = 5,
                       delay: float = 0.02) -> None:
    """``os.replace`` that retries on PermissionError (Windows indexers, antivirus and OneDrive can
    briefly lock a file). Backs off 20 ms, 40 ms, ... capped at 100 ms; re-raises after the last try."""
    for i in range(attempts):
        try:
            os.replace(src, dst)
            return
        except PermissionError:
            if i == attempts - 1:
                raise
            time.sleep(min(0.1, delay * (2 ** i)))


# Writers in this process take turns: Windows refuses a replace onto a file another thread is
# replacing at that moment, and retrying cannot be guaranteed to outlast a long queue.
_WRITE_LOCK = threading.Lock()

_BREAK = re.compile(r"\r\n|\r|\n")
_CP1252_UNDEFINED = {0x81, 0x8D, 0x8F, 0x90, 0x9D}


def _cp1252_decode_errors(exc):
    """Map the five bytes Windows-1252 leaves undefined to U+0081 etc., so nothing is lost."""
    if not isinstance(exc, UnicodeDecodeError):
        raise exc
    return "".join(chr(b) for b in exc.object[exc.start:exc.end]), exc.end


def _cp1252_encode_errors(exc):
    """Inverse of the decode handler; any other unencodable character still raises."""
    if not isinstance(exc, UnicodeEncodeError):
        raise exc
    chars = exc.object[exc.start:exc.end]
    if all(ord(c) in _CP1252_UNDEFINED for c in chars):
        return bytes(ord(c) for c in chars), exc.end
    raise exc


codecs.register_error("fountscreen-cp1252-in", _cp1252_decode_errors)
codecs.register_error("fountscreen-cp1252-out", _cp1252_encode_errors)


def make_temp_path(target: str | Path) -> Path:
    """A new, unique, empty temp file next to ``target`` (same directory so the replace is atomic).
    Unique per call, so concurrent writers never share a temp file. The caller removes it."""
    t = Path(target)
    fd, name = tempfile.mkstemp(dir=t.parent, prefix=f".{t.name}.", suffix=".tmp")
    os.close(fd)
    return Path(name)


def _dominant_newline(text: str) -> tuple[str, bool]:
    """Return (dominant style, mixed). CRLF, lone LF and lone CR are counted separately;
    ties go to CRLF, then LF."""
    counts = {"\r\n": 0, "\n": 0, "\r": 0}
    for m in _BREAK.finditer(text):
        counts[m.group()] += 1
    present = [k for k, v in counts.items() if v]
    if not present:
        return "\n", False
    top = max(counts.values())
    return next(k for k in ("\r\n", "\n", "\r") if counts[k] == top), len(present) > 1


def read_script(path: str | Path) -> ScriptDocument:
    p = Path(path)
    size = p.stat().st_size
    if size > MAX_BYTES:
        raise ValueError(f"File is too large to be a Fountain script ({size // 1_000_000} MB)")
    raw = p.read_bytes()
    if raw.startswith((b"\xff\xfe", b"\xfe\xff")):
        raise ValueError("Unsupported encoding (UTF-16): save the file as UTF-8 and open it again.")
    if b"\x00" in raw:
        raise ValueError("This file contains NUL bytes, so it is not a text Fountain script "
                         "(it may be UTF-16 or a binary file).")
    bom = raw.startswith(b"\xef\xbb\xbf")
    warning = ""
    try:
        text = raw.decode("utf-8-sig")
        encoding = "utf-8"
    except UnicodeDecodeError:
        text = raw.decode("cp1252", errors="fountscreen-cp1252-in")
        encoding = "cp1252"
        bom = False
        warning = "The file is not UTF-8; it was read as Windows-1252 and will be saved the same way."
    newline, mixed = _dominant_newline(text)
    text = _BREAK.sub("\n", text)
    return ScriptDocument(str(p.resolve()), text, newline, encoding, bom, warning, mixed)


def write_script(path: str | Path, text: str, *, newline: str = "\n", encoding: str = "utf-8",
                 bom: bool = False) -> Path:
    """Write atomically (temp file + replace) so a failed save never truncates the original."""
    p = Path(path)
    if newline not in ("\n", "\r\n", "\r"):
        newline = "\n"
    if encoding not in ("utf-8", "cp1252"):
        encoding = "utf-8"
    body = _BREAK.sub("\n", text)
    if newline != "\n":
        body = body.replace("\n", newline)
    try:
        data = body.encode(encoding, errors="fountscreen-cp1252-out" if encoding == "cp1252" else "strict")
    except UnicodeEncodeError:
        # Characters typed that Windows-1252 cannot hold: upgrade the file to UTF-8 rather than lose them.
        data = body.encode("utf-8")
        encoding = "utf-8"
    if encoding == "utf-8" and bom:
        data = b"\xef\xbb\xbf" + data
    with _WRITE_LOCK:
        tmp = make_temp_path(p)
        try:
            tmp.write_bytes(data)
            replace_with_retry(tmp, p)
        finally:
            tmp.unlink(missing_ok=True)
    return p.resolve()


NEW_SCRIPT = "Title: Untitled\nAuthor:\n\n\nINT. LOCATION - DAY\n\n"
