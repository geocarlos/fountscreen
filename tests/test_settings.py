import json
import os
import tempfile
import threading
import unittest
from unittest import mock

from fountscreen.settings import SCHEMA_VERSION, Settings


class SettingsTests(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self._tmp.cleanup)
        patcher = mock.patch.dict(os.environ, {"APPDATA": self._tmp.name, "LOCALAPPDATA": self._tmp.name})
        patcher.start()
        self.addCleanup(patcher.stop)

    def write_file(self, text: str) -> None:
        Settings.file().write_text(text, encoding="utf-8")

    def test_defaults_when_no_file(self):
        self.assertEqual(Settings.load(), Settings())

    def test_file_lives_under_appdata(self):
        self.assertTrue(str(Settings.file()).startswith(self._tmp.name))
        self.assertIn("FountScreen", str(Settings.file()))

    def test_save_and_load_round_trip(self):
        s = Settings()
        s.apply({"theme": "dark", "zoom": 1.5, "reduced_motion": "on", "editor_width": 500,
                 "pdf_paper": "a4", "ai_model": "claude-x-1",
                 "page": {"zoom": 1.2, "show_notes": False, "show_scene_numbers": "on",
                          "contd_after_action": False},
                 "tableread": {"enabled": False, "rate": 1.5, "narrator": True, "read_headings": True},
                 "editor": {"font_size": 18, "show_whitespace": True, "wrap": False}})
        self.assertTrue(s.set_workspace_dir("D:\\Scripts"))
        s.set_window(900, 700, True)
        self.assertTrue(s.save())
        t = Settings.load()
        self.assertEqual(t, s)
        self.assertEqual((t.theme, t.zoom, t.pdf_paper, t.workspace_dir), ("dark", 1.5, "a4", "D:\\Scripts"))
        self.assertEqual(t.page, {"zoom": 1.2, "show_notes": False, "show_scene_numbers": "on",
                                  "contd_after_action": False})
        self.assertEqual(t.tableread["rate"], 1.5)
        self.assertEqual(t.editor, {"font_size": 18, "show_whitespace": True, "wrap": False})
        self.assertEqual(t.window, {"width": 900, "height": 700, "maximized": True})
        self.assertEqual(t.schema_version, SCHEMA_VERSION)

    def test_contd_after_action_is_on_unless_stored_off(self):
        self.assertIs(Settings().page["contd_after_action"], True)
        s = Settings()
        s.apply({"page": {"contd_after_action": False}})
        self.assertTrue(s.save())
        self.assertIs(Settings.load().page["contd_after_action"], False)

    def test_dropped_fields_are_gone(self):
        names = set(Settings().to_json())
        for gone in ("cursor_type", "tempo", "loop", "chords_on", "tap_offset_ms", "instrument"):
            self.assertNotIn(gone, names)
        self.assertEqual(names, {"schema_version", "theme", "zoom", "editor_width", "workspace_dir",
                                 "reduced_motion", "ai_model", "pdf_paper", "page", "tableread",
                                 "editor", "window"})

    def test_save_reports_success_and_failure(self):
        self.assertTrue(Settings().save())
        with mock.patch("fountscreen.settings.replace_with_retry", side_effect=PermissionError(13, "x")):
            self.assertFalse(Settings().save())

    def test_save_leaves_no_temp_file(self):
        Settings().save()
        self.assertEqual([p.name for p in Settings.file().parent.iterdir()], ["settings.json"])

    def test_failed_save_keeps_old_file_and_no_temp(self):
        s = Settings()
        s.apply({"theme": "dark"})
        s.save()
        before = Settings.file().read_bytes()
        s.apply({"theme": "light"})
        with mock.patch("fountscreen.settings.replace_with_retry", side_effect=PermissionError(13, "x")):
            self.assertFalse(s.save())
        self.assertEqual(Settings.file().read_bytes(), before)
        self.assertEqual([p.name for p in Settings.file().parent.iterdir()], ["settings.json"])

    def test_invalid_values_rejected_per_field(self):
        bad = {
            "theme": "neon", "reduced_motion": "maybe", "pdf_paper": "legal", "zoom": "big",
            "editor_width": True, "ai_model": "has space", "workspace_dir": "D:\\X",
            "page": {"zoom": "x", "show_notes": 1, "show_scene_numbers": "yes", "contd_after_action": "no"},
            "tableread": {"enabled": 1, "rate": None, "narrator": "y", "read_headings": 0},
            "editor": {"font_size": "big", "show_whitespace": 1, "wrap": None},
        }
        for key, value in bad.items():
            with self.subTest(key=key):
                t = Settings()
                t.apply({key: value})
                self.assertEqual(t, Settings())
        for key in ("page", "tableread", "editor"):
            for junk in (None, 5, "x", [1]):
                with self.subTest(key=key, junk=junk):
                    t = Settings()
                    t.apply({key: junk})
                    self.assertEqual(t, Settings())

    def test_enums_accept_every_listed_value(self):
        for key, values in (("theme", ("auto", "light", "dark")), ("reduced_motion", ("auto", "on", "off")),
                            ("pdf_paper", ("letter", "a4"))):
            for v in values:
                with self.subTest(key=key, v=v):
                    s = Settings()
                    s.apply({key: v})
                    self.assertEqual(getattr(s, key), v)
        for v in ("auto", "on", "off"):
            s = Settings()
            s.apply({"page": {"show_scene_numbers": v}})
            self.assertEqual(s.page["show_scene_numbers"], v)

    def test_non_finite_numbers_rejected(self):
        for path in (("zoom",), ("editor_width",), ("page", "zoom"), ("tableread", "rate"),
                     ("editor", "font_size")):
            for lit in ("NaN", "Infinity", "-Infinity"):
                with self.subTest(path=path, lit=lit):
                    inner = lit
                    for k in reversed(path):
                        inner = '{"%s": %s}' % (k, inner)
                    obj = json.loads(inner)
                    s = Settings()
                    s.apply(obj)
                    self.assertEqual(s, Settings())
                    self.write_file(inner)
                    self.assertEqual(Settings.load(), Settings())

    def test_huge_integers_are_invalid_not_fatal(self):
        s = Settings()
        s.apply({"zoom": 10**400, "theme": "dark", "page": {"zoom": 10**400, "show_notes": False}})
        self.assertEqual((s.zoom, s.theme, s.page["zoom"], s.page["show_notes"]), (1.0, "dark", 1.0, False))
        self.write_file('{"zoom": %s, "editor_width": 600, "theme": "dark", "editor": {"font_size": %s}}'
                        % ("1" + "0" * 400, "9" * 400))
        t = Settings.load()
        self.assertEqual((t.theme, t.editor_width, t.zoom, t.editor["font_size"]), ("dark", 600, 1.0, 15))

    def test_concurrent_saves_succeed_and_leave_no_temp_files(self):
        results = []

        def work():
            results.extend(Settings().save() for _ in range(30))

        threads = [threading.Thread(target=work) for _ in range(6)]
        for t in threads:
            t.start()
        for t in threads:
            t.join()
        self.assertTrue(all(results))
        self.assertEqual([p.name for p in Settings.file().parent.iterdir()], ["settings.json"])

    def test_workspace_dir_must_be_absolute(self):
        for bad in ("relative/dir", "relative", "C:foo", "\\rooted", "/rooted", "..\\up", "."):
            with self.subTest(bad=bad):
                s = Settings()
                self.assertFalse(s.set_workspace_dir(bad))
                self.assertEqual(s.workspace_dir, "")
                self.write_file(json.dumps({"workspace_dir": bad, "theme": "dark"}))
                t = Settings.load()
                self.assertEqual((t.workspace_dir, t.theme), ("", "dark"))
        s = Settings()
        self.assertTrue(s.set_workspace_dir("C:\\Scripts"))
        self.assertTrue(s.set_workspace_dir("D:/Scripts"))

    def test_ui_dict_returns_copies(self):
        s = Settings()
        ui = s.ui_dict()
        ui["page"]["zoom"] = 1.6
        ui["tableread"]["rate"] = 2
        ui["editor"]["wrap"] = False
        self.assertEqual(s, Settings())

    def test_load_survives_apply_exceptions(self):
        self.write_file('{"theme": "dark"}')
        with mock.patch.object(Settings, "apply", side_effect=OverflowError):
            self.assertEqual(Settings.load(), Settings())

    def test_workspace_dir_is_not_set_by_apply(self):
        s = Settings()
        s.apply({"workspace_dir": "C:\\Somewhere"})
        self.assertEqual(s.workspace_dir, "")

    def test_set_workspace_dir_validates(self):
        for bad in ("\\\\server\\share", "//server/share", "https://x/y", "a\0b", "x" * 2000, 5, None):
            with self.subTest(bad=str(bad)[:20]):
                s = Settings()
                self.assertFalse(s.set_workspace_dir(bad))
                self.assertEqual(s.workspace_dir, "")
        s = Settings()
        self.assertTrue(s.set_workspace_dir("  C:\\Users\\me\\Scripts  "))
        self.assertEqual(s.workspace_dir, "C:\\Users\\me\\Scripts")
        self.assertTrue(s.set_workspace_dir(""))
        self.assertEqual(s.workspace_dir, "")

    def test_workspace_dir_loads_from_file_and_bad_value_is_ignored(self):
        self.write_file(json.dumps({"workspace_dir": "D:\\Mine"}))
        self.assertEqual(Settings.load().workspace_dir, "D:\\Mine")
        self.write_file(json.dumps({"workspace_dir": "\\\\server\\share", "theme": "dark"}))
        s = Settings.load()
        self.assertEqual((s.workspace_dir, s.theme), ("", "dark"))

    def test_apply_clamps_numbers(self):
        s = Settings()
        s.apply({"zoom": 99, "editor_width": 5, "page": {"zoom": 9}, "tableread": {"rate": 9},
                 "editor": {"font_size": 99}})
        self.assertEqual((s.zoom, s.editor_width, s.page["zoom"], s.tableread["rate"], s.editor["font_size"]),
                         (1.5, 200, 1.6, 2.0, 20))
        s.apply({"zoom": 0, "editor_width": 99999, "page": {"zoom": -1}, "tableread": {"rate": 0},
                 "editor": {"font_size": 1}})
        self.assertEqual((s.zoom, s.editor_width, s.page["zoom"], s.tableread["rate"], s.editor["font_size"]),
                         (0.8, 2000, 0.6, 0.5, 12))

    def test_nested_partial_update_keeps_other_keys(self):
        s = Settings()
        s.apply({"page": {"show_notes": False}})
        self.assertEqual(s.page, {**Settings().page, "show_notes": False})
        s.apply({"page": {"zoom": 1.1}})
        self.assertFalse(s.page["show_notes"])

    def test_apply_ignores_unknown_keys_and_window(self):
        s = Settings()
        s.apply({"bogus": 1, "tempo": 200, "cursor_type": "dot", "window": {"width": 500},
                 "schema_version": 99, "read_only": True, "page": {"bogus": 1}})
        self.assertEqual(s, Settings())
        self.assertFalse(s.read_only)

    def test_unknown_keys_in_file_ignored_and_dropped_on_save(self):
        self.write_file(json.dumps({"schema_version": 1, "theme": "light", "mystery": 7}))
        s = Settings.load()
        self.assertEqual(s.theme, "light")
        s.save()
        self.assertNotIn("mystery", json.loads(Settings.file().read_text(encoding="utf-8")))

    def test_newer_schema_is_read_only(self):
        original = json.dumps({"schema_version": SCHEMA_VERSION + 1, "theme": "dark", "future": [1]})
        self.write_file(original)
        s = Settings.load()
        self.assertTrue(s.read_only)
        self.assertEqual(s.theme, "dark")
        s.apply({"theme": "light"})
        self.assertFalse(s.save())  # skipped, reported
        self.assertEqual(Settings.file().read_text(encoding="utf-8"), original)
        self.assertNotIn("read_only", s.to_json())

    def test_garbage_files_give_defaults(self):
        for text in ("", "not json", "[1, 2, 3]", "null", '"str"', "{"):
            with self.subTest(text=text):
                self.write_file(text)
                self.assertEqual(Settings.load(), Settings())

    def test_invalid_bytes_give_defaults(self):
        Settings.file().write_bytes(b"\xff\xfe\x00garbage\x80")
        self.assertEqual(Settings.load(), Settings())

    def test_loaded_values_are_validated(self):
        self.write_file(json.dumps({
            "theme": "dark", "zoom": 50, "editor": {"font_size": "huge", "wrap": False},
            "window": {"width": 50, "height": 800, "maximized": 1},
        }))
        s = Settings.load()
        self.assertEqual((s.theme, s.zoom), ("dark", 1.5))
        self.assertEqual(s.editor, {**Settings().editor, "wrap": False})
        self.assertEqual(s.window, {"width": 1280, "height": 800, "maximized": False})

    def test_bad_window_shape_gives_defaults(self):
        for win in (None, 5, "x", [1], {"width": "9"}):
            with self.subTest(win=win):
                self.write_file(json.dumps({"window": win}))
                self.assertEqual(Settings.load().window, {"width": 1280, "height": 860, "maximized": False})

    def test_nested_defaults_not_shared_between_instances(self):
        a, b = Settings(), Settings()
        a.set_window(500, 500, True)
        a.apply({"page": {"zoom": 1.3}, "tableread": {"rate": 2}, "editor": {"wrap": False}})
        self.assertEqual(b, Settings())
        self.assertEqual(b.window["width"], 1280)

    def test_ui_dict_hides_window_geometry(self):
        ui = Settings().ui_dict()
        self.assertNotIn("window", ui)
        self.assertNotIn("schema_version", ui)
        self.assertNotIn("read_only", ui)
        for key in ("theme", "page", "tableread", "editor", "pdf_paper", "workspace_dir"):
            self.assertIn(key, ui)
        json.dumps(ui)  # JSON-able for the bridge


if __name__ == "__main__":
    unittest.main()
