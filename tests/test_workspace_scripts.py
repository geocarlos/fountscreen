import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from fountscreen import fileio, workspace
from fountscreen.fileio import MAX_BYTES
from fountscreen.workspace import Workspace, WorkspaceError, sanitize_name

SCRIPT = "Title: Bus Stop\nAuthor: Maya\n\nINT. BUS STOP - DAY\n\nMaya waits.\n"


class Base(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self._tmp.cleanup)
        self.base = Path(self._tmp.name)
        self.root = self.base / "ws"
        self.ws = Workspace(self.root)
        self.ws.ensure()

    def make(self, name="a", text=SCRIPT) -> str:
        return self.ws.save_script(None, text, name)["id"]

    def disk(self, id_) -> Path:
        return self.root / id_


class SanitizeTests(unittest.TestCase):
    def test_cases(self):
        self.assertEqual(sanitize_name("../../evil"), "evil")
        self.assertEqual(sanitize_name("C:\\x\\y.fountain"), "y")
        self.assertEqual(sanitize_name("\\\\srv\\share\\z"), "z")
        self.assertEqual(sanitize_name("CON"), "CON_")
        self.assertEqual(sanitize_name("com1.txt"), "com1_.txt")
        self.assertEqual(sanitize_name("name. . "), "name")
        self.assertEqual(sanitize_name("Scene.FOUNTAIN"), "Scene")
        self.assertEqual(sanitize_name("a<b>c:d"), "a_b_c_d")
        self.assertEqual(sanitize_name(""), "Untitled")
        self.assertEqual(sanitize_name(".."), "Untitled")
        self.assertEqual(sanitize_name("x\u202eyz"), "xyz")
        self.assertLessEqual(len(sanitize_name("x" * 500)), workspace.MAX_STEM)
        self.assertEqual(sanitize_name(None), "Untitled")  # type: ignore[arg-type]

    def test_reserved_result_is_valid_filename(self):
        for n in ("NUL", "lpt3", "aux.x", "COM\u00b9"):
            self.assertTrue(workspace._valid_filename(sanitize_name(n) + ".fountain"), n)


class EnsureAndListTests(Base):
    def test_ensure_creates_folders_and_is_idempotent(self):
        for d in ("scripts", "projects", "exports", ".trash"):
            self.assertTrue((self.root / d).is_dir())
        (self.root / "scripts" / "keep.fountain").write_text("x")
        self.ws.ensure()
        self.assertEqual((self.root / "scripts" / "keep.fountain").read_text(), "x")

    def test_list_title_and_version(self):
        a = self.make("Alpha")
        self.make("beta", "Title:\n    _**Low Tide**_\nAuthor: x\n\nINT. A - DAY\n")
        self.make("gamma", "INT. A - DAY\n\nTitle: not a title page\n")
        (self.root / "scripts" / "junk.txt").write_text("x")
        (self.root / "scripts" / "sub").mkdir()
        items = self.ws.list_scripts()
        self.assertEqual([i["name"] for i in items], ["Alpha", "beta", "gamma"])
        self.assertEqual([i["title"] for i in items], ["Bus Stop", "Low Tide", ""])
        self.assertEqual(items[0]["id"], a)
        self.assertEqual(items[0]["version"], self.ws.read_script(a)["version"])

    def test_list_title_crlf_and_bom(self):
        p = self.root / "scripts" / "c.fountain"
        p.write_bytes(b"\xef\xbb\xbfTitle: Caf\xc3\xa9\r\nAuthor: x\r\n\r\nINT. A - DAY\r\n")
        self.assertEqual(self.ws.list_scripts()[0]["title"], "Caf\u00e9")


class IdValidationTests(Base):
    def test_bad_ids_rejected_everywhere(self):
        self.make("x")
        bad = ["../x.fountain", "scripts/../x.fountain", "/etc/passwd", "C:/x.fountain", "C:x.fountain",
               "//srv/share/x.fountain", "\\\\srv\\share\\x.fountain", "scripts\\x.fountain",
               "scripts/CON.fountain", "scripts/con.fountain", "scripts/NUL.fountain",
               "scripts/x.fountain.", "scripts/x .fountain", "scripts/.fountain", "scripts/x.txt",
               "scripts/x", "scripts/a/b.fountain", "scripts//x.fountain", "scripts/x.fountain:evil",
               "projects/P/P.fountain", ".trash/x.fountain", "exports/x.fountain", "x.fountain",
               "scripts/x\x00.fountain", "", None, 5, "scripts/" + "a" * 100 + ".fountain"]
        for b in bad:
            for op in (self.ws.read_script, self.ws.delete, self.ws.duplicate, self.ws.path_of,
                       lambda i: self.ws.rename(i, "n"), lambda i: self.ws.save_script(i, "t", "n")):
                if b is None and op.__name__ == "<lambda>" and "save_script" in repr(op.__code__.co_names):
                    continue  # save_script(None, ...) is the legitimate "new file" call
                with self.assertRaises(WorkspaceError, msg=repr(b)):
                    op(b)
        self.assertEqual([i["name"] for i in self.ws.list_scripts()], ["x"])
        self.assertEqual(sorted(p.name for p in self.root.iterdir()),
                         [".trash", "exports", "projects", "scripts"])

    def test_missing_file(self):
        with self.assertRaises(WorkspaceError):
            self.ws.read_script("scripts/nope.fountain")

    def test_errors_carry_no_path(self):
        try:
            self.ws.read_script("scripts/nope.fountain")
        except WorkspaceError as e:
            self.assertNotIn(str(self.base), str(e))

    def test_no_method_takes_a_raw_path(self):
        import inspect
        for name, fn in inspect.getmembers(Workspace, inspect.isfunction):
            if name.startswith("_"):
                continue
            for p in inspect.signature(fn).parameters:
                self.assertNotIn(p, ("path", "filename", "file", "dest", "dst", "src", "folder"), name)


class SaveAndConflictTests(Base):
    def test_save_new_numbers_names_case_insensitively(self):
        a = self.make("Scene")
        b = self.ws.save_script(None, SCRIPT, "SCENE")["id"]
        c = self.ws.save_script(None, SCRIPT, "scene.fountain")["id"]
        self.assertEqual((a, b, c), ("scripts/Scene.fountain", "scripts/SCENE (2).fountain",
                                     "scripts/scene (3).fountain"))

    def test_read_save_roundtrip_returns_new_version(self):
        a = self.make()
        r = self.ws.read_script(a)
        self.assertEqual(r["text"], SCRIPT)
        s = self.ws.save_script(a, SCRIPT + "More.\n", base=r["version"])
        self.assertEqual(s["id"], a)
        self.assertNotIn("conflict", s)
        self.assertEqual(s["version"], self.ws.read_script(a)["version"])
        self.assertEqual(self.ws.read_script(a)["text"], SCRIPT + "More.\n")

    def test_base_mismatch_conflicts_and_writes_nothing(self):
        a = self.make()
        v = self.ws.read_script(a)["version"]
        p = self.disk(a)
        p.write_text("edited elsewhere\n")
        before = (p.read_bytes(), p.stat().st_mtime_ns)
        self.assertEqual(self.ws.save_script(a, "mine", base=v), {"conflict": True})
        self.assertEqual((p.read_bytes(), p.stat().st_mtime_ns), before)
        self.assertEqual([x.name for x in p.parent.iterdir()], ["a.fountain"])  # no temp debris

    def test_version_needs_both_mtime_and_size(self):
        a = self.make()
        p = self.disk(a)
        v = self.ws.read_script(a)["version"]
        st = p.stat()
        # same size, different mtime
        p.write_bytes(b"X" * st.st_size)
        os.utime(p, ns=(st.st_atime_ns, st.st_mtime_ns + 5_000_000_000))
        self.assertEqual(self.ws.save_script(a, "t", base=v), {"conflict": True})
        # same mtime restored, different size
        p.write_bytes(b"X" * (st.st_size + 1))
        os.utime(p, ns=(st.st_atime_ns, st.st_mtime_ns))
        self.assertEqual(self.ws.save_script(a, "t", base=v), {"conflict": True})
        # a made-up version never matches
        for fake in ("", "0:0", "abc", f"{st.st_mtime_ns}:{st.st_size}x"):
            self.assertEqual(self.ws.save_script(a, "t", base=fake), {"conflict": True})

    def test_base_for_vanished_file_conflicts(self):
        a = self.make()
        v = self.ws.read_script(a)["version"]
        self.disk(a).unlink()
        self.assertEqual(self.ws.save_script(a, "t", base=v), {"conflict": True})
        self.assertFalse(self.disk(a).exists())

    def test_overwrite_only_with_explicit_base_none(self):
        a = self.make()
        self.disk(a).write_text("external\n")
        r = self.ws.save_script(a, "forced\n", base=None)
        self.assertNotIn("conflict", r)
        self.assertEqual(self.ws.read_script(a)["text"], "forced\n")

    def test_bad_base_type(self):
        a = self.make()
        with self.assertRaises(WorkspaceError):
            self.ws.save_script(a, "t", base=5)  # type: ignore[arg-type]

    def test_failed_replace_keeps_old_file_and_leaves_no_temp(self):
        a = self.make()
        v = self.ws.read_script(a)["version"]
        with mock.patch.object(fileio, "replace_with_retry", side_effect=PermissionError(13, "locked")):
            with self.assertRaises(WorkspaceError) as cm:
                self.ws.save_script(a, "new text\n", base=v)
        self.assertNotIn(str(self.base), str(cm.exception))
        self.assertEqual(self.disk(a).read_text(), SCRIPT)
        self.assertEqual(self.ws.read_script(a)["version"], v)
        self.assertEqual([p.name for p in self.disk(a).parent.iterdir()], ["a.fountain"])

    def test_failed_new_save_leaves_nothing(self):
        with mock.patch.object(workspace.os, "link", side_effect=OSError(28, "No space left")), \
                mock.patch.object(workspace, "replace_with_retry", side_effect=OSError(28, "No space left")):
            with self.assertRaises(WorkspaceError):
                self.ws.save_script(None, "t", "n")
        self.assertEqual(list((self.root / "scripts").iterdir()), [])

    def test_save_creates_named_id_when_missing_without_base(self):
        r = self.ws.save_script("scripts/fresh.fountain", "t\n")
        self.assertEqual(r["id"], "scripts/fresh.fountain")
        self.assertTrue(self.disk(r["id"]).is_file())

    def test_text_type_and_cap(self):
        with self.assertRaises(WorkspaceError):
            self.ws.save_script(None, 5, "n")  # type: ignore[arg-type]
        with self.assertRaises(WorkspaceError):
            self.ws.save_script(None, "x" * (MAX_BYTES + 1), "n")
        with self.assertRaises(WorkspaceError):  # under the char cap, over the byte cap
            self.ws.save_script(None, "\u00e9" * (MAX_BYTES // 2 + 1), "n")
        self.assertEqual(list((self.root / "scripts").iterdir()), [])
        self.assertEqual(self.ws.save_script(None, "x" * MAX_BYTES, "big")["id"], "scripts/big.fountain")

    def test_lone_surrogate_rejected_cleanly(self):
        a = self.make()
        for op in (lambda: self.ws.save_script(None, "a\ud800b", "n"),
                   lambda: self.ws.import_text("n", "a\ud800b"),
                   lambda: self.ws.save_script(a, "a\ud800b")):
            with self.assertRaises(WorkspaceError):
                op()
        self.assertEqual([p.name for p in (self.root / "scripts").iterdir()], ["a.fountain"])
        self.assertEqual(self.disk(a).read_text(), SCRIPT)

    def test_new_file_never_replaces_one_created_just_before_placement(self):
        real = Workspace._unique_name
        calls = []

        def racing(folder, stem, ignore=None):
            name = real(folder, stem, ignore)
            if not calls:
                calls.append(name)
                (folder / name).write_text("theirs")  # another process wins the name
            return name

        with mock.patch.object(Workspace, "_unique_name", staticmethod(racing)):
            r = self.ws.save_script(None, "mine\n", "Race")
        self.assertEqual((self.root / "scripts" / "Race.fountain").read_text(), "theirs")
        self.assertEqual(r["id"], "scripts/Race (2).fountain")
        self.assertEqual(self.disk(r["id"]).read_text(), "mine\n")
        self.assertEqual(sorted(p.name for p in (self.root / "scripts").iterdir()),
                         ["Race (2).fountain", "Race.fountain"])

    def test_new_file_is_utf8_lf_no_bom(self):
        r = self.ws.save_script(None, "a\r\nb\rc\n\u00e9", "n")
        self.assertEqual(self.disk(r["id"]).read_bytes(), "a\nb\nc\n\u00e9".encode("utf-8"))

    def test_oversize_file_on_disk_refused_to_read(self):
        p = self.root / "scripts" / "huge.fountain"
        with open(p, "wb") as f:
            f.truncate(MAX_BYTES + 1)
        with self.assertRaises(WorkspaceError):
            self.ws.read_script("scripts/huge.fountain")
        with self.assertRaises(WorkspaceError):
            self.ws.duplicate("scripts/huge.fountain")

    def test_encoding_bom_and_newlines_preserved(self):
        cases = {
            "crlf": "Title: A\r\n\r\nINT. A - DAY\r\n",
            "cr": "Title: A\r\rINT. A - DAY\r",
            "lf": "Title: A\n\nINT. A - DAY\n",
        }
        for name, raw in cases.items():
            p = self.root / "scripts" / f"{name}.fountain"
            p.write_bytes(raw.encode("utf-8"))
            r = self.ws.read_script(f"scripts/{name}.fountain")
            self.ws.save_script(r["id"], r["text"] + "Edit.\n", base=r["version"])
            self.assertEqual(p.read_bytes(), (raw + "Edit.\n" if name == "lf" else
                             (raw + ("Edit.\r\n" if name == "crlf" else "Edit.\r"))).encode("utf-8"))
        bom = self.root / "scripts" / "bom.fountain"
        bom.write_bytes(b"\xef\xbb\xbfTitle: A\n")
        self.ws.save_script("scripts/bom.fountain", "Title: B\n")
        self.assertEqual(bom.read_bytes(), b"\xef\xbb\xbfTitle: B\n")
        w = self.root / "scripts" / "win.fountain"
        w.write_bytes("Title: Caf\u00e9\n".encode("cp1252"))
        r = self.ws.read_script("scripts/win.fountain")
        self.assertEqual((r["encoding"], r["text"]), ("cp1252", "Title: Caf\u00e9\n"))
        self.ws.save_script("scripts/win.fountain", "Title: Caf\u00e9 2\n")
        self.assertEqual(w.read_bytes(), "Title: Caf\u00e9 2\n".encode("cp1252"))

    def test_mixed_newlines_flag(self):
        p = self.root / "scripts" / "m.fountain"
        p.write_bytes(b"a\r\nb\r\nc\nd\r\n")
        self.assertTrue(self.ws.read_script("scripts/m.fountain")["mixed_newlines"])

    def test_utf16_refused(self):
        (self.root / "scripts" / "u.fountain").write_bytes("hi".encode("utf-16"))
        with self.assertRaises(WorkspaceError):
            self.ws.read_script("scripts/u.fountain")


class RenameDuplicateDeleteTests(Base):
    def test_rename_basic_and_never_overwrites(self):
        a = self.make("a")
        b = self.make("b", "other\n")
        self.assertEqual(self.ws.rename(a, "b"), "scripts/b (2).fountain")
        self.assertEqual(self.disk(b).read_text(), "other\n")
        self.assertEqual(self.ws.rename("scripts/b (2).fountain", "fresh"), "scripts/fresh.fountain")
        self.assertFalse(self.disk("scripts/b (2).fountain").exists())

    def test_rename_case_only_collision_with_other_file(self):
        a = self.make("a")
        b = self.make("Bob", "other\n")
        new = self.ws.rename(a, "BOB")
        self.assertEqual(new, "scripts/BOB (2).fountain")
        self.assertEqual(self.disk(b).read_text(), "other\n")
        self.assertEqual(self.disk(b).name, "Bob.fountain")

    def test_rename_own_case_change(self):
        a = self.make("scene")
        self.assertEqual(self.ws.rename(a, "SCENE"), "scripts/SCENE.fountain")
        self.assertEqual([p.name for p in (self.root / "scripts").iterdir()], ["SCENE.fountain"])

    def test_rename_same_name_noop_and_sanitised(self):
        a = self.make("a")
        self.assertEqual(self.ws.rename(a, "a"), a)
        self.assertEqual(self.ws.rename(a, "../CON"), "scripts/CON_.fountain")

    def test_rename_target_appears_late_is_not_overwritten(self):
        a = self.make("a")
        real_exists = Path.exists
        # Simulate: the unique-name scan missed a file that exists at the moment of the move.
        with mock.patch.object(Workspace, "_unique_name", return_value="zzz.fountain"):
            (self.root / "scripts" / "zzz.fountain").write_text("keep")
            with self.assertRaises(WorkspaceError):
                self.ws.rename(a, "zzz")
        self.assertEqual((self.root / "scripts" / "zzz.fountain").read_text(), "keep")
        self.assertTrue(self.disk(a).exists())
        del real_exists

    def test_duplicate_is_byte_exact_and_numbered(self):
        p = self.root / "scripts" / "w.fountain"
        p.write_bytes(b"\xef\xbb\xbfTitle: A\r\n\r\nx\xe9\r\n")
        d1 = self.ws.duplicate("scripts/w.fountain")
        d2 = self.ws.duplicate("scripts/w.fountain")
        self.assertEqual((d1["id"], d2["id"]), ("scripts/w (copy).fountain", "scripts/w (copy) (2).fountain"))
        self.assertEqual(self.disk(d1["id"]).read_bytes(), p.read_bytes())
        self.assertEqual(d1["version"], self.ws.read_script(d1["id"])["version"])
        self.assertEqual(sorted(x.name for x in p.parent.iterdir()),
                         ["w (copy) (2).fountain", "w (copy).fountain", "w.fountain"])

    def test_duplicate_never_overwrites_late_file(self):
        a = self.make("a")
        (self.root / "scripts" / "a (copy).fountain").write_text("keep")
        with mock.patch.object(Workspace, "_unique_name", return_value="a (copy).fountain"):
            with self.assertRaises(WorkspaceError):
                self.ws.duplicate(a)
        self.assertEqual((self.root / "scripts" / "a (copy).fountain").read_text(), "keep")
        self.assertEqual(sorted(x.name for x in (self.root / "scripts").iterdir()),
                         ["a (copy).fountain", "a.fountain"])

    def test_duplicate_long_name_stays_valid(self):
        a = self.make("n" * 80)
        d = self.ws.duplicate(a)
        self.assertTrue(workspace._valid_filename(d["id"].split("/")[1]))

    def test_delete_moves_to_trash_and_second_delete_does_not_overwrite(self):
        a = self.make("a", "first\n")
        t1 = self.ws.delete(a)
        self.assertEqual(t1, ".trash/a.fountain")
        self.assertFalse(self.disk(a).exists())
        self.make("a", "second\n")
        t2 = self.ws.delete(a)
        self.assertNotEqual(t1, t2)
        self.assertRegex(t2, r"^\.trash/a \d{8}-\d{6}\.fountain$")
        self.make("a", "third\n")
        with mock.patch.object(workspace.time, "strftime", return_value="20260101-000000"):
            self.make("a", "x")  # (scripts/a is taken by the 3rd; this becomes "a (2)")
            t3 = self.ws.delete(a)
            t4 = self.ws.delete("scripts/a (2).fountain")
        self.assertNotEqual(t3, t4)
        contents = sorted((self.root / ".trash" / n.split("/")[1]).read_text() for n in (t1, t2, t3, t4))
        self.assertEqual(contents, ["first\n", "second\n", "third\n", "x"])

    def test_delete_failure_keeps_file(self):
        a = self.make("a")
        with mock.patch.object(workspace, "replace_with_retry", side_effect=PermissionError(13, "locked")):
            with self.assertRaises(WorkspaceError):
                self.ws.delete(a)
        self.assertEqual(self.disk(a).read_text(), SCRIPT)

    def test_delete_refuses_trash_target_taken_late(self):
        a = self.make("a")
        (self.root / ".trash" / "a.fountain").write_text("old")
        with mock.patch.object(Workspace, "_trash_name", return_value="a.fountain"):
            with self.assertRaises(WorkspaceError):
                self.ws.delete(a)
        self.assertEqual((self.root / ".trash" / "a.fountain").read_text(), "old")
        self.assertTrue(self.disk(a).exists())

    def test_import_text_never_overwrites(self):
        a = self.ws.import_text("Imported", "T\n")
        b = self.ws.import_text("imported.fountain", "U\n")
        self.assertEqual((a["id"], b["id"]), ("scripts/Imported.fountain", "scripts/imported (2).fountain"))
        self.assertEqual(self.disk(a["id"]).read_text(), "T\n")


class LinkEscapeTests(Base):
    def _make_link(self, link: Path, target: Path) -> None:
        try:
            os.symlink(target, link, target_is_directory=True)
            return
        except (OSError, NotImplementedError):
            pass
        if sys.platform == "win32":
            try:
                import _winapi
                _winapi.CreateJunction(str(target), str(link))
                return
            except (ImportError, OSError, AttributeError):
                pass
            r = subprocess.run(["cmd", "/c", "mklink", "/J", str(link), str(target)], capture_output=True)
            if r.returncode == 0:
                return
        self.skipTest("this OS or account cannot create directory links")

    def test_directory_link_escape_rejected(self):
        outside = self.base / "outside"
        outside.mkdir()
        (outside / "secret.fountain").write_text(SCRIPT)
        (self.root / "scripts").rmdir()
        self._make_link(self.root / "scripts", outside)
        for op in (lambda: self.ws.read_script("scripts/secret.fountain"),
                   lambda: self.ws.save_script("scripts/new.fountain", "t"),
                   lambda: self.ws.save_script(None, "t", "new"),
                   lambda: self.ws.delete("scripts/secret.fountain"),
                   lambda: self.ws.duplicate("scripts/secret.fountain"),
                   lambda: self.ws.rename("scripts/secret.fountain", "x"),
                   lambda: self.ws.ensure()):
            with self.assertRaises(WorkspaceError):
                op()
        self.assertEqual([p.name for p in outside.iterdir()], ["secret.fountain"])
        self.assertEqual((outside / "secret.fountain").read_text(), SCRIPT)
        self.assertEqual(self.ws.list_scripts(), [])

    def test_trash_link_escape_rejected(self):
        a = self.make("a")
        outside = self.base / "outside"
        outside.mkdir()
        (self.root / ".trash").rmdir()
        self._make_link(self.root / ".trash", outside)
        with self.assertRaises(WorkspaceError):
            self.ws.delete(a)
        self.assertEqual(list(outside.iterdir()), [])
        self.assertTrue(self.disk(a).exists())

    def test_link_inside_workspace_refused(self):
        inner = self.root / "projects"
        self._make_link(self.root / "scripts_alias", inner)
        (self.root / "scripts").rmdir()
        self._make_link(self.root / "scripts", inner)  # stays inside the workspace but is still a link
        with self.assertRaises(WorkspaceError):
            self.ws.save_script(None, "t", "n")
        self.assertEqual(list(inner.iterdir()), [])

    def test_file_symlink_refused(self):
        outside = self.base / "o.fountain"
        outside.write_text("secret\n")
        try:
            os.symlink(outside, self.root / "scripts" / "l.fountain")
        except (OSError, NotImplementedError):
            self.skipTest("cannot create file symlinks")
        with self.assertRaises(WorkspaceError):
            self.ws.read_script("scripts/l.fountain")
        with self.assertRaises(WorkspaceError):
            self.ws.save_script("scripts/l.fountain", "overwritten")
        self.assertEqual(outside.read_text(), "secret\n")
        self.assertEqual(self.ws.list_scripts(), [])


if __name__ == "__main__":
    unittest.main()
