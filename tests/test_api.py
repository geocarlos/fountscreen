import json
import subprocess
import sys
import tempfile
import threading
import unittest
from pathlib import Path
from unittest import mock

from fountscreen import api as api_mod
from fountscreen import autosave as autosave_mod
from fountscreen.api import Api, Dialogs
from fountscreen.progress import ProgressStore
from fountscreen.settings import Settings
from fountscreen.workspace import Workspace

TEXT = "Title: Caf\u00e9\n\nINT. ROOM - DAY\n\nA secret line.\n"

# The bridge contract shared with the JS mock (task 25).
FIXTURE = Path(__file__).parent / "js" / "fixtures" / "api-methods.json"
METHODS = json.loads(FIXTURE.read_text(encoding="utf-8"))


class Fake:
    def __init__(self):
        self.open = self.save = self.folder = None
        self.suggested = []
        self.revealed = []

    def dialogs(self) -> Dialogs:
        return Dialogs(open_file=lambda: self.open,
                       save_file=lambda name: self.suggested.append(name) or self.save,
                       choose_folder=lambda: self.folder)


class Base(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.base = Path(tmp.name).resolve()
        self.fake = Fake()
        self.settings = Settings()
        self.settings.save = mock.Mock(return_value=True)  # never touch the real config dir
        self.progress = ProgressStore(self.base / "progress.json")
        self.ws = Workspace(self.base / "ws")
        self.ws.ensure()
        self.api = self.make_api()

    def make_api(self, **kw):
        kw = {"reveal": self.fake.revealed.append, "local_dir": self.base / "local",
              "content_root": self.base / "content", **kw}
        api = Api(self.settings, self.progress, self.ws, self.fake.dialogs(), **kw)
        self.addCleanup(api._close)
        return api

    def ok(self, result):
        self.assertTrue(result["ok"], result)
        json.dumps(result)
        return result

    def refused(self, result):
        self.assertIs(result["ok"], False, result)
        self.assertIsInstance(result["error"], str)
        self.assertTrue(result["error"])
        self.assertNotIn(str(self.base), result["error"])
        self.assertNotIn("secret line", result["error"])
        json.dumps(result)
        return result

    def tree(self):
        root = self.base / "ws"
        return {p.relative_to(root).as_posix(): p.read_bytes() for p in root.rglob("*") if p.is_file()}


class SurfaceTests(Base):
    def test_public_names_equal_the_method_list(self):
        self.assertEqual(sorted(n for n in dir(Api) if not n.startswith("_")), METHODS)
        # pywebview exposes the instance's attributes, not only the class's
        self.assertEqual(sorted(n for n in dir(self.api) if not n.startswith("_")), METHODS)

    def test_no_webview_import(self):
        code = "import sys, fountscreen.api; assert 'webview' not in sys.modules"
        r = subprocess.run([sys.executable, "-c", code], capture_output=True, text=True)
        self.assertEqual(r.returncode, 0, r.stderr)

    def test_no_method_raises_for_junk(self):
        nested = []
        for _ in range(5000):
            nested = [nested]
        junk = [None, True, False, 0, -1, 10 ** 400, float("nan"), float("inf"), 1.5, "", "x", "\ud800",
                "a\x00b", "a" * 5000, b"x", [], {}, [None], {"a": {"b": [1]}}, {1: 2}, nested, object(),
                "scripts/missing.fountain", "scripts/../../x.fountain", "projects/missing",
                "projects/missing/missing.fountain", "projects/../..", "C:/x.fountain", "\\\\s\\x"]
        for name in METHODS:
            method = getattr(self.api, name)
            for value in junk:
                for count in range(0, 7):
                    with self.subTest(name=name, value=repr(value)[:40], count=count):
                        result = method(*[value] * count)
                        self.assertIsInstance(result, dict)
                        self.assertIsInstance(result["ok"], bool)
                        json.dumps(result)

    def test_wrong_types_are_refused(self):
        calls = [
            ("progress_update", (5, {})), ("progress_update", ("record_step", "x")),
            ("progress_update", ("record_checkpoint", {"id": "m1-cp", "score": 10 ** 400, "passed": True})),
            ("progress_update", ("record_checkpoint", {"id": "m1-cp", "score": float("nan"), "passed": True})),
            ("progress_update", ("record_checkpoint", {"id": "m1-cp", "score": True, "passed": True})),
            ("progress_reset", (5,)), ("script_read", (5,)), ("script_read", ("projects/a",)),
            ("script_save", (5, "x", "")), ("script_save", (None, 5, "")), ("script_save", (None, "x", 5)),
            ("script_save", (None, "\ud800", "a")), ("script_delete", ([],)), ("script_rename", (5, "a")),
            ("script_duplicate", (None,)), ("script_to_project", (5, "a")), ("project_create", (5,)),
            ("project_create", ("a", 5)), ("project_read", (True,)), ("project_read", ("scripts/a.fountain",)),
            ("project_rename", ("projects/a", 5)), ("project_trash", (5,)), ("project_save", (5, "x", "1:1")),
            ("project_delete", ({},)), ("project_draft", ("projects/a", 5)), ("project_backup", (5,)),
            ("export_dialog", (5, "n")), ("export_dialog", ("t", 5)), ("export_dialog", ("\udfff", "n")),
            ("settings_update", ("x",)), ("settings_update", ([],)), ("reveal", (5,)),
            ("set_unsaved", (1,)), ("set_unsaved", (None,)), ("log_client_error", (5,)),
            ("autosave_write", ("a", 5)), ("autosave_read", (5,)), ("autosave_discard", ("../a",)),
        ]
        for name, args in calls:
            with self.subTest(name=name, args=args):
                self.refused(getattr(self.api, name)(*args))
        self.assertEqual(self.tree(), {})

    def test_oversized_text_is_refused(self):
        made = self.ok(self.api.project_create("P"))
        before = self.tree()
        big = "x" * 101
        self.fake.save = str(self.base / "big.fountain")  # not cancelled: only the cap can refuse
        with mock.patch.object(api_mod, "MAX_BYTES", 100):
            for result in (self.api.script_save(None, big, "a"),
                           self.api.script_save(None, "\u00e9" * 60, "a"),
                           self.api.project_create("Q", big),
                           self.api.project_save(made["main"], big, made["version"]),
                           self.api.project_draft(made["id"], "d", big),
                           self.api.export_dialog(big, "a")):
                self.refused(result)
        self.assertEqual(self.tree(), before)
        self.assertFalse((self.base / "big.fountain").exists())

    def test_traversal_ids_never_reach_a_file(self):
        outside = self.base / "secret.fountain"
        outside.write_text(TEXT, encoding="utf-8")
        for bad in (str(outside), "../secret.fountain", "scripts/../../secret.fountain",
                    "projects/../../secret.fountain", "scripts\\..\\x.fountain", "/scripts/a.fountain",
                    "projects/a/../../../secret.fountain", "exports/../secret.fountain",
                    "scripts/a\x00.fountain", "projects/a\x00", "projects/a/drafts/D001 ..\\x.fountain",
                    "scripts/a/b.fountain", "scripts/..", "projects/.."):
            for name, args in (("script_read", ()), ("script_delete", ()), ("script_save", ("x", "", "1:1")),
                               ("script_save", ("x", "", None, True)), ("project_read", ()),
                               ("project_save", ("x", None, True)), ("project_delete", ()), ("reveal", ())):
                self.refused(getattr(self.api, name)(bad, *args))
        self.assertEqual(outside.read_text(encoding="utf-8"), TEXT)
        self.assertEqual(self.fake.revealed, [])

    def test_unexpected_errors_are_contained_without_their_text(self):
        leak = str(self.base) + " secret line"
        for error in (RuntimeError(leak), ValueError(leak), TypeError(leak), OverflowError(leak),
                      UnicodeEncodeError("utf-8", "\ud800", 0, 1, leak), MemoryError(leak),
                      PermissionError(13, "Denied", leak), OSError(leak)):
            with self.subTest(error=type(error).__name__):
                with mock.patch.object(Workspace, "list_scripts", side_effect=error):
                    self.refused(self.api.workspace_list())

    def test_unknown_payload_field_names_are_not_echoed(self):
        self.refused(self.api.progress_update("set_lesson_status", {"secret line": 1}))


class ScriptTests(Base):
    def test_library_flow(self):
        made = self.ok(self.api.script_save(None, TEXT, "Bus Stop"))
        self.assertEqual(made["id"], "scripts/Bus Stop.fountain")
        read = self.ok(self.api.script_read(made["id"]))
        self.assertEqual((read["text"], read["version"]), (TEXT, made["version"]))
        copy = self.ok(self.api.script_duplicate(made["id"]))
        renamed = self.ok(self.api.script_rename(copy["id"], "Other"))
        self.ok(self.api.script_delete(renamed["id"]))
        project = self.ok(self.api.script_to_project(made["id"], "Film"))
        self.assertEqual(project["id"], "projects/Film")
        listing = self.ok(self.api.workspace_list())
        self.assertEqual(listing["scripts"], [])
        self.assertEqual([p["id"] for p in listing["projects"]], ["projects/Film"])

    def test_conflict_writes_nothing_and_overwrite_is_explicit(self):
        made = self.ok(self.api.script_save(None, TEXT, "a"))
        path = self.base / "ws" / "scripts" / "a.fountain"
        path.write_text("edited outside, longer than before\n" * 3, encoding="utf-8")
        before = self.tree()
        result = self.refused(self.api.script_save(made["id"], "mine", "", made["version"]))
        self.assertIs(result["conflict"], True)
        # omitted, null (also a JS undefined), empty, or a half-formed overwrite never write
        for extra in ((), (None,), ("",), (5,), (None, False), (None, 1), (None, "true"),
                      (made["version"], True)):
            with self.subTest(extra=extra):
                self.refused(self.api.script_save(made["id"], "mine", "", *extra))
        self.assertEqual(self.tree(), before)
        self.ok(self.api.script_save(made["id"], "mine", "", None, True))
        self.assertEqual(path.read_text(encoding="utf-8"), "mine")

    def test_save_with_current_version(self):
        made = self.ok(self.api.script_save(None, TEXT, None))
        again = self.ok(self.api.script_save(made["id"], "new text\n", "", made["version"]))
        self.assertEqual(self.ok(self.api.script_read(made["id"]))["version"], again["version"])

    def test_null_overwrite_means_false(self):
        made = self.ok(self.api.script_save(None, TEXT, "a", None, None))
        saved = self.ok(self.api.script_save(made["id"], "n", "", made["version"], None))
        project = self.ok(self.api.project_create("P"))
        self.ok(self.api.project_save(project["main"], "n", project["version"], None))
        self.refused(self.api.script_save(made["id"], "m", "", None, None))
        self.assertEqual(self.ok(self.api.script_read(made["id"]))["version"], saved["version"])

    def test_new_script_takes_no_version(self):
        self.refused(self.api.script_save(None, "x", "a", "1:1"))
        self.refused(self.api.script_save(None, "x", "a", None, True))
        self.assertEqual(self.tree(), {})

    def test_concurrent_saves_of_one_version_have_one_winner(self):
        made = self.ok(self.api.script_save(None, TEXT, "a"))
        results = []
        threads = [threading.Thread(
            target=lambda n=n: results.append(self.api.script_save(made["id"], "y" * n, "", made["version"])))
            for n in range(1, 9)]
        for t in threads:
            t.start()
        for t in threads:
            t.join()
        self.assertEqual(sum(r["ok"] for r in results), 1, results)


class ProjectTests(Base):
    def test_project_flow(self):
        made = self.ok(self.api.project_create("Film", TEXT))
        read = self.ok(self.api.project_read(made["main"]))
        self.assertEqual((read["text"], read["version"]), (TEXT, made["version"]))
        self.ok(self.api.project_backup(made["id"]))
        draft = self.ok(self.api.project_draft(made["id"], None))
        self.assertEqual(self.ok(self.api.project_read(draft["id"]))["text"], TEXT)
        self.assertEqual(len(self.ok(self.api.project_read(made["id"]))["drafts"]), 1)
        self.ok(self.api.project_delete(draft["id"]))
        renamed = self.ok(self.api.project_rename(made["id"], "Movie"))
        self.assertEqual(renamed["id"], "projects/Movie")
        self.assertEqual(len(self.ok(self.api.project_list())["projects"]), 1)
        self.ok(self.api.project_trash(renamed["id"]))
        self.assertEqual(self.ok(self.api.project_list())["projects"], [])

    def test_draft_without_text_uses_the_file_on_disk(self):
        made = self.ok(self.api.project_create("Film", TEXT))
        (self.base / "ws" / "projects" / "Film" / "Film.fountain").write_bytes(b"on disk\n")
        draft = self.ok(self.api.project_draft(made["id"], "a"))
        self.assertEqual(self.ok(self.api.project_read(draft["id"]))["text"], "on disk\n")
        given = self.ok(self.api.project_draft(made["id"], "b", "from memory\n"))
        self.assertEqual(self.ok(self.api.project_read(given["id"]))["text"], "from memory\n")

    def test_project_save_conflict_and_overwrite(self):
        made = self.ok(self.api.project_create("Film", TEXT))
        (self.base / "ws" / "projects" / "Film" / "Film.fountain").write_bytes(b"outside\n")
        before = self.tree()
        self.assertIs(self.refused(self.api.project_save(made["main"], "mine", made["version"]))["conflict"],
                      True)
        for extra in ((), (None,), (None, False), (made["version"], True)):
            self.refused(self.api.project_save(made["main"], "mine", *extra))
        self.assertEqual(self.tree(), before)
        self.ok(self.api.project_save(made["main"], "mine", None, True))
        self.assertEqual(self.ok(self.api.project_read(made["main"]))["text"], "mine")


ODD_NAMES = [
    "Scene\x92s", "a\x7fb", "a\x85b", "a\x9d", "tab\there", "\xa0lead", "\u3000wide", "trail\xa0",
    "a\u2028b", "a\u202eb", "a\ud800b", "...dots...", "  spaced  ", "a.fountain.fountain", ".fountain",
    "a" * 71 + ".fountainx", "a" * 75 + " . . .x", "con." + "z" * 90, "CON", "com1.txt", "nul .x",
    "\x85", "\xa0", "D001 x", "\U0001F600" * 100, "a" * 60 + "\xa0b",
]
# Names another program may have given a file; NTFS takes all of these.
OUTSIDE_NAMES = ["Scene\x92s", "a\x7fb", "a\x85b", "a\u202eb", "a\ud800b", "\xa0x\xa0", "a\u2028b"]


class OddNameTests(Base):
    """Whatever the bridge creates or lists, it can also open, save, rename and remove."""

    def use_script(self, id_):
        read = self.ok(self.api.script_read(id_))
        self.ok(self.api.script_save(id_, "changed\n", "", read["version"]))
        self.ok(self.api.autosave_write("s", "x", id_))
        self.assertEqual(self.ok(self.api.autosave_read("s"))["for_id"], id_)
        self.ok(self.api.reveal(id_))
        copy = self.ok(self.api.script_duplicate(id_))
        self.ok(self.api.script_delete(copy["id"]))
        renamed = self.ok(self.api.script_rename(id_, "Plain"))
        self.ok(self.api.script_delete(renamed["id"]))

    def use_file(self, id_):
        read = self.ok(self.api.project_read(id_))
        self.ok(self.api.project_save(id_, "changed\n", read["version"]))
        self.ok(self.api.reveal(id_))

    def use_project(self, id_):
        listing = self.ok(self.api.project_read(id_))
        self.use_file(listing["main"]["id"])
        for item in listing["drafts"] + listing["parts"]:
            self.use_file(item["id"])
            self.ok(self.api.project_delete(item["id"]))
        self.ok(self.api.progress_update("set_capstone", {"status": "in_progress", "project": id_}))
        self.assertEqual(self.ok(self.api.get_state())["progress"]["capstone"]["project_state"], "ok")
        self.ok(self.api.project_backup(id_))
        renamed = self.ok(self.api.project_rename(id_, "Plain"))
        self.ok(self.api.project_trash(renamed["id"]))

    def test_created_names(self):
        for name in ODD_NAMES:
            with self.subTest(name=ascii(name)):
                script = self.ok(self.api.script_save(None, TEXT, name))
                self.assertNotRegex(script["id"], "[\\x00-\\x1f\\x7f-\\x9f]")
                self.assertEqual([s["id"] for s in self.ok(self.api.workspace_list())["scripts"]],
                                 [script["id"]])
                self.use_script(script["id"])

                project = self.ok(self.api.project_create(name, TEXT))
                self.assertEqual([p["id"] for p in self.ok(self.api.project_list())["projects"]],
                                 [project["id"]])
                draft = self.ok(self.api.project_draft(project["id"], name))
                self.assertEqual([d["id"] for d in self.ok(self.api.project_read(project["id"]))["drafts"]],
                                 [draft["id"]])
                self.use_project(project["id"])

                made = self.ok(self.api.script_save(None, TEXT, "Start"))
                renamed = self.ok(self.api.script_rename(made["id"], name))
                moved = self.ok(self.api.script_to_project(renamed["id"], name))
                self.use_project(moved["id"])

    def test_files_made_outside_the_app(self):
        root = self.base / "ws"
        for name in OUTSIDE_NAMES:
            with self.subTest(name=ascii(name)):
                (root / "scripts" / f"{name}.fountain").write_bytes(b"x\n")
                folder = root / "projects" / name
                for sub, file in (("", name), ("drafts", f"D001 d{name}"), ("parts", f"01 p{name}")):
                    (folder / sub).mkdir(parents=True, exist_ok=True)
                    (folder / sub / f"{file}.fountain").write_bytes(b"x\n")
                scripts = self.ok(self.api.workspace_list())["scripts"]
                self.assertEqual(len(scripts), 1)
                self.use_script(scripts[0]["id"])
                projects = self.ok(self.api.project_list())["projects"]
                self.assertEqual((projects[0]["drafts"], projects[0]["parts"]), (1, 1))
                self.use_project(projects[0]["id"])

    def test_surrogate_is_still_refused_in_personal_text(self):
        self.refused(self.api.progress_update("set_personalization", {"hero": "a\ud800"}))


class DialogTests(Base):
    def test_import(self):
        self.assertIs(self.refused(self.api.import_dialog())["cancelled"], True)
        source = self.base / "Latin.txt"
        source.write_bytes("Caf\u00e9\r\n".encode("cp1252"))
        self.fake.open = str(source)
        result = self.ok(self.api.import_dialog())
        self.assertEqual((result["name"], result["text"]), ("Latin", "Caf\u00e9\n"))
        for name, data in (("a.exe", b"x"), ("u.fountain", "secret line".encode("utf-16")),
                           ("n.fountain", b"secret line\x00"), ("missing.fountain", None)):
            path = self.base / name
            if data is not None:
                path.write_bytes(data)
            self.fake.open = str(path)
            self.refused(self.api.import_dialog())

    def test_export(self):
        self.assertIs(self.refused(self.api.export_dialog(TEXT, "a"))["cancelled"], True)
        self.fake.save = str(self.base / "out")
        self.assertEqual(self.ok(self.api.export_dialog(TEXT, "../CON"))["name"], "out.fountain")
        self.assertEqual(self.fake.suggested[-1], "CON_.fountain")
        self.assertEqual((self.base / "out.fountain").read_bytes(), TEXT.encode("utf-8"))
        # the extension is added after the dialog, so it must not replace a file nobody was asked about
        self.refused(self.api.export_dialog("other", "a"))
        self.assertEqual((self.base / "out.fountain").read_bytes(), TEXT.encode("utf-8"))


class SettingsAndWorkspaceTests(Base):
    def test_settings_update(self):
        result = self.ok(self.api.settings_update({"theme": "dark", "zoom": float("nan")}))
        self.assertEqual((result["settings"]["theme"], result["settings"]["zoom"]), ("dark", 1.0))
        self.settings.save.reset_mock()
        self.refused(self.api.settings_update({"theme": "light", "workspace_dir": str(self.base)}))
        self.assertEqual((self.settings.theme, self.settings.workspace_dir), ("dark", ""))
        self.settings.save.assert_not_called()

    def test_choose_workspace(self):
        self.assertIs(self.refused(self.api.choose_workspace())["cancelled"], True)
        other = self.base / "other"
        other.mkdir()
        self.fake.folder = str(other)
        result = self.ok(self.api.choose_workspace())
        self.assertEqual(result["settings"]["workspace_dir"], str(other))
        self.ok(self.api.script_save(None, "x", "a"))
        self.assertTrue((other / "scripts" / "a.fountain").is_file())

    def test_choose_workspace_refused_while_unsaved(self):
        self.fake.folder = str(self.base)
        self.ok(self.api.set_unsaved(True))
        self.refused(self.api.choose_workspace())
        self.assertIs(self.api._workspace, self.ws)
        self.assertFalse((self.base / "scripts").exists())
        self.ok(self.api.set_unsaved(False))
        self.ok(self.api.choose_workspace())

    def test_a_second_folder_dialog_is_refused(self):
        calls, second = [], []

        def choose():
            calls.append(1)
            if len(calls) == 1:
                second.append(self.api.choose_workspace())
            return None

        self.api._dialogs.choose_folder = choose
        self.refused(self.api.choose_workspace())
        self.assertEqual(len(calls), 1)
        self.refused(second[0])
        self.refused(self.api.choose_workspace())  # the guard is released again
        self.assertEqual(len(calls), 2)

    def test_typing_while_the_dialog_is_open_blocks_the_change(self):
        def choose():
            self.ok(self.api.set_unsaved(True))
            return str(self.base)
        self.api._dialogs.choose_folder = choose
        self.refused(self.api.choose_workspace())
        self.assertIs(self.api._workspace, self.ws)
        self.assertEqual(self.settings.workspace_dir, "")

    def test_choose_workspace_bad_folders(self):
        for bad in ("relative", "\\\\server\\share", str(self.base / "nope"), 5):
            self.fake.folder = bad
            self.refused(self.api.choose_workspace())
        self.assertIs(self.api._workspace, self.ws)

    def test_on_unsaved_callback(self):
        seen = []
        api = self.make_api(on_unsaved=seen.append)
        self.ok(api.set_unsaved(True))
        self.ok(api.set_unsaved(False))
        self.assertEqual(seen, [True, False])

    def test_on_unsaved_may_wait_for_a_thread_that_calls_the_bridge(self):
        seen, stuck = [], []

        def callback(dirty):
            seen.append(dirty)
            if dirty:  # like a GUI thread that is itself inside a bridge call
                other = threading.Thread(target=lambda: api.set_unsaved(False), daemon=True)
                other.start()
                other.join(10)
                stuck.append(other.is_alive())
            seen.append(("done", dirty))

        api = self.make_api(on_unsaved=callback)
        self.ok(api.set_unsaved(True))
        self.assertEqual(stuck, [False])
        # one delivery at a time, in order: False is not delivered inside True's callback
        self.assertEqual(seen, [True, ("done", True), False, ("done", False)])
        self.assertIs(api._unsaved, False)

    def test_last_notification_matches_the_final_state(self):
        seen = []
        api = self.make_api(on_unsaved=seen.append)
        threads = [threading.Thread(target=lambda n=n: [api.set_unsaved(bool((n + i) % 2)) for i in range(50)])
                   for n in range(8)]
        for t in threads:
            t.start()
        for t in threads:
            t.join()
        self.assertEqual(len(seen), 400)
        self.assertIs(seen[-1], api._unsaved)

    def test_a_failing_callback_does_not_stop_later_notifications(self):
        seen = []

        def callback(dirty):
            seen.append(dirty)
            if dirty:
                raise RuntimeError("secret line")

        api = self.make_api(on_unsaved=callback)
        self.refused(api.set_unsaved(True))
        self.ok(api.set_unsaved(False))
        self.assertEqual(seen, [True, False])

    def test_reveal(self):
        script = self.ok(self.api.script_save(None, "x", "a"))["id"]
        project = self.ok(self.api.project_create("P"))
        (self.base / "ws" / "exports" / "P.pdf").write_bytes(b"%PDF")
        for id_ in (script, project["id"], project["main"], "exports/P.pdf", "exports", "scripts"):
            self.ok(self.api.reveal(id_))
        self.assertEqual(self.fake.revealed[0], str(self.base / "ws" / "scripts" / "a.fountain"))
        for bad in (".trash", ".", "exports/x.exe", "exports/missing.pdf", "scripts/none.fountain"):
            self.refused(self.api.reveal(bad))
        self.assertEqual(len(self.fake.revealed), 6)
        self.refused(self.make_api(reveal=None).reveal(script))


class StateAndProgressTests(Base):
    def test_get_state(self):
        state = self.ok(self.api.get_state())
        self.assertEqual(set(state), {"ok", "version", "settings", "settings_read_only", "progress",
                                      "workspace", "content_hash", "preview", "voices_hint"})
        self.assertIsNone(state["content_hash"])
        self.assertEqual(state["workspace"], {"scripts": [], "projects": []})
        self.assertIs(state["preview"], False)
        self.assertIs(state["voices_hint"], False)
        (self.base / "content").mkdir()
        (self.base / "content" / "manifest.json").write_text("{}")
        self.assertEqual(len(self.ok(self.api.get_state())["content_hash"]), 64)
        self.assertIs(self.make_api(preview=True).get_state()["preview"], True)

    def test_recovery_notice_reaches_get_state_until_dismissed(self):
        (self.base / "progress.json").write_text("junk")
        self.progress = ProgressStore(self.base / "progress.json")
        api = self.make_api()
        for _ in range(2):
            self.assertTrue(self.ok(api.get_state())["progress"]["notice"])
        self.ok(api.progress_dismiss_notice())
        self.assertEqual(self.ok(api.get_state())["progress"]["notice"], "")

    def test_update_reset_and_read_only(self):
        update = ("set_lesson_status", {"lesson": "m1-l1", "status": "in_progress"})
        self.assertIn("m1-l1", self.ok(self.api.progress_update(*update))["progress"]["lessons"])
        self.refused(self.api.progress_update("nope", {}))
        self.refused(self.api.progress_reset("bogus"))
        self.assertEqual(self.ok(self.api.progress_reset("m1-l1"))["progress"]["lessons"], {})
        self.progress.read_only = True
        self.refused(self.api.progress_update(*update))
        self.refused(self.api.progress_reset("all"))

    def test_capstone_project_is_checked_against_the_current_workspace(self):
        set_capstone = ("set_capstone", {"status": "in_progress", "project": "projects/Film"})
        self.refused(self.api.progress_update(*set_capstone))
        self.ok(self.api.project_create("Film"))
        self.ok(self.api.progress_update(*set_capstone))
        self.assertEqual(self.ok(self.api.get_state())["progress"]["capstone"]["project_state"], "ok")
        other = self.base / "other"
        other.mkdir()
        self.fake.folder = str(other)
        self.ok(self.api.choose_workspace())
        self.assertEqual(self.ok(self.api.get_state())["progress"]["capstone"]["project_state"], "not_found")


class LogTests(Base):
    def log(self):
        self.api._close()
        return (self.base / "local" / "logs" / "app.log").read_text(encoding="utf-8")

    def test_truncates_and_flattens(self):
        self.ok(self.api.log_client_error("a\r\nb\x1b\u2028\ud800\u202e" + "c" * 1000))
        lines = self.log().splitlines()
        self.assertEqual(len(lines), 1)
        message = lines[0].split(" ", 2)[2]  # date, time, message
        self.assertEqual(message, "a  b    " + "c" * 292)
        self.assertEqual(len(message), 300)

    def test_nothing_but_the_message_is_logged(self):
        self.ok(self.api.script_save(None, TEXT, "a"))
        self.ok(self.api.autosave_write("s", TEXT))
        self.ok(self.api.log_client_error("TypeError: x"))
        self.assertNotIn("secret line", self.log())

    def test_log_rotates(self):
        with mock.patch.object(api_mod, "LOG_MAX_BYTES", 500):
            for _ in range(20):
                self.ok(self.api.log_client_error("x" * 200))
        self.api._close()
        self.assertEqual(sorted(p.name for p in (self.base / "local" / "logs").iterdir()),
                         ["app.log", "app.log.1", "app.log.2"])


class AutosaveBridgeTests(Base):
    def test_round_trip(self):
        self.ok(self.api.autosave_write("sandbox", TEXT, "scripts/a.fountain"))
        self.assertEqual([d["slot"] for d in self.ok(self.api.autosave_list())["drafts"]], ["sandbox"])
        read = self.ok(self.api.autosave_read("sandbox"))
        self.assertEqual((read["text"], read["for_id"]), (TEXT, "scripts/a.fountain"))
        self.ok(self.api.autosave_discard("sandbox"))
        self.ok(self.api.autosave_discard("sandbox"))
        self.assertEqual(list((self.base / "local" / "autosave").iterdir()), [])
        self.assertEqual(self.tree(), {})

    def test_a_draft_does_not_point_into_another_workspace(self):
        self.ok(self.api.autosave_write("sandbox", TEXT, "scripts/a.fountain"))
        other = self.base / "other"
        other.mkdir()
        self.fake.folder = str(other)
        self.ok(self.api.choose_workspace())
        listed = self.ok(self.api.autosave_list())
        self.assertIsNone(listed["drafts"][0]["for_id"])
        read = self.ok(self.api.autosave_read("sandbox"))
        self.assertEqual((read["for_id"], read["text"]), (None, TEXT))
        for result in (listed, read):
            self.assertNotIn(self.base.name, json.dumps(result))
        self.fake.folder = str(self.base / "ws")
        self.ok(self.api.choose_workspace())
        self.assertEqual(self.ok(self.api.autosave_read("sandbox"))["for_id"], "scripts/a.fountain")

    def test_refusals_and_failed_replace(self):
        self.ok(self.api.autosave_write("s", "old"))
        for args in (("S", "x"), ("s\n", "x"), ("s", "x", "../a.fountain"), ("s", "\ud800")):
            self.refused(self.api.autosave_write(*args))
        with mock.patch.object(autosave_mod, "MAX_BYTES", 3):
            self.refused(self.api.autosave_write("s", "long"))
        with mock.patch.object(autosave_mod, "replace_with_retry",
                               side_effect=PermissionError(13, "Denied", str(self.base))):
            self.refused(self.api.autosave_write("s", "new"))
        self.assertEqual(self.ok(self.api.autosave_read("s"))["text"], "old")


if __name__ == "__main__":
    unittest.main()
