import tempfile
import time
import unittest
from pathlib import Path
from unittest import mock

from fountscreen import workspace
from fountscreen.workspace import Workspace, WorkspaceError

MAIN = "Title: Ferry\n\nINT. DOCK - DAY\n\nMaya waits.\n"
real_move = Workspace._move


def failing_to_trash(after: int = 0):
    """A ``_move`` that works until ``after`` moves into ``.trash`` happened, then fails."""
    state = {"n": 0}

    def move(src, dst):
        if ".trash" in Path(dst).parts:
            state["n"] += 1
            if state["n"] > after:
                raise PermissionError(13, "locked")
        real_move(src, dst)
    return move


class Base(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self._tmp.cleanup)
        self.root = Path(self._tmp.name) / "ws"
        self.ws = Workspace(self.root)
        self.ws.ensure()

    def project(self, name="Ferry", text=MAIN) -> str:
        return self.ws.project_create(name, text)["id"]

    def names(self, *parts) -> list[str]:
        d = self.root.joinpath(*parts)
        return sorted(p.name for p in d.iterdir()) if d.is_dir() else []

    def split(self, pid, texts=("one\n", "two\n"), **kw):
        return self.ws.parts_write(pid, [{"name": f"act {i}", "text": t} for i, t in enumerate(texts, 1)], **kw)


class CreateListTests(Base):
    def test_create_and_read(self):
        r = self.ws.project_create("The Last Ferry", MAIN)
        self.assertEqual(r["id"], "projects/The Last Ferry")
        self.assertEqual(r["main"], "projects/The Last Ferry/The Last Ferry.fountain")
        self.assertEqual(self.names("projects"), ["The Last Ferry"])
        info = self.ws.project_read(r["id"])
        self.assertEqual(info["main"]["version"], r["version"])
        self.assertEqual(info["drafts"], [])
        self.assertEqual(info["notices"], [])
        self.assertEqual(self.ws.project_file_read(r["main"])["text"], MAIN)

    def test_default_text_and_unique_name_ignoring_case(self):
        a = self.ws.project_create("Ferry")["id"]
        b = self.ws.project_create("FERRY")["id"]
        self.assertEqual((a, b), ("projects/Ferry", "projects/FERRY (2)"))
        self.assertTrue(self.ws.project_file_read(a + "/Ferry.fountain")["text"].startswith("Title:"))

    def test_name_is_sanitised(self):
        self.assertEqual(self.ws.project_create("../../evil")["id"], "projects/evil")
        self.assertEqual(self.ws.project_create("CON")["id"], "projects/CON_")

    def test_list_summaries_and_skips_staging_and_junk(self):
        pid = self.project()
        (self.root / "projects" / ".new-abc").mkdir()
        (self.root / "projects" / "stray.txt").write_text("x")
        self.ws.project_draft(pid, "a")
        lst = self.ws.project_list()
        self.assertEqual([p["id"] for p in lst], [pid])
        self.assertEqual((lst[0]["title"], lst[0]["drafts"], lst[0]["parts"]), ("Ferry", 1, 0))

    def test_crash_during_create_leaves_no_project(self):
        with mock.patch.object(Workspace, "_move", side_effect=PermissionError(13, "locked")):
            with self.assertRaises(WorkspaceError):
                self.project()
        self.assertEqual(self.ws.project_list(), [])
        self.assertEqual(self.names("projects"), [])


class DraftTests(Base):
    def test_numbering_with_gaps_and_labels(self):
        pid = self.project()
        d = self.root / "projects/Ferry/drafts"
        d.mkdir()
        (d / "D001 first.fountain").write_text("a")
        (d / "D004 later.fountain").write_text("b")
        (d / "notes.fountain").write_text("ignored")
        r = self.ws.project_draft(pid, "after notes")
        self.assertEqual(r["id"], "projects/Ferry/drafts/D005 after notes.fountain")
        self.assertEqual([x["number"] for x in self.ws.project_read(pid)["drafts"]], [1, 4, 5])

    def test_default_label_and_illegal_characters(self):
        pid = self.project()
        self.assertTrue(self.ws.project_draft(pid, "")["id"].endswith("D001 draft.fountain"))
        r = self.ws.project_draft(pid, 'a<b>:"c"/d|?*')
        self.assertTrue(workspace._valid_filename(Path(r["id"]).name))
        self.assertNotIn("/", r["label"])
        self.assertEqual(self.ws.project_draft(pid, "..")["label"], "draft")
        self.assertEqual(self.ws.project_draft(pid, None)["label"], "draft")  # type: ignore[arg-type]
        self.assertLessEqual(len(self.ws.project_draft(pid, "x" * 300)["label"]), workspace.MAX_LABEL)

    def test_label_cannot_traverse(self):
        pid = self.project()
        r = self.ws.project_draft(pid, "..\\..\\..\\evil")
        self.assertEqual(r["id"], "projects/Ferry/drafts/D001 evil.fountain")
        r = self.ws.project_draft(pid, "../../x")
        self.assertTrue(r["id"].startswith("projects/Ferry/drafts/D002 "))
        self.assertEqual(self.names("projects/Ferry/drafts"), ["D001 evil.fountain", "D002 x.fountain"])
        self.assertEqual(self.names("projects"), ["Ferry"])

    def test_copies_main_as_saved_on_disk_bytes(self):
        pid = self.project()
        main = self.root / "projects/Ferry/Ferry.fountain"
        main.write_bytes(b"\xef\xbb\xbfTitle: X\r\n\r\nline\r\n")
        r = self.ws.project_draft(pid, "raw")
        self.assertEqual((self.root / r["id"]).read_bytes(), main.read_bytes())

    def test_with_text_and_never_overwrites(self):
        pid = self.project()
        a = self.ws.project_draft(pid, "same", "one\r\ntwo")
        b = self.ws.project_draft(pid, "same", "other")
        self.assertNotEqual(a["id"], b["id"])
        self.assertEqual((self.root / a["id"]).read_bytes(), b"one\ntwo")
        self.assertEqual((self.root / b["id"]).read_bytes(), b"other")

    def test_race_on_number_moves_on(self):
        pid = self.project()
        real = Workspace._copy_new
        calls = []

        def racing(self_, data, target):
            if not calls:
                calls.append(1)
                target.write_text("someone else")  # taken a moment ago
                return False
            return real(self_, data, target)
        with mock.patch.object(Workspace, "_copy_new", racing):
            r = self.ws.project_draft(pid, "x")
        self.assertTrue(r["id"].endswith("D002 x.fountain"))
        self.assertEqual((self.root / "projects/Ferry/drafts/D001 x.fountain").read_text(), "someone else")

    def test_main_missing(self):
        pid = self.project()
        (self.root / "projects/Ferry/Ferry.fountain").unlink()
        with self.assertRaises(WorkspaceError):
            self.ws.project_draft(pid, "x")


class SaveDeleteTests(Base):
    def test_save_conflict_and_overwrite(self):
        pid = self.project()
        fid = pid + "/Ferry.fountain"
        v = self.ws.project_file_read(fid)["version"]
        self.assertEqual(self.ws.project_save(fid, "new\n", v)["id"], fid)
        r = self.ws.project_save(fid, "stale\n", v)
        self.assertEqual(r, {"conflict": True})
        self.assertEqual((self.root / fid).read_text(), "new\n")
        self.assertIn("version", self.ws.project_save(fid, "forced\n", None))
        self.assertEqual((self.root / fid).read_text(), "forced\n")

    def test_save_preserves_format_and_conflict_when_deleted(self):
        pid = self.project()
        fid = pid + "/Ferry.fountain"
        (self.root / fid).write_bytes(b"\xef\xbb\xbfa\r\nb\r\n")
        self.ws.project_save(fid, "x\ny\n")
        self.assertEqual((self.root / fid).read_bytes(), b"\xef\xbb\xbfx\r\ny\r\n")
        (self.root / fid).unlink()
        self.assertEqual(self.ws.project_save(fid, "t", "1:1"), {"conflict": True})
        self.assertFalse((self.root / fid).exists())

    def test_save_part_creates_folder_and_bad_args(self):
        pid = self.project()
        r = self.ws.project_save(pid + "/drafts/D001 x.fountain", "t")
        self.assertTrue((self.root / r["id"]).is_file())
        with self.assertRaises(WorkspaceError):
            self.ws.project_save(pid + "/Ferry.fountain", 5)  # type: ignore[arg-type]
        with self.assertRaises(WorkspaceError):
            self.ws.project_save(pid + "/Ferry.fountain", "t", 5)  # type: ignore[arg-type]
        with self.assertRaises(WorkspaceError):
            self.ws.project_save(pid + "/Ferry.fountain", "a\ud800")

    def test_delete_draft_goes_to_trash_and_main_is_refused(self):
        pid = self.project()
        d = self.ws.project_draft(pid, "x")["id"]
        t = self.ws.project_delete(d)
        self.assertEqual(t, ".trash/Ferry - D001 x.fountain")
        self.assertTrue((self.root / t).is_file())
        self.assertFalse((self.root / d).exists())
        with self.assertRaises(WorkspaceError):
            self.ws.project_delete(pid + "/Ferry.fountain")
        with self.assertRaises(WorkspaceError):
            self.ws.project_delete(d)  # gone

    def test_trash_name_collision_gets_suffix(self):
        pid = self.project()
        a = self.ws.project_draft(pid, "x")["id"]
        t1 = self.ws.project_delete(a)
        b = self.ws.project_draft(pid, "x")["id"]  # same number again: the draft folder is empty
        t2 = self.ws.project_delete(b)
        self.assertNotEqual(t1, t2)
        self.assertEqual(len(self.names(".trash")), 2)


class IdTests(Base):
    def test_project_api_rejects_other_ids(self):
        pid = self.project()
        sid = self.ws.save_script(None, MAIN, "s")["id"]
        bad = ["scripts/s.fountain", "exports/a.fountain", ".trash/x.fountain", "projects", "projects/",
               "projects/..", "projects/../scripts/s.fountain", "projects/Ferry/../../x",
               "projects/Ferry/other/D001 a.fountain", "projects/Ferry/drafts/x.fountain",
               "projects/Ferry/parts/1 a.fountain", "projects/Ferry/Other.fountain",
               "projects/Ferry/.backup/x/Ferry.fountain", "projects\\Ferry", "/projects/Ferry",
               "projects/Ferry/drafts/D001 a.txt", "projects/C:/x", "projects/Ferry/drafts/D001\x00.fountain",
               "projects/CON", "projects/.new-1", "", None, 5, sid]
        for b in bad:
            for fn in (self.ws.project_read, self.ws.project_trash, self.ws.project_backup,
                       self.ws.project_file_read, lambda i: self.ws.project_save(i, "x"),
                       self.ws.project_delete, lambda i: self.ws.project_draft(i, "x")):
                if b == "projects/Ferry" and fn in (self.ws.project_read, self.ws.project_backup,
                                                    self.ws.project_trash, self.ws.project_file_read):
                    continue
                with self.assertRaises(WorkspaceError, msg=f"{fn} {b!r}"):
                    fn(b)  # type: ignore[arg-type]
        self.assertTrue((self.root / "scripts/s.fountain").is_file())
        self.assertTrue((self.root / pid).is_dir())

    def test_project_ids_refused_by_project_read_when_file_id(self):
        pid = self.project()
        with self.assertRaises(WorkspaceError):
            self.ws.project_read(pid + "/Ferry.fountain")
        with self.assertRaises(WorkspaceError):
            self.ws.project_file_read(pid)

    def test_script_api_rejects_project_ids(self):
        pid = self.project()
        for fn in (self.ws.read_script, self.ws.delete, self.ws.duplicate, self.ws.path_of,
                   lambda i: self.ws.rename(i, "x"), lambda i: self.ws.save_script(i, "t"),
                   lambda i: self.ws.script_to_project(i, "x")):
            with self.assertRaises(WorkspaceError):
                fn(pid + "/Ferry.fountain")

    def test_unknown_project(self):
        with self.assertRaises(WorkspaceError):
            self.ws.project_read("projects/Nope")
        with self.assertRaises(WorkspaceError):
            self.ws.project_save("projects/Nope/Nope.fountain", "t")


class RenameTests(Base):
    def test_rename_folder_and_main(self):
        pid = self.project()
        self.ws.project_draft(pid, "d")
        new = self.ws.project_rename(pid, "Harbour")
        self.assertEqual(new, "projects/Harbour")
        self.assertEqual(self.names("projects"), ["Harbour"])
        self.assertEqual(self.names("projects/Harbour"), ["Harbour.fountain", "drafts"])
        self.assertEqual(self.ws.project_read(new)["main"]["id"], "projects/Harbour/Harbour.fountain")

    def test_case_only_rename_and_same_name(self):
        pid = self.project("ferry")
        self.assertEqual(self.ws.project_rename(pid, "ferry"), pid)
        self.assertEqual(self.ws.project_rename(pid, "FERRY"), "projects/FERRY")
        self.assertEqual(self.names("projects/FERRY"), ["FERRY.fountain"])

    def test_name_taken_is_numbered_never_overwritten(self):
        a, b = self.project("A"), self.project("B", "other\n")
        self.assertEqual(self.ws.project_rename(b, "a"), "projects/a (2)")
        self.assertEqual((self.root / a / "A.fountain").read_text(), MAIN)

    def test_rollback_when_second_step_fails(self):
        pid = self.project()
        calls = []

        def move(src, dst):
            calls.append(Path(dst).name)
            if Path(src).is_dir():
                raise PermissionError(13, "locked")
            real_move(src, dst)
        with mock.patch.object(Workspace, "_move", staticmethod(move)):
            with self.assertRaises(WorkspaceError) as cm:
                self.ws.project_rename(pid, "Harbour")
        self.assertIn("Nothing was changed", str(cm.exception))
        self.assertEqual(calls, ["Harbour.fountain", "Harbour", "Ferry.fountain"])
        self.assertEqual(self.names("projects"), ["Ferry"])
        self.assertEqual(self.names("projects/Ferry"), ["Ferry.fountain"])
        self.assertEqual(self.ws.project_read(pid)["notices"], [])

    def test_partial_state_reported_when_rollback_fails_too(self):
        pid = self.project()
        n = {"i": 0}

        def move(src, dst):
            n["i"] += 1
            if n["i"] >= 2:
                raise PermissionError(13, "locked")
            real_move(src, dst)
        with mock.patch.object(Workspace, "_move", staticmethod(move)):
            with self.assertRaises(WorkspaceError) as cm:
                self.ws.project_rename(pid, "Harbour")
        self.assertIn("Harbour.fountain", str(cm.exception))
        self.assertIn("Explorer", str(cm.exception))
        info = self.ws.project_read(pid)
        self.assertIsNone(info["main"])
        self.assertEqual(info["notices"][0]["code"], "main_missing")
        self.assertEqual(info["notices"][0]["stray"], ["Harbour.fountain"])
        self.assertEqual((self.root / pid / "Harbour.fountain").read_text(), MAIN)  # nothing lost

    def test_first_step_failure_changes_nothing(self):
        pid = self.project()
        with mock.patch.object(Workspace, "_move", side_effect=PermissionError(13, "x")):
            with self.assertRaises(WorkspaceError):
                self.ws.project_rename(pid, "Harbour")
        self.assertEqual(self.names("projects/Ferry"), ["Ferry.fountain"])


class TrashTests(Base):
    def test_trash_moves_whole_folder(self):
        pid = self.project()
        self.ws.project_draft(pid, "d")
        t = self.ws.project_trash(pid)
        self.assertEqual(t, ".trash/Ferry")
        self.assertEqual(self.names("projects"), [])
        self.assertEqual(self.names(".trash", "Ferry"), ["Ferry.fountain", "drafts"])

    def test_trash_collision_suffix(self):
        ids = []
        for _ in range(3):
            pid = self.project()
            ids.append(self.ws.project_trash(pid))
        self.assertEqual(len(set(ids)), 3)
        self.assertEqual(ids[0], ".trash/Ferry")
        self.assertTrue(ids[1].startswith(".trash/Ferry 2"))
        self.assertEqual(len(self.names(".trash")), 3)

    def test_trash_failure_keeps_project(self):
        pid = self.project()
        with mock.patch.object(Workspace, "_move", side_effect=PermissionError(13, "x")):
            with self.assertRaises(WorkspaceError):
                self.ws.project_trash(pid)
        self.assertEqual(self.names("projects"), ["Ferry"])


class BackupTests(Base):
    def test_backup_copies_current_files(self):
        pid = self.project()
        self.ws.project_draft(pid, "d")
        self.split(pid)  # also takes a backup; clear it for a clean check
        r = self.ws.project_backup(pid)
        b = self.root / pid / ".backup" / r["backup"]
        self.assertEqual(sorted(p.relative_to(b).as_posix() for p in b.rglob("*") if p.is_file()),
                         ["Ferry.fountain", "drafts/D001 d.fountain", "parts/01 act 1.fountain",
                          "parts/02 act 2.fountain"])
        self.assertEqual(r["files"], 4)
        self.assertEqual((b / "Ferry.fountain").read_text(), MAIN)

    def test_same_second_gets_suffix_and_never_overwrites(self):
        pid = self.project()
        with mock.patch.object(workspace.time, "strftime", return_value="2026-01-01T00-00-00"):
            a = self.ws.project_backup(pid)["backup"]
            b = self.ws.project_backup(pid)["backup"]
        self.assertEqual((a, b), ("2026-01-01T00-00-00", "2026-01-01T00-00-00-2"))

    def stamps(self, pid):
        return self.names("projects/Ferry/.backup")

    def test_pruning_keeps_five_and_spares_the_one_just_made(self):
        pid = self.project()
        for day in range(1, 8):
            with mock.patch.object(workspace.time, "strftime",
                                   return_value=f"2026-02-{day:02d}T10-00-00"):
                self.ws.project_backup(pid)
        got = self.stamps(pid)
        self.assertEqual(len(got), 5)
        self.assertEqual(got[0], "2026-02-03T10-00-00")
        self.assertEqual(got[-1], "2026-02-07T10-00-00")

    def test_regression_old_clock_backup_is_not_pruned(self):
        # M task 32: the backup made last was pruned because it sorted oldest (clock moved back).
        pid = self.project()
        for day in range(10, 15):
            with mock.patch.object(workspace.time, "strftime",
                                   return_value=f"2026-02-{day:02d}T10-00-00"):
                self.ws.project_backup(pid)
        with mock.patch.object(workspace.time, "strftime", return_value="2020-01-01T00-00-00"):
            r = self.ws.project_backup(pid)
        self.assertEqual(r["pruned"], 1)
        self.assertIn("2020-01-01T00-00-00", self.stamps(pid))
        self.assertEqual(len(self.stamps(pid)), 5)
        self.assertNotIn("2026-02-10T10-00-00", self.stamps(pid))

    def test_prune_touches_only_generated_names(self):
        pid = self.project()
        b = self.root / pid / ".backup"
        b.mkdir()
        (b / "my notes").mkdir()
        (b / "readme.txt").write_text("x")
        for day in range(1, 9):
            with mock.patch.object(workspace.time, "strftime", return_value=f"2026-03-{day:02d}T00-00-00"):
                self.ws.project_backup(pid)
        self.assertEqual(len(self.stamps(pid)), 5 + 2)
        self.assertTrue((b / "my notes").is_dir() and (b / "readme.txt").is_file())

    def test_failed_copy_leaves_no_partial_backup(self):
        pid = self.project()
        with mock.patch.object(workspace.shutil, "copy2", side_effect=OSError(5, "disk")):
            with self.assertRaises(WorkspaceError):
                self.ws.project_backup(pid)
        self.assertEqual(self.stamps(pid), [])

    def test_backup_is_not_listed_as_a_draft_or_part(self):
        pid = self.project()
        self.ws.project_backup(pid)
        info = self.ws.project_read(pid)
        self.assertEqual((info["drafts"], info["parts"]), ([], []))


class ScriptToProjectTests(Base):
    def test_moves_in_with_trash_backup(self):
        sid = self.ws.save_script(None, MAIN, "Bus Stop")["id"]
        raw = (self.root / sid).read_bytes()
        r = self.ws.script_to_project(sid, "Bus Stop Movie")
        self.assertEqual(r["id"], "projects/Bus Stop Movie")
        self.assertEqual(r["warning"], "")
        self.assertEqual((self.root / r["main"]).read_bytes(), raw)
        self.assertFalse((self.root / sid).exists())
        self.assertEqual((self.root / r["trash"]).read_bytes(), raw)
        self.assertEqual(self.ws.list_scripts(), [])

    def test_keeps_encoding_bytes(self):
        sid = self.ws.save_script(None, "x", "a")["id"]
        (self.root / sid).write_bytes(b"\xef\xbb\xbfcaf\xc3\xa9\r\n")
        r = self.ws.script_to_project(sid)
        self.assertEqual((self.root / r["main"]).read_bytes(), b"\xef\xbb\xbfcaf\xc3\xa9\r\n")

    def test_name_exists_fails_cleanly(self):
        sid = self.ws.save_script(None, MAIN, "s")["id"]
        self.project("Ferry")
        for name in ("Ferry", "ferry"):
            with self.assertRaises(WorkspaceError):
                self.ws.script_to_project(sid, name)
        self.assertTrue((self.root / sid).is_file())
        self.assertEqual(self.names(".trash"), [])
        self.assertEqual(self.names("projects"), ["Ferry"])

    def test_crash_creating_project_keeps_script(self):
        sid = self.ws.save_script(None, MAIN, "s")["id"]
        with mock.patch.object(Workspace, "_move", side_effect=PermissionError(13, "x")):
            with self.assertRaises(WorkspaceError):
                self.ws.script_to_project(sid, "P")
        self.assertTrue((self.root / sid).is_file())
        self.assertEqual(self.ws.project_list(), [])

    def test_trash_step_failure_reports_and_keeps_both(self):
        sid = self.ws.save_script(None, MAIN, "s")["id"]
        with mock.patch.object(Workspace, "_move", staticmethod(failing_to_trash())):
            r = self.ws.script_to_project(sid, "P")
        self.assertIn("still in My Scripts", r["warning"])
        self.assertIsNone(r["trash"])
        self.assertTrue((self.root / sid).is_file())
        self.assertTrue((self.root / r["main"]).is_file())

    def test_script_changed_meanwhile_is_not_trashed(self):
        sid = self.ws.save_script(None, MAIN, "s")["id"]
        real = Workspace._move

        def move(src, dst):
            real(src, dst)
            if Path(dst).name == "P":
                (self.root / sid).write_text("edited meanwhile\n")
        with mock.patch.object(Workspace, "_move", staticmethod(move)):
            r = self.ws.script_to_project(sid, "P")
        self.assertIn("changed", r["warning"])
        self.assertEqual((self.root / sid).read_text(), "edited meanwhile\n")

    def test_projects_id_and_missing_script(self):
        with self.assertRaises(WorkspaceError):
            self.ws.script_to_project("scripts/nope.fountain", "x")


class PartsTests(Base):
    def test_ordering_by_number_not_text(self):
        pid = self.project()
        folder = self.root / pid / "parts"
        folder.mkdir()
        for n in ("10 j", "02 b", "01 a", "9 bad", "100 big"):
            (folder / f"{n}.fountain").write_text(n + "\n")
        (folder / "skip.fountain").write_text("x")
        got = [p["name"] for p in self.ws.project_read(pid)["parts"]]
        self.assertEqual(got, ["01 a", "02 b", "10 j", "100 big"])

    def test_write_numbers_parts_and_leaves_main(self):
        pid = self.project()
        r = self.split(pid, [f"t{i}\n" for i in range(12)])
        self.assertEqual(len(r["written"]), 12)
        self.assertEqual(self.names(pid, "parts")[0], "01 act 1.fountain")
        self.assertEqual(self.names(pid, "parts")[-1], "12 act 12.fountain")
        self.assertEqual((self.root / pid / "Ferry.fountain").read_text(), MAIN)
        self.assertEqual(len(self.names(pid, ".backup")), 1)

    def test_part_names_sanitised(self):
        pid = self.project()
        self.ws.parts_write(pid, [{"name": "../../x:y", "text": "t"}, {"name": "", "text": "u"}])
        self.assertEqual(self.names(pid, "parts"), ["01 x_y.fountain", "02 part.fountain"])

    def test_bad_arguments(self):
        pid = self.project()
        for bad in ([], "x", [5], [{"name": "a"}], [{"name": "a", "text": 5}], [{"name": "a", "text": "t"}] * 1000):
            with self.assertRaises(WorkspaceError):
                self.ws.parts_write(pid, bad)  # type: ignore[arg-type]
        with self.assertRaises(WorkspaceError):
            self.split(pid, confirm="yes")  # type: ignore[arg-type]
        self.assertEqual(self.names(pid, "parts"), [])

    def test_split_over_existing_parts_refuses_then_confirms(self):
        pid = self.project()
        self.split(pid, ("old one\n", "old two\n"))
        backups_before = self.names(pid, ".backup")
        r = self.split(pid, ("new\n",))
        self.assertEqual(r, {"confirm_needed": True, "existing": 2})
        self.assertEqual(self.names(pid, "parts"), ["01 act 1.fountain", "02 act 2.fountain"])
        self.assertEqual((self.root / pid / "parts/01 act 1.fountain").read_text(), "old one\n")
        self.assertEqual(self.names(pid, ".backup"), backups_before)
        self.assertEqual(self.names(".trash"), [])
        r = self.split(pid, ("new\n",), confirm=True)
        self.assertEqual(r["trashed"], 2)
        self.assertEqual(self.names(pid, "parts"), ["01 act 1.fountain"])
        self.assertEqual((self.root / pid / "parts/01 act 1.fountain").read_text(), "new\n")
        self.assertEqual(self.names(".trash"), ["Ferry - 01 act 1.fountain", "Ferry - 02 act 2.fountain"])
        self.assertEqual((self.root / ".trash/Ferry - 01 act 1.fountain").read_text(), "old one\n")

    def test_trash_failure_writes_nothing_new_and_keeps_old(self):
        pid = self.project()
        self.split(pid, ("old one\n", "old two\n"))
        with mock.patch.object(Workspace, "_move", staticmethod(failing_to_trash(after=1))):
            with self.assertRaises(WorkspaceError) as cm:
                self.split(pid, ("new\n",), confirm=True)
        self.assertIn("1 of 2", str(cm.exception))
        self.assertEqual(self.names(pid, "parts"), ["02 act 2.fountain"])
        self.assertEqual(self.names(".trash"), ["Ferry - 01 act 1.fountain"])
        self.assertEqual([n for n in self.names(pid, "parts") if n.endswith(".tmp")], [])

    def test_place_failure_reports_state(self):
        pid = self.project()
        real = Workspace._place
        n = {"i": 0}

        def place(tmp, target):
            n["i"] += 1
            if n["i"] == 2:
                raise PermissionError(13, "locked")
            real(tmp, target)
        with mock.patch.object(Workspace, "_place", staticmethod(place)):
            with self.assertRaises(WorkspaceError) as cm:
                self.split(pid, ("a\n", "b\n", "c\n"))
        self.assertIn("1 of 3", str(cm.exception))
        self.assertEqual(self.names(pid, "parts"), ["01 act 1.fountain"])  # no stray temp files

    def test_main_untouched_and_unknown_project(self):
        with self.assertRaises(WorkspaceError):
            self.ws.parts_write("projects/Nope", [{"name": "a", "text": "t"}])


class JoinTests(Base):
    def test_join_in_order_backup_and_trash(self):
        pid = self.project()
        folder = self.root / pid / "parts"
        folder.mkdir()
        (folder / "02 b.fountain").write_text("BBB\n")
        (folder / "10 c.fountain").write_text("CCC")
        (folder / "01 a.fountain").write_text("AAA\n")
        r = self.ws.parts_join(pid)
        self.assertTrue(r["joined"])
        self.assertEqual((self.root / pid / "Ferry.fountain").read_text(), "AAA\n\nBBB\n\nCCC\n")
        self.assertEqual(self.names(pid, "parts"), [])
        self.assertEqual(len(self.names(".trash")), 3)
        b = self.root / pid / ".backup" / r["backup"]
        self.assertEqual((b / "Ferry.fountain").read_text(), MAIN)  # old main kept in the backup
        self.assertEqual((b / "parts/01 a.fountain").read_text(), "AAA\n")
        self.assertEqual(self.ws.project_read(pid)["notices"], [])

    def test_join_keeps_main_format(self):
        pid = self.project()
        (self.root / pid / "Ferry.fountain").write_bytes(b"\xef\xbb\xbfx\r\n")
        self.split(pid, ("one\n", "two\n"))
        (self.root / pid / "parts/01 act 1.fountain").write_text("edited\n")
        self.ws.parts_join(pid)
        self.assertEqual((self.root / pid / "Ferry.fountain").read_bytes(),
                         b"\xef\xbb\xbfedited\r\n\r\ntwo\r\n")

    def test_no_parts(self):
        with self.assertRaises(WorkspaceError):
            self.ws.parts_join(self.project())

    def test_crash_between_main_write_and_trash_moves(self):
        pid = self.project()
        self.split(pid, ("one\n", "two\n"))
        for name, text in (("01 act 1", "first edited\n"), ("02 act 2", "second edited\n")):
            (self.root / pid / "parts" / f"{name}.fountain").write_text(text)
        with mock.patch.object(Workspace, "_move", staticmethod(failing_to_trash())):
            with self.assertRaises(WorkspaceError) as cm:
                self.ws.parts_join(pid)
        self.assertIn("main script is saved", str(cm.exception))
        # main plus parts, nothing lost
        main = self.root / pid / "Ferry.fountain"
        self.assertEqual(main.read_text(), "first edited\n\nsecond edited\n")
        self.assertEqual(len(self.names(pid, "parts")), 2)
        # detected on the next read and the next call, never silently acted on
        self.assertEqual(self.ws.project_read(pid)["notices"][0]["code"], "half_joined")
        r = self.ws.parts_join(pid)
        self.assertEqual((r["joined"], r["notice"]), (False, "half_joined"))
        self.assertEqual(main.read_text(), "first edited\n\nsecond edited\n")
        self.assertEqual(len(self.names(pid, "parts")), 2)
        self.assertEqual(self.names(".trash"), [])
        # the learner chooses to finish
        r = self.ws.parts_join(pid, finish=True)
        self.assertEqual((r["finished"], r["trashed"]), (True, 2))
        self.assertEqual(self.names(pid, "parts"), [])
        self.assertEqual(len(self.names(".trash")), 2)
        self.assertEqual(main.read_text(), "first edited\n\nsecond edited\n")

    def test_partial_trash_then_next_join_does_not_lose_text(self):
        pid = self.project()
        self.split(pid, ("one\n", "two\n", "three\n"))
        for i, name in enumerate(("01 act 1", "02 act 2", "03 act 3")):
            (self.root / pid / "parts" / f"{name}.fountain").write_text(f"edit{i}\n")
        with mock.patch.object(Workspace, "_move", staticmethod(failing_to_trash(after=1))):
            with self.assertRaises(WorkspaceError) as cm:
                self.ws.parts_join(pid)
        self.assertIn("only 1 of 3", str(cm.exception))
        self.assertEqual(self.names(pid, "parts"), ["02 act 2.fountain", "03 act 3.fountain"])
        r = self.ws.parts_join(pid)  # must NOT overwrite main with the two remaining parts
        self.assertEqual(r["notice"], "half_joined")
        self.assertEqual((self.root / pid / "Ferry.fountain").read_text(), "edit0\n\nedit1\n\nedit2\n")

    def test_fresh_split_unedited_reports_instead_of_joining(self):
        pid = self.project()
        self.ws.parts_write(pid, [{"name": "a", "text": MAIN}])
        r = self.ws.parts_join(pid)
        self.assertFalse(r["joined"])
        self.assertEqual(self.names(pid, "parts"), ["01 a.fountain"])

    def test_edited_part_is_joined_not_flagged(self):
        pid = self.project()
        self.ws.parts_write(pid, [{"name": "a", "text": MAIN}])
        (self.root / pid / "parts/01 a.fountain").write_text(MAIN + "\nMore.\n")
        self.assertEqual(self.ws.project_read(pid)["notices"], [])
        self.assertTrue(self.ws.parts_join(pid)["joined"])

    def test_main_write_failure_moves_nothing(self):
        pid = self.project()
        self.split(pid, ("one\n", "two\n"))
        (self.root / pid / "parts/01 act 1.fountain").write_text("edited\n")
        with mock.patch.object(Workspace, "_write", side_effect=WorkspaceError("Could not save the file")):
            with self.assertRaises(WorkspaceError):
                self.ws.parts_join(pid)
        self.assertEqual((self.root / pid / "Ferry.fountain").read_text(), MAIN)
        self.assertEqual(len(self.names(pid, "parts")), 2)
        self.assertEqual(self.names(".trash"), [])
        self.assertEqual(len(self.names(pid, ".backup")), 2)  # the backup came first

    def test_backup_failure_stops_before_any_write(self):
        pid = self.project()
        self.split(pid, ("one\n", "two\n"))
        (self.root / pid / "parts/01 act 1.fountain").write_text("edited\n")
        with mock.patch.object(Workspace, "_backup", side_effect=WorkspaceError("no backup")):
            with self.assertRaises(WorkspaceError):
                self.ws.parts_join(pid)
        self.assertEqual((self.root / pid / "Ferry.fountain").read_text(), MAIN)
        self.assertEqual(len(self.names(pid, "parts")), 2)

    def test_bad_finish_argument(self):
        pid = self.project()
        with self.assertRaises(WorkspaceError):
            self.ws.parts_join(pid, finish="yes")  # type: ignore[arg-type]


class ConfinementTests(Base):
    def test_no_method_takes_a_raw_path_and_ids_stay_inside(self):
        pid = self.project()
        outside = Path(self._tmp.name) / "outside"
        outside.mkdir()
        for bad in (str(outside), str(outside / "x.fountain"), f"projects/../../outside/x.fountain"):
            with self.assertRaises(WorkspaceError):
                self.ws.project_file_read(bad)
            with self.assertRaises(WorkspaceError):
                self.ws.project_read(bad)
        self.assertEqual(list(outside.iterdir()), [])
        self.assertTrue((self.root / pid).is_dir())

    def test_junction_inside_project_is_refused(self):
        pid = self.project()
        outside = Path(self._tmp.name) / "elsewhere"
        outside.mkdir()
        (outside / "D001 x.fountain").write_text("secret")
        link = self.root / pid / "drafts"
        try:
            link.symlink_to(outside, target_is_directory=True)
        except (OSError, NotImplementedError):
            self.skipTest("cannot create symlinks here")
        with self.assertRaises(WorkspaceError):
            self.ws.project_file_read(pid + "/drafts/D001 x.fountain")
        with self.assertRaises(WorkspaceError):
            self.ws.project_draft(pid, "x")
        self.assertEqual(self.ws.project_read(pid)["drafts"], [])


if __name__ == "__main__":
    unittest.main()


class ReviewRoundTwoTests(Base):
    def test_double_extension_name_gives_an_openable_project(self):
        pid = self.ws.project_create("a.fountain.fountain", MAIN)["id"]
        self.assertEqual(pid, "projects/a")
        self.assertEqual(self.ws.project_read(pid)["id"], pid)
        self.assertIn(pid, [p["id"] for p in self.ws.project_list()])

    def test_double_extension_in_script_to_project(self):
        sid = self.ws.save_script(None, MAIN, "Ferry")["id"]
        r = self.ws.script_to_project(sid, "q.fountain.FOUNTAIN")
        self.assertEqual(r["id"], "projects/q")
        self.ws.project_read(r["id"])

    def test_lone_surrogate_is_stripped_from_names(self):
        pid = self.ws.project_create("a\ud800b", MAIN)["id"]
        self.assertEqual(pid, "projects/ab")

    def test_join_of_blank_parts_refuses_to_erase_main(self):
        pid = self.project()
        self.split(pid, texts=("\n", "\n"))
        before = (self.root / "projects/Ferry/Ferry.fountain").read_text(encoding="utf-8")
        with self.assertRaises(WorkspaceError):
            self.ws.parts_join(pid)
        self.assertEqual((self.root / "projects/Ferry/Ferry.fountain").read_text(encoding="utf-8"), before)
        self.assertEqual(len(self.names("projects", "Ferry", "parts")), 2)

    def test_short_part_found_elsewhere_in_main_is_not_half_joined(self):
        pid = self.ws.project_create("Cut", "INT. A - DAY\n\nCUT TO:\n\nINT. B - DAY\n\nEnd.\n")["id"]
        self.ws.parts_write(pid, [{"name": "a", "text": "CUT TO:\n"}])
        self.assertEqual(self.ws.project_read(pid)["notices"], [])
        r = self.ws.parts_join(pid)
        self.assertTrue(r["joined"])
