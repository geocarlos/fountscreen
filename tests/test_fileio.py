import tempfile
import threading
import unittest
from pathlib import Path
from unittest import mock

from fountscreen import fileio
from fountscreen.fileio import MAX_BYTES, NEW_SCRIPT, read_script, replace_with_retry, write_script

SCENE = "INT. KITCHEN - DAY\n\nMaya pours coffee.\n\nMAYA\nMorning.\n"


class FileIoTests(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.dir = Path(self._tmp.name)
        self.addCleanup(self._tmp.cleanup)

    def write_raw(self, name: str, data: bytes) -> Path:
        p = self.dir / name
        p.write_bytes(data)
        return p

    def test_utf8_lf(self):
        p = self.write_raw("a.fountain", "Title: Caf\u00e9\n\nINT. BAR - DAY\n".encode("utf-8"))
        d = read_script(p)
        self.assertEqual((d.encoding, d.bom, d.newline, d.warning, d.mixed_newlines),
                         ("utf-8", False, "\n", "", False))
        self.assertIn("Caf\u00e9", d.text)

    def test_utf8_bom_is_stripped_and_remembered(self):
        d = read_script(self.write_raw("a.fountain", b"\xef\xbb\xbfTitle: X\n\nINT. A - DAY\n"))
        self.assertTrue(d.bom)
        self.assertTrue(d.text.startswith("Title:"))

    def test_cp1252_fallback(self):
        d = read_script(self.write_raw("a.fountain", "Caf\u00e9 \u201cx\u201d\n".encode("cp1252")))
        self.assertEqual(d.encoding, "cp1252")
        self.assertTrue(d.warning)
        self.assertEqual(d.text, "Caf\u00e9 \u201cx\u201d\n")

    def test_crlf_normalised_and_remembered(self):
        d = read_script(self.write_raw("a.fountain", b"INT. A - DAY\r\n\r\nText.\r\n"))
        self.assertEqual((d.newline, d.mixed_newlines), ("\r\n", False))
        self.assertEqual(d.text, "INT. A - DAY\n\nText.\n")

    def test_blank_lines_survive_crlf(self):
        # Fountain depends on blank lines: CRLF must not produce doubled or lost blank lines.
        d = read_script(self.write_raw("a.fountain", b"A\r\n\r\nB\r\n\r\n\r\nC\r\n"))
        self.assertEqual(d.text, "A\n\nB\n\n\nC\n")

    def test_cr_only_file_keeps_cr_style(self):
        raw = b"A\rB\rC\r"
        d = read_script(self.write_raw("cr.fountain", raw))
        self.assertEqual((d.text, d.newline, d.mixed_newlines), ("A\nB\nC\n", "\r", False))
        out = self.dir / "cr-out.fountain"
        write_script(out, d.text, newline=d.newline, encoding=d.encoding, bom=d.bom)
        self.assertEqual(out.read_bytes(), raw)

    def test_lf_then_cr_is_two_breaks_and_mixed(self):
        d = read_script(self.write_raw("lc.fountain", b"a\n\rb"))
        self.assertEqual((d.text, d.mixed_newlines, d.newline), ("a\n\nb", True, "\n"))

    def test_cr_in_a_mixed_file_is_normalised_to_the_dominant_style(self):
        d = read_script(self.write_raw("mx.fountain", b"A\r\nB\r\nC\rD\r\n"))
        self.assertEqual((d.newline, d.mixed_newlines, d.text), ("\r\n", True, "A\nB\nC\nD\n"))
        out = self.dir / "mx-out.fountain"
        write_script(out, d.text, newline=d.newline)
        self.assertEqual(out.read_bytes(), b"A\r\nB\r\nC\r\nD\r\n")
        d = read_script(self.write_raw("mx2.fountain", b"A\rB\rC\nD\r"))
        self.assertEqual((d.newline, d.mixed_newlines), ("\r", True))
        d = read_script(self.write_raw("mx3.fountain", b"A\nB\rC"))  # tie LF/CR: LF
        self.assertEqual((d.newline, d.mixed_newlines), ("\n", True))

    def test_mixed_newlines_dominant_style_wins(self):
        d = read_script(self.write_raw("m1.fountain", b"A\r\nB\r\nC\nD\r\n"))
        self.assertEqual((d.newline, d.mixed_newlines, d.text), ("\r\n", True, "A\nB\nC\nD\n"))
        d = read_script(self.write_raw("m2.fountain", b"A\nB\nC\r\nD\n"))
        self.assertEqual((d.newline, d.mixed_newlines, d.text), ("\n", True, "A\nB\nC\nD\n"))
        d = read_script(self.write_raw("m3.fountain", b"A\nB\r\nC\n"))  # 1 CRLF vs 2 LF
        self.assertEqual(d.newline, "\n")
        d = read_script(self.write_raw("m4.fountain", b"A\nB\r\n"))  # tie: CRLF
        self.assertEqual((d.newline, d.mixed_newlines), ("\r\n", True))

    def test_mixed_file_is_saved_in_one_style(self):
        d = read_script(self.write_raw("m.fountain", b"A\r\n\r\nB\nC\r\n"))
        out = self.dir / "m-out.fountain"
        write_script(out, d.text, newline=d.newline, encoding=d.encoding, bom=d.bom)
        self.assertEqual(out.read_bytes(), b"A\r\n\r\nB\r\nC\r\n")

    def test_empty_file(self):
        d = read_script(self.write_raw("e.fountain", b""))
        self.assertEqual((d.text, d.newline, d.encoding, d.bom, d.mixed_newlines), ("", "\n", "utf-8", False, False))

    def test_round_trips_are_byte_identical(self):
        cases = {
            "utf8": "Title: Caf\u00e9\n\nINT. A - DAY\n".encode("utf-8"),
            "bom": b"\xef\xbb\xbf" + "Title: \u00fc\n\nINT. A - DAY\n".encode("utf-8"),
            "bom-crlf": b"\xef\xbb\xbfTitle: X\r\n\r\nINT. A - DAY\r\n",
            "crlf": b"INT. A - DAY\r\n\r\nText.\r\n",
            "cp1252": "Title: Caf\u00e9\n\nINT. A - DAY\n".encode("cp1252"),
            "cp1252-crlf": "Title: Caf\u00e9\r\n\r\nINT. A - DAY\r\n".encode("cp1252"),
            "no-final-newline": b"INT. A - DAY",
            "two-space-line": "A\n\u0020\u0020\nB\n".encode("utf-8"),
        }
        for name, raw in cases.items():
            with self.subTest(name):
                d = read_script(self.write_raw(f"{name}.fountain", raw))
                out = self.dir / f"{name}-out.fountain"
                write_script(out, d.text, newline=d.newline, encoding=d.encoding, bom=d.bom)
                self.assertEqual(out.read_bytes(), raw)

    def test_new_files_default_to_utf8_no_bom_lf(self):
        out = self.dir / "n.fountain"
        write_script(out, "A\r\nB\n")
        self.assertEqual(out.read_bytes(), b"A\nB\n")

    def test_cp1252_upgrades_to_utf8_for_unencodable_text(self):
        out = self.dir / "u.fountain"
        write_script(out, "\u266a note\n", encoding="cp1252")  # U+266A is not in Windows-1252
        self.assertEqual(out.read_bytes(), "\u266a note\n".encode("utf-8"))
        self.assertEqual(read_script(out).encoding, "utf-8")

    def test_bom_only_applies_to_utf8(self):
        out = self.dir / "c.fountain"
        write_script(out, "x\n", encoding="cp1252", bom=True)
        self.assertEqual(out.read_bytes(), b"x\n")

    def test_invalid_options_fall_back_to_defaults(self):
        out = self.dir / "d.fountain"
        write_script(out, "a\r\nb\n", newline="weird", encoding="latin-9")
        self.assertEqual(out.read_bytes(), b"a\nb\n")

    def test_write_is_atomic_and_leaves_no_temp_files(self):
        out = self.dir / "w.fountain"
        out.write_text("old", encoding="utf-8")
        write_script(out, "new\n")
        self.assertEqual(out.read_bytes(), b"new\n")
        self.assertEqual([p.name for p in self.dir.iterdir()], ["w.fountain"])

    def test_failed_replace_keeps_old_file_and_leaves_no_temp(self):
        out = self.dir / "keep.fountain"
        out.write_bytes(b"old\r\n")
        with mock.patch.object(fileio.os, "replace", side_effect=PermissionError("locked")), \
                mock.patch.object(fileio.time, "sleep"):
            with self.assertRaises(PermissionError):
                write_script(out, "new\n")
        self.assertEqual(out.read_bytes(), b"old\r\n")
        self.assertEqual([p.name for p in self.dir.iterdir()], ["keep.fountain"])

    def test_failed_write_to_a_directory_cleans_up(self):
        # A non-empty directory at the destination makes the final replace() fail.
        target = self.dir / "sub"
        target.mkdir()
        (target / "x").write_text("x")
        with self.assertRaises(OSError):
            write_script(target, "data")
        self.assertEqual(sorted(p.name for p in self.dir.iterdir()), ["sub"])
        self.assertEqual((target / "x").read_text(), "x")

    def test_write_survives_replace_failing_twice(self):
        out = self.dir / "retry.fountain"
        real = fileio.os.replace
        calls = []

        def flaky(src, dst):
            calls.append(1)
            if len(calls) < 3:
                raise PermissionError("locked")
            real(src, dst)

        with mock.patch.object(fileio.os, "replace", flaky), mock.patch.object(fileio.time, "sleep"):
            write_script(out, "ok\n")
        self.assertEqual((len(calls), out.read_bytes()), (3, b"ok\n"))
        self.assertEqual([p.name for p in self.dir.iterdir()], ["retry.fountain"])

    def test_concurrent_writes_to_one_file_all_succeed(self):
        out = self.dir / "race.fountain"
        errors = []

        def work(n):
            try:
                for i in range(30):
                    write_script(out, f"thread {n} write {i}\n")
            except Exception as e:  # noqa: BLE001
                errors.append(repr(e))

        threads = [threading.Thread(target=work, args=(n,)) for n in range(6)]
        for t in threads:
            t.start()
        for t in threads:
            t.join()
        self.assertEqual(errors, [])
        self.assertEqual([p.name for p in self.dir.iterdir()], ["race.fountain"])
        self.assertTrue(out.read_text(encoding="utf-8").startswith("thread "))

    def test_temp_paths_are_unique_and_beside_the_target(self):
        target = self.dir / "t.fountain"
        a, b = fileio.make_temp_path(target), fileio.make_temp_path(target)
        self.addCleanup(a.unlink)
        self.addCleanup(b.unlink)
        self.assertNotEqual(a, b)
        self.assertEqual((a.parent, b.parent), (self.dir, self.dir))

    def test_utf16_files_are_refused(self):
        for name, raw in (("le", b"\xff\xfeA\x00\r\x00\n\x00"), ("be", b"\xfe\xff\x00A\x00\n")):
            with self.subTest(name):
                p = self.write_raw(f"{name}.fountain", raw)
                with self.assertRaisesRegex(ValueError, "UTF-16"):
                    read_script(p)
                self.assertEqual(p.read_bytes(), raw)

    def test_nul_bytes_are_refused(self):
        # UTF-16 without a BOM, and binary files, carry NUL bytes.
        for raw in (b"A\x00B\x00\n\x00", b"\xef\xbb\xbfTitle\x00: x\n", b"xyz\x00"):
            with self.subTest(raw=raw):
                with self.assertRaisesRegex(ValueError, "NUL"):
                    read_script(self.write_raw("nul.fountain", raw))

    def test_cp1252_undefined_bytes_round_trip_losslessly(self):
        raw = b"x \x81 \x8d \x8f\x90\x9d \x93\r\n"
        d = read_script(self.write_raw("u.fountain", raw))
        self.assertEqual(d.encoding, "cp1252")
        self.assertNotIn("\ufffd", d.text)
        self.assertEqual(d.text, "x \x81 \x8d \x8f\x90\x9d \u201c\n")
        out = self.dir / "u-out.fountain"
        write_script(out, d.text, newline=d.newline, encoding=d.encoding, bom=d.bom)
        self.assertEqual(out.read_bytes(), raw)

    def test_cp1252_still_upgrades_when_a_real_unencodable_char_is_mixed_in(self):
        out = self.dir / "mix.fountain"
        write_script(out, "\x81 \u266a\n", encoding="cp1252")
        self.assertEqual(out.read_bytes(), "\x81 \u266a\n".encode("utf-8"))

    def test_replace_retries_permission_errors(self):
        calls = []

        def flaky(src, dst):
            calls.append(1)
            if len(calls) < 3:
                raise PermissionError("locked")

        with mock.patch.object(fileio.os, "replace", flaky), mock.patch.object(fileio.time, "sleep") as sl:
            replace_with_retry("a", "b")
        self.assertEqual(len(calls), 3)
        self.assertEqual(sl.call_count, 2)

    def test_replace_gives_up_and_raises(self):
        with mock.patch.object(fileio.os, "replace", side_effect=PermissionError("locked")) as rp, \
                mock.patch.object(fileio.time, "sleep"):
            with self.assertRaises(PermissionError):
                replace_with_retry("a", "b")
        self.assertEqual(rp.call_count, 5)

    def test_replace_does_not_retry_other_errors(self):
        with mock.patch.object(fileio.os, "replace", side_effect=FileNotFoundError()) as rp:
            with self.assertRaises(FileNotFoundError):
                replace_with_retry("a", "b")
        self.assertEqual(rp.call_count, 1)

    def test_too_large_file_is_refused(self):
        p = self.dir / "big.fountain"
        with p.open("wb") as f:
            f.truncate(MAX_BYTES + 1)
        with self.assertRaises(ValueError):
            read_script(p)

    def test_file_at_the_cap_is_read(self):
        p = self.dir / "cap.fountain"
        p.write_bytes(b"a" * MAX_BYTES)
        self.assertEqual(len(read_script(p).text), MAX_BYTES)

    def test_to_json_has_all_fields(self):
        d = read_script(self.write_raw("j.fountain", b"A\n"))
        self.assertEqual(set(d.to_json()),
                         {"path", "text", "newline", "encoding", "bom", "warning", "mixed_newlines"})

    def test_new_script_template(self):
        self.assertEqual(NEW_SCRIPT, "Title: Untitled\nAuthor:\n\n\nINT. LOCATION - DAY\n\n")
        self.assertNotIn("\r", NEW_SCRIPT)
        self.assertFalse(NEW_SCRIPT.startswith("\ufeff"))


if __name__ == "__main__":
    unittest.main()
